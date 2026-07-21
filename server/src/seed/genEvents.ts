import { Rng } from "./rng.js";
import { SOURCES } from "./refData.js";
import { dateFromDoy } from "./curves.js";
import type { EventGen, FieldGen, FieldSeasonGen, UserGen } from "./types.js";

const rng = new Rng(20260723);
const NOW = new Date("2026-02-01T12:00:00Z");
const FIELD_EPOCH_START = new Date("2022-01-01T00:00:00Z");
const TARGET_EVENTS = 12_000;

const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const isoStamp = (d: Date) => d.toISOString();
const pad = (n: number, w: number) => String(n).padStart(w, "0");
const clampDate = (d: Date) => (d > NOW ? NOW : d < FIELD_EPOCH_START ? FIELD_EPOCH_START : d);
const daysAfter = (d: Date, days: number) => clampDate(new Date(d.getTime() + days * 86_400_000));
const titleCaseCrop = (c: string) => c.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());

function sourceFor(type: string): typeof SOURCES[number] {
  const byType: Record<string, string[]> = {
    field_registered: ["src-da-visit", "src-gov-import"],
    boundary_corrected: ["src-drone", "src-da-visit"],
    planting_recorded: ["src-da-visit", "src-farmer-report", "src-coop-record"],
    harvest_recorded: ["src-da-visit", "src-farmer-report", "src-coop-record"],
    crop_change: ["src-farmer-report", "src-da-visit"],
    irrigation_installed: ["src-da-visit", "src-coop-record"],
    land_conversion: ["src-drone", "src-da-visit"],
    flood_affected: ["src-drone", "src-da-visit", "src-sentinel1"],
    field_visit: ["src-da-visit"],
    no_change: ["src-sentinel2", "src-sentinel1", "src-da-visit"],
  };
  const ids = byType[type] ?? ["src-da-visit"];
  const picked = rng.pick(ids);
  return SOURCES.find((s) => s.id === picked)!;
}

function confidenceFor(source: typeof SOURCES[number]): number {
  const base = source.reliability_score;
  return Number(Math.min(0.99, Math.max(0.35, rng.float(base - 0.18, base + 0.05))).toFixed(2));
}

function evidenceFor(source: typeof SOURCES[number]): { type: string; label: string }[] {
  switch (source.type) {
    case "satellite_sentinel2": return [{ type: "image", label: "Sentinel-2 NDVI Composite" }];
    case "satellite_sentinel1": return [{ type: "image", label: "Sentinel-1 SAR Backscatter Composite" }];
    case "drone_survey": return [{ type: "image", label: "Drone Orthophoto" }, { type: "document", label: "Flight Survey Report" }];
    case "da_field_visit": return [{ type: "document", label: "DA Field Visit Form" }, { type: "image", label: "Field Photo" }];
    case "farmer_report": return [{ type: "document", label: "Farmer Self-Report" }];
    case "cooperative_record": return [{ type: "document", label: "Cooperative Record" }];
    case "government_import": return [{ type: "document", label: "Bureau Imported Record" }];
    default: return [{ type: "document", label: "Supporting Record" }];
  }
}

function reviewStatusFor(source: typeof SOURCES[number], confidence: number): string {
  if (source.type === "farmer_report") return rng.bool(0.4) ? "pending" : "verified";
  if (source.type === "satellite_sentinel2" || source.type === "satellite_sentinel1") {
    return confidence < 0.7 ? "pending" : rng.bool(0.5) ? "verified" : "auto_confirmed";
  }
  return rng.bool(0.85) ? "auto_confirmed" : "verified";
}

export function generateEvents(
  fields: FieldGen[],
  seasonsByField: Map<string, FieldSeasonGen[]>,
  opts: {
    convertedFields: FieldGen[]; convertedDate: Map<string, Date>;
    floodFields: FieldGen[]; floodOverlays: Map<string, number>;
    allReviewers: UserGen[];
  },
): { events: EventGen[]; eventsByField: Map<string, EventGen[]> } {
  let eventSeq = 0;
  const nextEventId = () => { eventSeq++; return `EVT-${pad(eventSeq, 6)}`; };

  const events: EventGen[] = [];
  const eventsByField = new Map<string, EventGen[]>();

  function addEvent(f: FieldGen, opts2: {
    type: string; date: Date; description: string; metadata?: Record<string, unknown>; geometry?: string | null;
  }): EventGen {
    const source = sourceFor(opts2.type);
    const confidence = confidenceFor(source);
    const reviewStatus = reviewStatusFor(source, confidence);
    const lagDays = source.type === "government_import" ? rng.int(0, 60) : rng.int(0, 7);
    const recordedAt = daysAfter(opts2.date, lagDays);
    const reviewer = reviewStatus === "verified" || reviewStatus === "rejected" ? rng.pick(opts.allReviewers) : null;
    const ev: EventGen = {
      id: nextEventId(), field_id: f.id, event_type: opts2.type, event_date: isoDate(opts2.date),
      recorded_at: isoStamp(recordedAt), source_id: source.id, confidence, description: opts2.description,
      geometry_geojson: opts2.geometry ?? null, review_status: reviewStatus,
      reviewer_id: reviewer?.id ?? null,
      reviewed_at: reviewer ? isoStamp(daysAfter(recordedAt, rng.int(0, 10))) : null,
      evidence_json: JSON.stringify(evidenceFor(source)), metadata_json: JSON.stringify(opts2.metadata ?? {}),
      created_at: isoStamp(recordedAt), _date: opts2.date,
    };
    events.push(ev);
    const arr = eventsByField.get(f.id) ?? [];
    arr.push(ev);
    eventsByField.set(f.id, arr);
    return ev;
  }

  // field_registered
  for (const f of fields) {
    addEvent(f, {
      type: "field_registered", date: f._createdAtDate,
      description: `Field ${f.id} registered in ${f.kebele} kebele (${f.area_ha} ha, ${f.irrigation.replace(/_/g, " ")}).`,
      metadata: { area_ha: f.area_ha, soil_class: f.soil_class },
    });
  }

  // planting_recorded + harvest_recorded
  for (const f of fields) {
    for (const s of seasonsByField.get(f.id)!) {
      if (s.crop === "fallow") continue;
      if (s._plantingDate) {
        addEvent(f, {
          type: "planting_recorded", date: s._plantingDate,
          description: `${titleCaseCrop(s.crop)} planting recorded for the ${s.season_year} ${s.season} season${s.variety ? ` (variety: ${s.variety})` : ""}.`,
          metadata: { crop: s.crop, variety: s.variety, season_year: s.season_year },
        });
      }
      if (s.status === "harvested" && s._actualHarvestDate) {
        addEvent(f, {
          type: "harvest_recorded", date: s._actualHarvestDate,
          description: `${titleCaseCrop(s.crop)} harvest recorded for the ${s.season_year} ${s.season} season.`,
          metadata: { crop: s.crop, season_year: s.season_year },
        });
      }
    }
  }

  // crop_change
  for (const f of fields) {
    const seasons = seasonsByField.get(f.id)!.slice().sort((a, b) => a.season_year - b.season_year);
    for (let i = 1; i < seasons.length; i++) {
      const prev = seasons[i - 1], cur = seasons[i];
      if (prev.crop !== cur.crop && cur._plantingDate && rng.bool(0.4)) {
        addEvent(f, {
          type: "crop_change", date: cur._plantingDate,
          description: `Crop changed from ${titleCaseCrop(prev.crop)} (${prev.season_year}) to ${titleCaseCrop(cur.crop)} (${cur.season_year}).`,
          metadata: { from: prev.crop, to: cur.crop },
        });
      }
    }
  }

  // irrigation_installed
  const irrigatedFields = fields.filter((f) => f.irrigation !== "rainfed");
  for (const f of irrigatedFields) {
    const date = daysAfter(f._createdAtDate, rng.int(20, 300));
    addEvent(f, {
      type: "irrigation_installed", date,
      description: `${f.irrigation === "irrigated" ? "Full" : "Partial"} irrigation infrastructure installed on field ${f.id}.`,
      metadata: { irrigation: f.irrigation },
    });
  }

  // land_conversion
  for (const f of opts.convertedFields) {
    const date = opts.convertedDate.get(f.id)!;
    addEvent(f, {
      type: "land_conversion", date,
      description: `Field ${f.id} converted to non-agricultural use; no ${date.getUTCFullYear()} meher season planted.`,
      metadata: { previous_status: "active" },
    });
  }

  // flood_affected + follow-up field_visit
  for (const f of opts.floodFields) {
    const doy = opts.floodOverlays.get(f.id)!;
    const date = dateFromDoy(2025, doy);
    addEvent(f, {
      type: "flood_affected", date,
      description: `Flooding observed on field ${f.id} following heavy lakeshore/river-area rainfall; standing water and crop damage confirmed.`,
      metadata: { season_year: 2025 },
    });
    addEvent(f, {
      type: "field_visit", date: daysAfter(date, rng.int(3, 10)),
      description: `Follow-up DA visit confirmed flood damage on field ${f.id}; crop considered a loss for the 2025 season.`,
      metadata: { outcome: "flood_loss" },
    });
  }

  // boundary_corrected
  const boundaryTargets = rng.pickN(fields, 50);
  for (const f of boundaryTargets) {
    const date = daysAfter(f._createdAtDate, rng.int(60, 900));
    addEvent(f, {
      type: "boundary_corrected", date,
      description: `Field boundary corrected for ${f.id} following re-survey.`,
      geometry: f.boundary_geojson,
    });
  }

  // filler: no_change / field_visit to reach target event count
  while (events.length < TARGET_EVENTS) {
    const f = rng.pick(fields);
    const type = rng.weighted<string>([["no_change", 62], ["field_visit", 38]]);
    const date = rng.dateBetween(f._createdAtDate, NOW);
    const description = type === "no_change"
      ? "Scheduled re-observation: no material change detected since last pass."
      : `Routine DA field visit conducted for field ${f.id}.`;
    addEvent(f, { type, date, description });
  }

  return { events, eventsByField };
}
