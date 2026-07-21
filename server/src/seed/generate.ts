import fs from "node:fs";
import path from "node:path";
import { openDb, resetSchema, DATA_DIR } from "../db/connection.js";
import { Rng } from "./rng.js";
import { randomPersonName, emailFor } from "./ethiopianNames.js";
import { kebeleWeights, randomPointInKebele, makeFieldBoundary, plusCodeLike, parcelNumber, type KebeleDef } from "./geo.js";
import { ROLES, ORGANIZATIONS, SOURCES } from "./refData.js";
import {
  CROP_CALENDAR, VARIETIES_BY_CROP, RAINFED_CROP_WEIGHTS, IRRIGATED_CROP_WEIGHTS, calendarFor,
} from "./cropData.js";
import { dateFromDoy, addDays } from "./curves.js";
import { generateSeries } from "./genSeries.js";
import { generateEvents } from "./genEvents.js";
import { generateReviewQueue, generateConflicts, generateAuditLog } from "./genReviewConflicts.js";
import type { FieldGen, FieldSeasonGen, UserGen } from "./types.js";

const rng = new Rng(20260721);
const NOW = new Date("2026-02-01T12:00:00Z");
const FIELD_EPOCH_START = new Date("2022-01-01T00:00:00Z");
const YEARS = [2023, 2024, 2025];
const CEREALS = ["teff", "maize", "wheat", "barley", "finger_millet"];

const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const isoStamp = (d: Date) => d.toISOString();
const pad = (n: number, w: number) => String(n).padStart(w, "0");
const clampDate = (d: Date) => (d > NOW ? NOW : d < FIELD_EPOCH_START ? FIELD_EPOCH_START : d);
const daysAfter = (d: Date, days: number) => clampDate(new Date(d.getTime() + days * 86_400_000));

const TOTAL_FIELDS = 800;

const AVATAR_COLORS = ["#2f7d4f", "#6b8e23", "#a0522d", "#b8860b", "#4682b4", "#8b5e3c", "#556b2f", "#c2703d"];
const KEBELE_COOP: Record<string, string> = {
  Sebatamit: "org-sebatamit-coop",
  Zenzelma: "org-tana-coop",
  Andasa: "org-andasa-coop",
};

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------
function genUsers(): UserGen[] {
  const plan: [string, string, number][] = [
    ["role-extension-agent", "org-woreda-office", 7],
    ["role-woreda-agronomist", "org-woreda-office", 3],
    ["role-bureau-analyst", "org-bureau", 3],
    ["role-administrator", "org-woreda-office", 2],
  ];
  const titleByRole: Record<string, string> = {
    "role-extension-agent": "Extension Agent (DA)",
    "role-woreda-agronomist": "Woreda Agronomist",
    "role-bureau-analyst": "Bureau Analyst",
    "role-administrator": "System Administrator",
  };
  const domainForOrg: Record<string, string> = {
    "org-woreda-office": "bdzuria-agri.gov.et",
    "org-bureau": "amhara-agri.gov.et",
  };
  const users: UserGen[] = [];
  let n = 1;
  for (const [roleId, orgId, count] of plan) {
    for (let i = 0; i < count; i++) {
      const { name } = randomPersonName(rng);
      users.push({
        id: `USER-${pad(n, 3)}`,
        name,
        email: emailFor(name, domainForOrg[orgId] ?? "gov.et", rng),
        role_id: roleId,
        organization_id: orgId,
        title: titleByRole[roleId],
        avatar_color: rng.pick(AVATAR_COLORS),
        active: 1,
        created_at: isoStamp(rng.dateBetween(FIELD_EPOCH_START, daysAfter(FIELD_EPOCH_START, 300))),
      });
      n++;
    }
  }
  return users;
}

function usersByRole(users: UserGen[], roleId: string): UserGen[] {
  return users.filter((u) => u.role_id === roleId);
}

// ---------------------------------------------------------------------------
// Fields
// ---------------------------------------------------------------------------
function irrigationFor(kebele: KebeleDef): string {
  const irrigatedChance = kebele.lakeshore ? 0.25 : 0.05;
  const partialChance = kebele.lakeshore ? 0.15 : 0.05;
  const r = rng.float(0, 1);
  if (r < irrigatedChance) return "irrigated";
  if (r < irrigatedChance + partialChance) return "partially_irrigated";
  return "rainfed";
}

function coopFor(kebeleName: string): string | null {
  const mapped = KEBELE_COOP[kebeleName];
  const allCoops = Object.values(KEBELE_COOP);
  if (mapped) return rng.bool(0.7) ? mapped : rng.bool(0.15) ? rng.pick(allCoops) : null;
  return rng.bool(0.12) ? rng.pick(allCoops) : null;
}

function areaHaFor(): number {
  const raw = Math.exp(rng.gaussian(Math.log(0.6), 0.5));
  return Number(Math.min(3.0, Math.max(0.08, raw)).toFixed(2));
}

const seqByKebeleYear = new Map<string, number>();
function nextParcelSeq(kebeleCode: string, year: number): number {
  const key = `${kebeleCode}-${year}`;
  const n = (seqByKebeleYear.get(key) ?? 0) + 1;
  seqByKebeleYear.set(key, n);
  return n;
}

function makeField(numSeq: number): FieldGen {
  const kebele = rng.weighted(kebeleWeights());
  const { lat, lng } = randomPointInKebele(kebele, rng);
  const irrigation = irrigationFor(kebele);
  const areaHa = areaHaFor();
  const createdAt = rng.dateBetween(FIELD_EPOCH_START, new Date("2023-05-01T00:00:00Z"));
  const year = createdAt.getUTCFullYear();
  const hasParcel = rng.bool(0.75);
  const { name: farmerName } = randomPersonName(rng);
  const id = `FLD-${pad(numSeq, 6)}`;
  const boundary = makeFieldBoundary(lat, lng, areaHa, rng);
  const soil = rng.weighted<string>([["vertisol", 35], ["nitisol", 30], ["luvisol", 20], ["cambisol", 15]]);

  return {
    id,
    parcel_number: hasParcel ? parcelNumber(kebele.code, year, nextParcelSeq(kebele.code, year)) : null,
    plus_code: plusCodeLike(rng),
    kebele: kebele.name,
    woreda: "Bahir Dar Zuria",
    centroid_lat: Number(lat.toFixed(7)),
    centroid_lng: Number(lng.toFixed(7)),
    boundary_geojson: JSON.stringify(boundary),
    area_ha: areaHa,
    farmer_name: farmerName,
    cooperative_id: coopFor(kebele.name),
    irrigation,
    soil_class: soil,
    status: "active",
    current_season_id: null,
    confidence: Number(rng.float(0.65, 0.97).toFixed(2)),
    created_at: isoStamp(createdAt),
    updated_at: isoStamp(createdAt),
    _createdAtDate: createdAt,
    _kebele: kebele,
  };
}

// ---------------------------------------------------------------------------
// Field seasons (baseline, before storyline mutation)
// ---------------------------------------------------------------------------
let seasonSeq = 0;
function nextSeasonId(): string {
  seasonSeq++;
  return `SEA-${pad(seasonSeq, 6)}`;
}

function pickCrop(field: FieldGen): string {
  const pool = field.irrigation === "rainfed"
    ? RAINFED_CROP_WEIGHTS
    : field.irrigation === "irrigated"
      ? IRRIGATED_CROP_WEIGHTS
      : rng.bool(0.5) ? IRRIGATED_CROP_WEIGHTS : RAINFED_CROP_WEIGHTS;
  return rng.weighted(pool);
}

// A given farmer plants a given field at roughly the same time every year (weather
// pulls it a week or two either way, but not across the whole sow window) — so anchor
// each field+crop to a preferred sow/harvest doy the first time it's seen, and only
// jitter modestly around it thereafter. Fully independent year-to-year planting dates
// (the original design) meant the self-baseline method the anomaly engine relies on
// was comparing unrelated points in the growth curve at a fixed calendar date, which
// showed up as enormous spurious deficits during calibration.
const preferredSowDoy = new Map<string, number>();
const preferredHarvestDoy = new Map<string, number>();
function anchoredDoy(cache: Map<string, number>, key: string, lo: number, hi: number, jitter: number): number {
  let base = cache.get(key);
  if (base === undefined) {
    base = rng.int(lo, hi);
    cache.set(key, base);
  }
  return Math.max(lo, Math.min(hi, base + rng.int(-jitter, jitter)));
}

// Smallholder rotation has real year-to-year persistence — farmers mostly replant the
// same staple. 70% chance of repeating the previous year's crop keeps same-field,
// cross-year NDVI comparisons meaningful (both for the demo and for the self-baseline
// method the Prompt-2 anomaly engine will use).
function makeBaselineSeason(field: FieldGen, year: number, prevCrop: string | null): FieldSeasonGen {
  if (rng.bool(0.05)) {
    return {
      id: nextSeasonId(), field_id: field.id, season_year: year, season: "meher",
      crop: "fallow", variety: null, planting_date: null, expected_harvest_date: null, actual_harvest_date: null,
      status: "fallow", _plantingDate: null, _actualHarvestDate: null,
    };
  }
  const crop = prevCrop && rng.bool(0.7) ? prevCrop : pickCrop(field);
  const cal = calendarFor(crop)!;
  const cropKey = `${field.id}::${crop}`;
  const sowDoy = anchoredDoy(preferredSowDoy, cropKey, cal.sowStartDoy, cal.sowEndDoy, 7);
  const harvestDoy = anchoredDoy(preferredHarvestDoy, cropKey, cal.harvestStartDoy, cal.harvestEndDoy, 7);
  const plantingDate = dateFromDoy(year, sowDoy);
  const expectedHarvest = dateFromDoy(year, harvestDoy);
  const yearEnd = new Date(Date.UTC(year, 11, 31));
  const rawActual = addDays(expectedHarvest, rng.int(-5, 15));
  const actualHarvest = rawActual > yearEnd ? yearEnd : rawActual;
  const varieties = VARIETIES_BY_CROP[crop] ?? [];
  const variety = varieties.length ? rng.pick(varieties) : null;

  return {
    id: nextSeasonId(), field_id: field.id, season_year: year, season: "meher",
    crop, variety,
    planting_date: isoDate(plantingDate),
    expected_harvest_date: isoDate(expectedHarvest),
    actual_harvest_date: isoDate(actualHarvest),
    status: "harvested",
    _plantingDate: plantingDate,
    _actualHarvestDate: actualHarvest,
  };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log("Seeding Crop Monitoring Platform (Bahir Dar Zuria)...");
  const db = openDb();
  resetSchema(db);

  const users = genUsers();
  const daUsers = usersByRole(users, "role-extension-agent");
  const allReviewers = users;

  // ---- Fields ----
  console.log("Generating fields...");
  const fields: FieldGen[] = [];
  for (let i = 1; i <= TOTAL_FIELDS; i++) fields.push(makeField(i));

  // ---- Baseline seasons ----
  console.log("Generating baseline field seasons...");
  const seasonsByField = new Map<string, FieldSeasonGen[]>();
  for (const f of fields) {
    const seasons: FieldSeasonGen[] = [];
    let prevCrop: string | null = null;
    for (const year of YEARS) {
      const s = makeBaselineSeason(f, year, prevCrop);
      seasons.push(s);
      if (s.crop !== "fallow") prevCrop = s.crop;
    }
    seasonsByField.set(f.id, seasons);
  }
  function seasonFor(fieldId: string, year: number): FieldSeasonGen | undefined {
    return seasonsByField.get(fieldId)!.find((s) => s.season_year === year);
  }

  // ---- Storyline selection ----
  console.log("Selecting designed storyline fields...");
  const assignedStoryFieldIds = new Set<string>();
  function takeCandidates(pred: (f: FieldGen) => boolean, n: number): FieldGen[] {
    const pool = fields.filter((f) => !assignedStoryFieldIds.has(f.id) && pred(f));
    const picked = rng.pickN(pool, n);
    picked.forEach((f) => assignedStoryFieldIds.add(f.id));
    return picked;
  }
  const has2025Seasonal = (f: FieldGen) => {
    const s = seasonFor(f.id, 2025);
    return !!s && CEREALS.includes(s.crop);
  };
  // Require the same crop across all 3 years so a same-field, cross-year comparison
  // (2025 vs. the 2023/2024 baseline) is meaningful for the demo chart — not confounded
  // by an unrelated crop switch.
  const sameCropAllYears = (f: FieldGen) => {
    const s23 = seasonFor(f.id, 2023), s24 = seasonFor(f.id, 2024), s25 = seasonFor(f.id, 2025);
    return !!s23 && !!s24 && !!s25 && s23.crop === s24.crop && s24.crop === s25.crop && CEREALS.includes(s25.crop);
  };

  const stressFields = takeCandidates(sameCropAllYears, 10);
  const lateFailedFields = takeCandidates(sameCropAllYears, 8);
  const floodFields = takeCandidates((f) => sameCropAllYears(f) && f._kebele.lakeshore, 6);
  const abandonedFields = takeCandidates(() => true, 5);
  const convertedFields = takeCandidates(() => true, 4);
  const mismatchFields = takeCandidates(has2025Seasonal, 7);

  console.log("Applying storyline mutations...");
  for (const f of abandonedFields) {
    seasonsByField.set(f.id, seasonsByField.get(f.id)!.filter((s) => s.season_year !== 2025));
    f.status = "abandoned";
  }

  const convertedDate = new Map<string, Date>();
  for (const f of convertedFields) {
    seasonsByField.set(f.id, seasonsByField.get(f.id)!.filter((s) => s.season_year !== 2025));
    f.status = "converted";
    convertedDate.set(f.id, rng.dateBetween(new Date("2025-01-15"), new Date("2025-04-15")));
  }

  const floodOverlays = new Map<string, number>();
  for (const f of floodFields) {
    const season = seasonFor(f.id, 2025)!;
    season.status = "failed";
    season.actual_harvest_date = null;
    season._actualHarvestDate = null;
    floodOverlays.set(f.id, rng.int(250, 273));
  }

  const lateFailedCap = new Map<string, number>();
  for (const f of lateFailedFields) {
    const season = seasonFor(f.id, 2025)!;
    const cal = calendarFor(season.crop)!;
    const delayedPlanting = dateFromDoy(2025, cal.sowEndDoy + rng.int(25, 45));
    season.planting_date = isoDate(delayedPlanting);
    season._plantingDate = delayedPlanting;
    season.expected_harvest_date = null;
    season.actual_harvest_date = null;
    season._actualHarvestDate = null;
    season.status = "failed";
    lateFailedCap.set(f.id, rng.float(0.22, 0.34));
  }

  const stressOverlays = new Map<string, { startDoy: number; depth: number; durationDays: number }>();
  for (const f of stressFields) {
    stressOverlays.set(f.id, {
      startDoy: rng.int(213, 227),
      depth: rng.float(0.18, 0.32),
      durationDays: rng.int(20, 35),
    });
  }

  const mismatchOverrides = new Map<string, { year: number; overrideCrop: string }>();
  for (const f of mismatchFields) {
    const season = seasonFor(f.id, 2025)!;
    const altCandidates = CEREALS.filter((c) => c !== season.crop);
    mismatchOverrides.set(f.id, { year: 2025, overrideCrop: rng.pick(altCandidates) });
  }

  // ---- Current season + cooperative-linked fallback status ----
  for (const f of fields) {
    const seasons = seasonsByField.get(f.id)!;
    const s2025 = seasons.find((s) => s.season_year === 2025);
    const s2024 = seasons.find((s) => s.season_year === 2024);
    f.current_season_id = (s2025 ?? s2024 ?? null)?.id ?? null;
  }

  fs.writeFileSync(
    path.join(DATA_DIR, "storylines.json"),
    JSON.stringify({
      stress_midseason_collapse: stressFields.map((f) => f.id),
      late_or_failed_greenup: lateFailedFields.map((f) => f.id),
      flood_affected_2025: floodFields.map((f) => f.id),
      abandoned: abandonedFields.map((f) => f.id),
      converted_to_nonag: convertedFields.map((f) => f.id),
      crop_mismatch: mismatchFields.map((f) => ({ id: f.id, overrideCrop: mismatchOverrides.get(f.id)!.overrideCrop })),
    }, null, 2)
  );

  console.log("Generating satellite index time-series (this takes a few seconds)...");
  const seriesRows = generateSeries(fields, seasonsByField, seasonFor, {
    floodOverlays, lateFailedCap, stressOverlays, mismatchOverrides,
  });

  console.log("Generating observation events...");
  const { events, eventsByField } = generateEvents(fields, seasonsByField, {
    convertedFields, convertedDate, floodFields, floodOverlays, allReviewers,
  });

  // ---- Derive current field state from the event log ----
  for (const f of fields) {
    const evs = (eventsByField.get(f.id) ?? []).slice().sort((a, b) => a._date.getTime() - b._date.getTime());
    const last = evs[evs.length - 1];
    f.updated_at = last ? last.created_at : f.created_at;
    f.confidence = last ? last.confidence : f.confidence;
  }

  console.log("Generating review queue...");
  const reviewQueue = generateReviewQueue(fields, daUsers, allReviewers);

  console.log("Generating conflicts...");
  const conflicts = generateConflicts(fields, seasonFor, eventsByField, events, mismatchFields, mismatchOverrides, allReviewers);

  console.log("Generating audit log...");
  const auditLog = generateAuditLog(conflicts, reviewQueue, users, fields);

  // -------------------------------------------------------------------------
  // Insert into SQLite
  // -------------------------------------------------------------------------
  console.log("Writing to SQLite...");
  const allSeasons = fields.flatMap((f) => seasonsByField.get(f.id)!);

  const insertAll = db.transaction(() => {
    const insOrg = db.prepare(`INSERT INTO organizations (id, name, type, location) VALUES (@id, @name, @type, @location)`);
    for (const o of ORGANIZATIONS) insOrg.run({ id: o.id, name: o.name, type: o.type, location: o.location ?? null });

    const insRole = db.prepare(`INSERT INTO roles (id, name, label, permissions_json) VALUES (@id, @name, @label, @permissions_json)`);
    for (const r of ROLES) insRole.run({ id: r.id, name: r.name, label: r.label, permissions_json: JSON.stringify(r.permissions) });

    const insSource = db.prepare(`INSERT INTO sources (id, type, name, provider, resolution_m, reliability_score) VALUES (@id, @type, @name, @provider, @resolution_m, @reliability_score)`);
    for (const s of SOURCES) insSource.run(s);

    const insUser = db.prepare(`INSERT INTO users (id, name, email, role_id, organization_id, title, avatar_color, active, created_at) VALUES (@id, @name, @email, @role_id, @organization_id, @title, @avatar_color, @active, @created_at)`);
    for (const u of users) insUser.run(u);

    const insCal = db.prepare(`INSERT INTO crop_calendar (id, crop, season, sow_start_doy, sow_end_doy, harvest_start_doy, harvest_end_doy, peak_ndvi_doy_start, peak_ndvi_doy_end) VALUES (@id, @crop, @season, @sowStartDoy, @sowEndDoy, @harvestStartDoy, @harvestEndDoy, @peakStartDoy, @peakEndDoy)`);
    for (const c of CROP_CALENDAR) insCal.run({ ...c, id: `${c.crop}_${c.season}` });

    const insField = db.prepare(`INSERT INTO fields (id, parcel_number, plus_code, kebele, woreda, centroid_lat, centroid_lng, boundary_geojson, area_ha, farmer_name, cooperative_id, irrigation, soil_class, status, current_season_id, confidence, created_at, updated_at)
      VALUES (@id, @parcel_number, @plus_code, @kebele, @woreda, @centroid_lat, @centroid_lng, @boundary_geojson, @area_ha, @farmer_name, @cooperative_id, @irrigation, @soil_class, @status, @current_season_id, @confidence, @created_at, @updated_at)`);
    for (const f of fields) insField.run(f);

    const insSeason = db.prepare(`INSERT INTO field_seasons (id, field_id, season_year, season, crop, variety, planting_date, expected_harvest_date, actual_harvest_date, status)
      VALUES (@id, @field_id, @season_year, @season, @crop, @variety, @planting_date, @expected_harvest_date, @actual_harvest_date, @status)`);
    for (const s of allSeasons) insSeason.run(s);

    const insSeries = db.prepare(`INSERT INTO field_index_series (id, field_id, obs_date, source, ndvi, ndmi, evi, savi, vv_backscatter, cloud_frac, valid)
      VALUES (@id, @field_id, @obs_date, @source, @ndvi, @ndmi, @evi, @savi, @vv_backscatter, @cloud_frac, @valid)`);
    for (const r of seriesRows) insSeries.run(r);

    const insEvent = db.prepare(`INSERT INTO observation_event (id, field_id, event_type, event_date, recorded_at, source_id, confidence, description, geometry_geojson, review_status, reviewer_id, reviewed_at, evidence_json, metadata_json, created_at)
      VALUES (@id, @field_id, @event_type, @event_date, @recorded_at, @source_id, @confidence, @description, @geometry_geojson, @review_status, @reviewer_id, @reviewed_at, @evidence_json, @metadata_json, @created_at)`);
    for (const e of events) insEvent.run(e);

    const insReview = db.prepare(`INSERT INTO review_queue (id, source_id, source_record_json, candidate_field_id, match_score, score_breakdown_json, status, assigned_to, priority, created_at, resolved_at, resolution_notes)
      VALUES (@id, @source_id, @source_record_json, @candidate_field_id, @match_score, @score_breakdown_json, @status, @assigned_to, @priority, @created_at, @resolved_at, @resolution_notes)`);
    for (const r of reviewQueue) insReview.run(r);

    const insConflict = db.prepare(`INSERT INTO conflicts (id, field_id, conflict_type, priority, status, event_id_a, event_id_b, description, detected_at, resolved_at, resolved_by, resolution_notes)
      VALUES (@id, @field_id, @conflict_type, @priority, @status, @event_id_a, @event_id_b, @description, @detected_at, @resolved_at, @resolved_by, @resolution_notes)`);
    for (const c of conflicts) insConflict.run(c);

    const insAudit = db.prepare(`INSERT INTO audit_log (id, user_id, action, entity_type, entity_id, details_json, created_at) VALUES (@id, @user_id, @action, @entity_type, @entity_id, @details_json, @created_at)`);
    for (const a of auditLog) insAudit.run(a);
  });
  insertAll();

  const summary = {
    fields: fields.length,
    field_seasons: allSeasons.length,
    field_index_series: seriesRows.length,
    observation_events: events.length,
    review_queue: reviewQueue.length,
    conflicts: conflicts.length,
    users: users.length,
    organizations: ORGANIZATIONS.length,
    crop_calendar_rows: CROP_CALENDAR.length,
    storyline_stress: stressFields.length,
    storyline_late_failed: lateFailedFields.length,
    storyline_flood: floodFields.length,
    storyline_abandoned: abandonedFields.length,
    storyline_converted: convertedFields.length,
    storyline_crop_mismatch: mismatchFields.length,
  };
  console.log("\nSeed complete:");
  console.table(summary);
  console.log(`\nStoryline field IDs written to ${path.join(DATA_DIR, "storylines.json")}`);
  console.log(`Example stress-collapse field for the demo: ${stressFields[0]?.id}`);
  db.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
