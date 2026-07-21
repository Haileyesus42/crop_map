import { Rng } from "./rng.js";
import { BARE_SOIL_NDVI_RANGE, PEAK_NDVI_RANGE } from "./cropData.js";
import {
  addDays, cloudInfoFor, deriveNdmi, magnitudeParamsFor, sampleNdvi, sampleVv, timingParamsFor,
  type TimingParams, type YearCurveCtx,
} from "./curves.js";
import type { FieldGen, FieldSeasonGen, SeasonForFn, SeriesRow, StorylineOverlays } from "./types.js";

const rng = new Rng(20260722);
const YEARS = [2023, 2024, 2025];

const isoDate = (d: Date) => d.toISOString().slice(0, 10);
const pad = (n: number, w: number) => String(n).padStart(w, "0");

// A field's phenology TIMING (green-up/senescence pace) is stable across years for the
// same crop; only magnitude (bare/peak) is redrawn per year. See curves.ts.
const timingCache = new Map<string, TimingParams>();
function timingFor(fieldId: string, crop: string): TimingParams {
  const key = `${fieldId}::${crop}`;
  let timing = timingCache.get(key);
  if (!timing) {
    timing = timingParamsFor(rng);
    timingCache.set(key, timing);
  }
  return timing;
}

function buildYearCurveCtx(
  field: FieldGen,
  year: number,
  season: FieldSeasonGen | undefined,
  overlays: StorylineOverlays,
): YearCurveCtx {
  if (!season) return { kind: "gap", bare: rng.float(...BARE_SOIL_NDVI_RANGE) };
  if (season.crop === "fallow") return { kind: "fallow", bare: rng.float(...BARE_SOIL_NDVI_RANGE) };
  if (season.crop === "khat") {
    return {
      kind: "khat", bare: rng.float(0.35, 0.45),
      khatAmplitude: rng.float(0.08, 0.18), khatPhaseOffsetDays: rng.int(0, 365),
    };
  }
  if (season.crop === "vegetables") {
    return {
      kind: "vegetables", bare: rng.float(...BARE_SOIL_NDVI_RANGE),
      vegPeak: rng.float(...PEAK_NDVI_RANGE.vegetables), vegPhaseOffsetDays: rng.int(0, 80), vegCycleDays: rng.int(70, 95),
    };
  }

  const override = overlays.mismatchOverrides.get(field.id);
  const curveCrop = override && override.year === year ? override.overrideCrop : season.crop;
  const magnitude = magnitudeParamsFor(curveCrop, rng);
  const timing = timingFor(field.id, curveCrop);
  const params = { ...magnitude, ...timing };
  const ctx: YearCurveCtx = { kind: "seasonal", bare: params.bare, params, plantingDate: season._plantingDate! };

  if (year === 2025) {
    const stress = overlays.stressOverlays.get(field.id);
    if (stress) ctx.stress = stress;
    const floodDoy = overlays.floodOverlays.get(field.id);
    if (floodDoy !== undefined) ctx.floodDoy = floodDoy;
    const cap = overlays.lateFailedCap.get(field.id);
    if (cap !== undefined) ctx.capPeakAt = cap;
  }
  return ctx;
}

let seriesSeq = 0;
function nextSeriesId(): string {
  seriesSeq++;
  return `IDX-${pad(seriesSeq, 7)}`;
}

export function generateSeries(
  fields: FieldGen[],
  seasonsByField: Map<string, FieldSeasonGen[]>,
  seasonFor: SeasonForFn,
  overlays: StorylineOverlays,
): SeriesRow[] {
  const rows: SeriesRow[] = [];

  for (const f of fields) {
    for (const year of YEARS) {
      const season = seasonFor(f.id, year);
      const ctx = buildYearCurveCtx(f, year, season, overlays);
      const yearStart = new Date(Date.UTC(year, 0, 1));
      const yearEnd = new Date(Date.UTC(year, 11, 31));

      for (let d = yearStart; d <= yearEnd; d = addDays(d, 5)) {
        const { cloud_frac, valid } = cloudInfoFor(d, rng);
        const ndviRaw = sampleNdvi(ctx, d, rng);
        let ndvi: number | null = null, ndmi: number | null = null, evi: number | null = null, savi: number | null = null;
        if (valid) {
          ndvi = ndviRaw;
          ndmi = deriveNdmi(ndviRaw, f.irrigation, ctx, rng);
          evi = Number(Math.max(0, Math.min(1, ndviRaw * 0.92 + rng.gaussian(0, 0.015))).toFixed(4));
          savi = Number(Math.max(0, Math.min(1, ndviRaw * 0.85 + rng.gaussian(0, 0.015))).toFixed(4));
        }
        rows.push({
          id: nextSeriesId(), field_id: f.id, obs_date: isoDate(d), source: "S2",
          ndvi, ndmi, evi, savi, vv_backscatter: null, cloud_frac, valid,
        });
      }

      for (let d = yearStart; d <= yearEnd; d = addDays(d, 12)) {
        const ndviRef = sampleNdvi(ctx, d, rng);
        const vv = sampleVv(ctx, ndviRef, dayOfYearLocal(d), rng);
        rows.push({
          id: nextSeriesId(), field_id: f.id, obs_date: isoDate(d), source: "S1",
          ndvi: null, ndmi: null, evi: null, savi: null, vv_backscatter: vv, cloud_frac: 0, valid: 1,
        });
      }
    }
  }
  return rows;
}

function dayOfYearLocal(d: Date): number {
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.floor((d.getTime() - start) / 86_400_000) + 1;
}
