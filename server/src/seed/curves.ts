import { Rng } from "./rng.js";
import { PEAK_NDVI_RANGE, BARE_SOIL_NDVI_RANGE } from "./cropData.js";

export function dayOfYear(d: Date): number {
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.floor((d.getTime() - start) / 86_400_000) + 1;
}

export function dateFromDoy(year: number, doy: number): Date {
  return new Date(Date.UTC(year, 0, 1) + (doy - 1) * 86_400_000);
}

export function addDays(d: Date, days: number): Date {
  return new Date(d.getTime() + days * 86_400_000);
}

function sigmoid(t: number, t0: number, k: number): number {
  return 1 / (1 + Math.exp(-k * (t - t0)));
}

export interface CurveParams {
  bare: number;
  peak: number;
  riseCenter: number;
  riseRate: number;
  fallCenter: number;
  fallRate: number;
}

export interface TimingParams { riseCenter: number; riseRate: number; fallCenter: number; fallRate: number; }
export interface MagnitudeParams { bare: number; peak: number; }

// Rise/fall TIMING (when the crop greens up and senesces) — kept stable per field+crop
// across years by the caller (see genSeries.ts): a given farmer plants and manages a
// given field at similar relative timing year to year, so this should NOT be
// re-randomized every season. Independently re-randomizing it was the single biggest
// source of false positives when the Prompt-2 anomaly engine compared a field against
// its own history: a multi-week timing shift at a fixed calendar date reads as a huge
// swing even with no real change in crop health.
export function timingParamsFor(rng: Rng): TimingParams {
  const plateauCenter = rng.int(60, 75); // days after planting
  return {
    riseCenter: plateauCenter - rng.int(20, 28),
    riseRate: rng.float(0.09, 0.13),
    fallCenter: plateauCenter + rng.int(20, 30),
    fallRate: rng.float(0.07, 0.11),
  };
}

// Peak/bare MAGNITUDE — redrawn every year: real season-to-season yield variation
// (weather, management) genuinely does vary the canopy density a field reaches.
export function magnitudeParamsFor(crop: string, rng: Rng): MagnitudeParams {
  const [peakLo, peakHi] = PEAK_NDVI_RANGE[crop] ?? [0.5, 0.7];
  const [bareLo, bareHi] = BARE_SOIL_NDVI_RANGE;
  return { bare: rng.float(bareLo, bareHi), peak: rng.float(peakLo, peakHi) };
}

export function curveParamsFor(crop: string, rng: Rng): CurveParams {
  return { ...magnitudeParamsFor(crop, rng), ...timingParamsFor(rng) };
}

export interface YearCurveCtx {
  kind: "seasonal" | "fallow" | "gap" | "khat" | "vegetables";
  bare: number;
  params?: CurveParams;
  plantingDate?: Date;
  vegPeak?: number;
  vegPhaseOffsetDays?: number;
  vegCycleDays?: number;
  khatAmplitude?: number;
  khatPhaseOffsetDays?: number;
  stress?: { startDoy: number; depth: number; durationDays: number };
  floodDoy?: number;
  capPeakAt?: number;
}

function clamp01(v: number): number {
  return Math.max(0.02, Math.min(0.95, v));
}

/** Samples NDVI for a given date under a precomputed per-field-year curve context. */
export function sampleNdvi(ctx: YearCurveCtx, date: Date, rng: Rng): number {
  const doy = dayOfYear(date);
  let value: number;

  if (ctx.kind === "fallow" || ctx.kind === "gap") {
    value = ctx.bare;
  } else if (ctx.kind === "khat") {
    value = ctx.bare + ctx.khatAmplitude! * (0.5 + 0.5 * Math.sin(((doy - ctx.khatPhaseOffsetDays!) / 365) * 2 * Math.PI));
  } else if (ctx.kind === "vegetables") {
    const cyclePos = ((doy + ctx.vegPhaseOffsetDays!) % ctx.vegCycleDays!) / ctx.vegCycleDays!;
    const hump = Math.sin(cyclePos * Math.PI);
    value = ctx.bare + (ctx.vegPeak! - ctx.bare) * Math.max(0, hump);
  } else {
    const t = (date.getTime() - ctx.plantingDate!.getTime()) / 86_400_000;
    if (t < 0) {
      value = ctx.bare;
    } else {
      const p = ctx.params!;
      const cappedPeak = ctx.capPeakAt !== undefined ? Math.min(p.peak, ctx.capPeakAt) : p.peak;
      const up = sigmoid(t, p.riseCenter, p.riseRate);
      const down = 1 - sigmoid(t, p.fallCenter, p.fallRate);
      value = p.bare + (cappedPeak - p.bare) * Math.max(0, up) * Math.max(0, down);
    }
    if (ctx.stress) {
      const daysIntoStress = doy - ctx.stress.startDoy;
      if (daysIntoStress >= 0 && daysIntoStress <= ctx.stress.durationDays) {
        const windowPos = daysIntoStress / ctx.stress.durationDays;
        const bell = Math.sin(windowPos * Math.PI);
        value -= ctx.stress.depth * bell;
      }
    }
    if (ctx.floodDoy !== undefined && doy >= ctx.floodDoy) {
      const daysSinceFlood = doy - ctx.floodDoy;
      const decay = Math.exp(-daysSinceFlood / 6);
      const floodedValue = ctx.bare + (value - ctx.bare) * decay * 0.15;
      value = Math.min(value, floodedValue);
    }
  }

  value += rng.gaussian(0, 0.018);
  return Number(clamp01(value).toFixed(4));
}

export function deriveNdmi(ndvi: number, irrigation: string, ctx: YearCurveCtx, rng: Rng): number {
  const irrigationBoost = irrigation === "irrigated" ? 0.08 : irrigation === "partially_irrigated" ? 0.04 : 0;
  let ndmi = ndvi * 0.72 + irrigationBoost;
  if (ctx.floodDoy !== undefined) ndmi += 0.15; // waterlogging raises moisture signal even as vegetation NDVI crashes
  ndmi += rng.gaussian(0, 0.02);
  return Number(Math.max(-0.2, Math.min(0.9, ndmi)).toFixed(4));
}

export function sampleVv(ctx: YearCurveCtx, ndviRef: number, doy: number, rng: Rng): number {
  let vv = -11 + ndviRef * 4;
  if (ctx.floodDoy !== undefined && doy >= ctx.floodDoy && doy <= ctx.floodDoy + 30) {
    vv = -19 + rng.gaussian(0, 1.2); // flood signature: specular drop in VV backscatter
  }
  vv += rng.gaussian(0, 0.8);
  return Number(vv.toFixed(2));
}

export function cloudInfoFor(date: Date, rng: Rng): { cloud_frac: number; valid: number } {
  const doy = dayOfYear(date);
  const inKiremt = doy >= 152 && doy <= 274; // roughly Jun-Sep
  if (inKiremt) {
    if (rng.bool(0.72)) return { cloud_frac: Number(rng.float(0.45, 0.95).toFixed(2)), valid: 0 };
    return { cloud_frac: Number(rng.float(0.05, 0.35).toFixed(2)), valid: 1 };
  }
  if (rng.bool(0.08)) return { cloud_frac: Number(rng.float(0.42, 0.7).toFixed(2)), valid: 0 };
  return { cloud_frac: Number(rng.float(0, 0.2).toFixed(2)), valid: 1 };
}
