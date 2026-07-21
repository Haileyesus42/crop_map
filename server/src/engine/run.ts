import { openDb } from "../db/connection.js";
import { newId } from "../db/helpers.js";
import { calendarFor } from "../seed/cropData.js";
import { daysBetween } from "./stats.js";
import {
  detectSelfBaselineAnomaly, detectCohortAnomaly, detectCohortWideDecline, detectNoGreenUp,
  detectPossibleConversion, detectPossibleFlood,
  severityForUnderperformance, severityForNoGreenUp, severityForFlood, severityForConversion, severityForKebeleWatch,
  type OpticalObs, type RadarObs, type Severity, type SelfBaselineResult,
} from "./anomaly.js";
import {
  explainUnderperformance, explainNoGreenUp, explainPossibleFlood, explainPossibleConversion, explainKebeleDroughtWatch,
} from "./explain.js";

const PERMISSIVE_CALENDAR_SPAN = 300; // khat/vegetables placeholders — no meaningful sow/harvest window

function addDaysStr(dateStr: string, days: number): string {
  return new Date(new Date(dateStr + "T00:00:00Z").getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

interface FieldRow { id: string; kebele: string; status: string; current_season_id: string | null; }
interface SeasonRow { field_id: string; season_year: number; crop: string; status: string; planting_date: string | null; expected_harvest_date: string | null; actual_harvest_date: string | null; }

interface AlertDecision {
  fieldId: string | null;
  kebele: string;
  crop: string | null;
  type: string;
  severity: Severity;
  context: Record<string, unknown>;
  explanation: string;
  detectedAt: string;
  lastSeenAt: string;
}

export function runAnomalyEngine(db: ReturnType<typeof openDb>) {
  const asOfDateRow = db.prepare(`SELECT MAX(obs_date) AS d FROM field_index_series`).get() as { d: string | null };
  const asOfDate = asOfDateRow.d ?? new Date().toISOString().slice(0, 10);

  const fields = db.prepare(`SELECT id, kebele, status, current_season_id FROM fields`).all() as FieldRow[];
  const seasonRows = db.prepare(`SELECT field_id, season_year, crop, status, planting_date, expected_harvest_date, actual_harvest_date FROM field_seasons`).all() as SeasonRow[];
  const seasonsByField = new Map<string, SeasonRow[]>();
  for (const s of seasonRows) {
    const arr = seasonsByField.get(s.field_id) ?? [];
    arr.push(s);
    seasonsByField.set(s.field_id, arr);
  }

  const s2Rows = db.prepare(`SELECT field_id, obs_date, ndvi, ndmi FROM field_index_series WHERE source='S2' AND valid=1 ORDER BY obs_date ASC`).all() as
    { field_id: string; obs_date: string; ndvi: number; ndmi: number | null }[];
  const s2ByField = new Map<string, OpticalObs[]>();
  for (const r of s2Rows) {
    const arr = s2ByField.get(r.field_id) ?? [];
    arr.push({ obs_date: r.obs_date, ndvi: r.ndvi, ndmi: r.ndmi });
    s2ByField.set(r.field_id, arr);
  }

  const s1Rows = db.prepare(`SELECT field_id, obs_date, vv_backscatter FROM field_index_series WHERE source='S1' ORDER BY obs_date ASC`).all() as
    { field_id: string; obs_date: string; vv_backscatter: number }[];
  const s1ByField = new Map<string, RadarObs[]>();
  for (const r of s1Rows) {
    const arr = s1ByField.get(r.field_id) ?? [];
    arr.push({ obs_date: r.obs_date, vv: r.vv_backscatter });
    s1ByField.set(r.field_id, arr);
  }

  const inYear = (obs: { obs_date: string }, year: number) => obs.obs_date.startsWith(String(year));
  const inRange = (dateStr: string, start: string, end: string) => dateStr >= start && dateStr <= end;

  const decisions: AlertDecision[] = [];
  const selfBaselineByCohortKey = new Map<string, { fieldId: string; selfBaseline: SelfBaselineResult; hasAnyPriorYearData: boolean; kebele: string; crop: string }[]>();
  const cohortPlantingByKey = new Map<string, { fieldId: string; plantingDate: string; series: OpticalObs[] }[]>();

  // ---- Pass 1: per-field self-baseline, calendar checks, flood, conversion ----
  for (const field of fields) {
    const seasons = seasonsByField.get(field.id) ?? [];
    const season2025 = seasons.find((s) => s.season_year === 2025);
    const s2Valid = s2ByField.get(field.id) ?? [];

    const hasActiveCrop = season2025 && season2025.crop !== "fallow" && (field.status === "active");

    if (!hasActiveCrop) {
      // Abandoned/converted (no 2025 season) or explicitly fallow — check for an
      // unrecorded land-use change (possible_conversion), skip everything else.
      if (!season2025) {
        const windowSeries = s2Valid.filter((o) => inYear(o, 2025));
        const conv = detectPossibleConversion(windowSeries);
        if (conv.flagged) {
          const sorted = [...windowSeries].sort((a, b) => a.obs_date.localeCompare(b.obs_date));
          decisions.push({
            fieldId: field.id, kebele: field.kebele, crop: null, type: "possible_conversion",
            severity: severityForConversion(conv.flatDays),
            context: { flat_days: conv.flatDays, mean_ndvi: conv.meanNdvi, field_status: field.status },
            explanation: explainPossibleConversion(conv),
            detectedAt: sorted[0].obs_date, lastSeenAt: sorted[sorted.length - 1].obs_date,
          });
        }
      }
      continue;
    }

    const cal = calendarFor(season2025.crop);
    const plantingDate = season2025.planting_date!;
    // Bound the "active growing season" window at harvest (or a grace period past the
    // expected harvest if it hasn't happened yet) — comparing post-harvest bare soil
    // against itself across years is comparing noise, not crop health, and was the
    // single biggest source of false positives during calibration.
    const harvestBound = season2025.actual_harvest_date
      ?? (season2025.expected_harvest_date ? addDaysStr(season2025.expected_harvest_date, 20) : asOfDate);
    const seasonEnd = harvestBound < asOfDate ? harvestBound : asOfDate;
    const currentSeasonSeries = s2Valid.filter((o) => o.obs_date >= plantingDate && o.obs_date <= seasonEnd);

    // Khat/vegetables follow a near-continuous or multi-cycle curve with no fixed
    // single-season calendar (re-phased independently each year in the seed data), so a
    // calendar-day self-baseline/no-green-up comparison isn't meaningful for them.
    const hasSeasonalCalendar = !!cal && cal.sowEndDoy - cal.sowStartDoy <= PERMISSIVE_CALENDAR_SPAN;

    if (hasSeasonalCalendar) {
      // Self-baseline (needs prior-year history). Only years where the SAME crop was
      // grown are valid baseline material — a field that grew khat (near-constant curve)
      // in 2023/2024 and teff (sharply seasonal) in 2025 has no meaningful "normal" to
      // compare against; mixing them in produced enormous spurious deficits/surpluses
      // during calibration.
      const priorSeries = [2023, 2024]
        .filter((y) => seasons.find((s) => s.season_year === y)?.crop === season2025.crop)
        .map((y) => s2Valid.filter((o) => inYear(o, y)));
      const selfBaseline = detectSelfBaselineAnomaly(currentSeasonSeries, priorSeries);
      // Distinct from "self-baseline had no crop-matched comparison years" above: this
      // is "does the field have ANY observation history at all before this season" —
      // true short/no-history (a newly-registered field once real ingestion is running)
      // vs. an established field whose rotation simply changed, which is a completely
      // ordinary case that shouldn't trigger the cohort-only fallback below.
      const hasAnyPriorYearData = [2023, 2024].some((y) => s2Valid.some((o) => inYear(o, y)));

      const cohortKey = `${field.kebele}::${season2025.crop}`;
      const list = selfBaselineByCohortKey.get(cohortKey) ?? [];
      list.push({ fieldId: field.id, selfBaseline, hasAnyPriorYearData, kebele: field.kebele, crop: season2025.crop });
      selfBaselineByCohortKey.set(cohortKey, list);
      const plist = cohortPlantingByKey.get(cohortKey) ?? [];
      plist.push({ fieldId: field.id, plantingDate, series: currentSeasonSeries });
      cohortPlantingByKey.set(cohortKey, plist);

      // Calendar: no-green-up. Anchored to the field's OWN planting date rather than the
      // crop's sow-end date — a field planted at the tail of a wide sow window can
      // legitimately still be establishing at sow-end+30, so a fixed grace period from
      // actual planting is more robust against false positives (see anomaly.ts).
      const noGreenUp = detectNoGreenUp(currentSeasonSeries, plantingDate, asOfDate, { graceDays: 85 });
      if (noGreenUp.flagged) {
        decisions.push({
          fieldId: field.id, kebele: field.kebele, crop: season2025.crop, type: "no_green_up",
          severity: severityForNoGreenUp(noGreenUp.daysPastSowEnd),
          context: { days_past_planting: noGreenUp.daysPastSowEnd, peak_ndvi_so_far: noGreenUp.peakNdviSoFar, planting_date: plantingDate },
          explanation: explainNoGreenUp({ crop: season2025.crop, daysPastSowEnd: noGreenUp.daysPastSowEnd, peakNdviSoFar: noGreenUp.peakNdviSoFar }),
          detectedAt: addDaysStr(plantingDate, 85), lastSeenAt: asOfDate,
        });
      }
    }

    // Possible flood: Jul-Sep S1 signature + optical corroboration (or S1-only fallback).
    const jasStart = `${season2025.season_year}-07-01`;
    const jasEnd = `${season2025.season_year}-09-30`;
    const s1Jas = (s1ByField.get(field.id) ?? []).filter((o) => inRange(o.obs_date, jasStart, jasEnd));
    const flood = detectPossibleFlood(currentSeasonSeries, s1Jas);
    if (flood.flagged) {
      decisions.push({
        fieldId: field.id, kebele: field.kebele, crop: season2025.crop, type: "possible_flood",
        severity: severityForFlood(),
        context: {
          flood_date: flood.floodDate, vv_at_flood: flood.vvAtFlood, ndvi_drop: flood.ndviDrop,
          used_s1_fallback: flood.usedS1Fallback,
        },
        explanation: explainPossibleFlood(flood),
        detectedAt: flood.floodDate!, lastSeenAt: flood.floodDate!,
      });
    }
  }

  // ---- Pass 2: cohort-wide decline vs. individual underperformance ----
  for (const [cohortKey, members] of selfBaselineByCohortKey) {
    const [kebele, crop] = cohortKey.split("::");
    const wide = detectCohortWideDecline(members);

    if (wide.cohortWide) {
      const flaggedMembers = members.filter((m) => wide.flaggedFieldIds.includes(m.fieldId));
      const plantingListForDates = cohortPlantingByKey.get(cohortKey) ?? [];
      const runStartDates = flaggedMembers
        .map((m) => {
          const series = plantingListForDates.find((p) => p.fieldId === m.fieldId)?.series ?? [];
          return m.selfBaseline.run ? series[m.selfBaseline.run.startIndex]?.obs_date : undefined;
        })
        .filter((d): d is string => !!d)
        .sort();
      decisions.push({
        fieldId: null, kebele, crop, type: "kebele_drought_watch",
        severity: severityForKebeleWatch(wide.affectedFraction),
        context: { affected_fraction: wide.affectedFraction, cohort_size: members.length, flagged_field_ids: wide.flaggedFieldIds },
        explanation: explainKebeleDroughtWatch({ crop, kebele, affectedFraction: wide.affectedFraction, cohortSize: members.length }),
        detectedAt: runStartDates[0] ?? asOfDate, lastSeenAt: asOfDate,
      });
      continue; // suppress individual underperformance alerts for this cohort
    }

    // Self-baseline is the required trigger for an individual field alert (item 1 in the
    // spec). Cohort comparison (item 2) is computed for every self-baseline-flagged field
    // as corroborating context/confidence — not an independent trigger (that produced
    // far too many alerts from ordinary cohort-noise) and not a required confirmation
    // (that silently dropped real anomalies whenever a field had ≥3 same-crop neighbors,
    // which is nearly always). The cohort-WIDE check above is what actually guards
    // against a region-wide decline turning into one alert per field.
    const plantingList = cohortPlantingByKey.get(cohortKey) ?? [];
    for (const m of members) {
      const target = plantingList.find((p) => p.fieldId === m.fieldId)!;

      // Cohort-only mode: a field with NO observation history at all before this season
      // (a newly-registered field, once real ingestion is running against a live
      // archive that's still building up) can never evaluate self-baseline. Rather than
      // silently never alerting on such fields, fall back to cohort comparison alone,
      // requiring a larger cohort than usual since there's no self-baseline
      // corroboration to lean on. An established field whose crop rotation simply
      // changed (has history, just not for this crop) does NOT get this treatment —
      // that's an ordinary case, not a short-history one, and forcing cohort-only
      // detection on it reintroduced a lot of false positives during calibration.
      if (!m.hasAnyPriorYearData) {
        const peers = plantingList.filter((p) => p.fieldId !== m.fieldId && Math.abs(daysBetween(target.plantingDate, p.plantingDate)) <= 15)
          .map((p) => ({ fieldId: p.fieldId, series: p.series }));
        const cohortOnly = detectCohortAnomaly(target.series, peers, { minCohortSize: 5 });
        if (!cohortOnly.flagged) continue;
        const runStartDate = cohortOnly.run ? target.series[cohortOnly.run.startIndex]?.obs_date : undefined;
        decisions.push({
          fieldId: m.fieldId, kebele, crop, type: "underperformance",
          severity: severityForUnderperformance(null, cohortOnly.run?.length ?? 0),
          detectedAt: runStartDate ?? asOfDate, lastSeenAt: asOfDate,
          context: {
            cohort_only_mode: true, self_baseline_available: false,
            cohort_size: cohortOnly.cohortSize, cohort_p15: cohortOnly.cohortP15, cohort_flagged: cohortOnly.flagged,
          },
          explanation: `${explainUnderperformance({ crop, kebele, deficitPct: null, cohortFlagged: true })} This field has no prior-year history yet, so this is based on cohort comparison alone.`,
        });
        continue;
      }

      if (!m.selfBaseline.flagged) continue;
      // Final sanity gate regardless of which path (2-consecutive run vs. single severe
      // outlier) flagged it: the deficit needs to be meaningful in absolute terms too.
      // This is what keeps single-point severe detections (needed to catch a real
      // collapse hidden behind a cloud gap on both sides) from also picking up mild,
      // ordinary field-to-field variation that happens to graze a tight baseline band.
      const meaningfulDeficit = (m.selfBaseline.deficitPct ?? 0) >= 0.22 || (m.selfBaseline.latestNdvi ?? 1) < 0.18;
      if (!meaningfulDeficit) continue;
      const peers = plantingList.filter((p) => p.fieldId !== m.fieldId && Math.abs(daysBetween(target.plantingDate, p.plantingDate)) <= 15)
        .map((p) => ({ fieldId: p.fieldId, series: p.series }));
      const cohortResult = detectCohortAnomaly(target.series, peers);

      const runStartDate = m.selfBaseline.run ? target.series[m.selfBaseline.run.startIndex]?.obs_date : undefined;
      const detectedAt = runStartDate ?? asOfDate;
      const lastSeenAt = m.selfBaseline.latestObsDate ?? asOfDate;

      decisions.push({
        fieldId: m.fieldId, kebele, crop, type: "underperformance",
        severity: severityForUnderperformance(m.selfBaseline.deficitPct, m.selfBaseline.run?.length ?? cohortResult.run?.length ?? 0),
        detectedAt, lastSeenAt,
        context: {
          latest_ndvi: m.selfBaseline.latestNdvi, latest_obs_date: m.selfBaseline.latestObsDate,
          baseline_median: m.selfBaseline.baselineMedian, baseline_iqr: m.selfBaseline.baselineIqr,
          deficit_pct: m.selfBaseline.deficitPct, self_baseline_flagged: m.selfBaseline.flagged,
          cohort_size: cohortResult.cohortSize, cohort_p15: cohortResult.cohortP15, cohort_flagged: cohortResult.flagged,
        },
        explanation: explainUnderperformance({ crop, kebele, deficitPct: m.selfBaseline.deficitPct, cohortFlagged: cohortResult.flagged }),
      });
    }
  }

  return persistDecisions(db, decisions, asOfDate);
}

function persistDecisions(db: ReturnType<typeof openDb>, decisions: AlertDecision[], asOfDate: string) {
  const now = new Date().toISOString();
  let created = 0, updated = 0, eventsAppended = 0;

  const findActive = db.prepare(`
    SELECT * FROM alerts WHERE type = @type AND status IN ('open','assigned','visited')
    AND ((@fieldId IS NOT NULL AND field_id = @fieldId) OR (@fieldId IS NULL AND field_id IS NULL AND kebele = @kebele AND crop = @crop))
  `);
  const insertAlert = db.prepare(`
    INSERT INTO alerts (id, field_id, kebele, crop, type, severity, detected_at, last_seen_at, status, context_json, created_at, updated_at)
    VALUES (@id, @fieldId, @kebele, @crop, @type, @severity, @detectedAt, @lastSeenAt, 'open', @context, @createdAt, @updatedAt)
  `);
  const updateAlert = db.prepare(`
    UPDATE alerts SET severity=@severity, last_seen_at=@lastSeenAt, context_json=@context, updated_at=@updatedAt WHERE id=@id
  `);
  const insertEvent = db.prepare(`
    INSERT INTO observation_event (id, field_id, event_type, event_date, recorded_at, source_id, confidence, description, geometry_geojson, review_status, reviewer_id, reviewed_at, evidence_json, metadata_json, created_at)
    VALUES (@id, @fieldId, 'anomaly_detected', @eventDate, @recordedAt, 'src-anomaly-engine', @confidence, @description, NULL, 'auto_confirmed', NULL, NULL, '[]', @metadata, @createdAt)
  `);

  const insertAll = db.transaction(() => {
    for (const d of decisions) {
      const existing = findActive.get({ type: d.type, fieldId: d.fieldId, kebele: d.kebele, crop: d.crop }) as any;
      const contextJson = JSON.stringify({ ...d.context, explanation: d.explanation });

      if (existing) {
        const changed = existing.severity !== d.severity;
        updateAlert.run({ id: existing.id, severity: d.severity, lastSeenAt: d.lastSeenAt, context: contextJson, updatedAt: now });
        updated++;
        if (changed && d.fieldId) {
          insertEvent.run({
            id: newId("EVT"), fieldId: d.fieldId, eventDate: asOfDate, recordedAt: now, confidence: 0.75,
            description: `Anomaly re-assessed: ${d.type.replace(/_/g, " ")} severity updated to ${d.severity}. ${d.explanation}`,
            metadata: JSON.stringify({ alert_id: existing.id, type: d.type, severity: d.severity }),
            createdAt: now,
          });
          eventsAppended++;
        }
      } else {
        const id = newId("ALT");
        insertAlert.run({
          id, fieldId: d.fieldId, kebele: d.kebele, crop: d.crop, type: d.type, severity: d.severity,
          detectedAt: d.detectedAt, lastSeenAt: d.lastSeenAt, context: contextJson, createdAt: now, updatedAt: now,
        });
        created++;
        if (d.fieldId) {
          insertEvent.run({
            id: newId("EVT"), fieldId: d.fieldId, eventDate: d.detectedAt, recordedAt: now, confidence: 0.75,
            description: `Anomaly detected: ${d.type.replace(/_/g, " ")} (${d.severity}). ${d.explanation}`,
            metadata: JSON.stringify({ alert_id: id, type: d.type, severity: d.severity }),
            createdAt: now,
          });
          eventsAppended++;
        }
      }
    }
  });
  insertAll();

  return { asOfDate, decisionsCount: decisions.length, created, updated, eventsAppended };
}

async function main() {
  console.log("Running anomaly detection engine...");
  const db = openDb();
  const has = db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='alerts'`).get();
  if (!has) throw new Error("No `alerts` table found — run `npm run seed` first.");

  const result = runAnomalyEngine(db);

  const summary = db.prepare(`SELECT type, severity, count(*) c FROM alerts WHERE status IN ('open','assigned','visited') GROUP BY type, severity ORDER BY type, severity`).all();
  const openFieldLevel = (db.prepare(`SELECT count(*) c FROM alerts WHERE status IN ('open','assigned','visited') AND field_id IS NOT NULL`).get() as any).c;
  const openKebeleLevel = (db.prepare(`SELECT count(*) c FROM alerts WHERE status IN ('open','assigned','visited') AND field_id IS NULL`).get() as any).c;

  console.log(`\nAs-of date: ${result.asOfDate}`);
  console.log(`Decisions evaluated: ${result.decisionsCount} (created: ${result.created}, updated: ${result.updated}, events appended: ${result.eventsAppended})`);
  console.log(`Open field-level alerts: ${openFieldLevel} | Open kebele-level watches: ${openKebeleLevel}`);
  console.table(summary);

  db.close();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
