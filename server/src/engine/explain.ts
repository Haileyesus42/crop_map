function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}
function titleCase(s: string): string {
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function explainUnderperformance(opts: {
  crop: string; kebele: string; deficitPct: number | null;
  cohortFlagged: boolean; cohortPercentileThreshold?: number;
}): string {
  const { crop, kebele, deficitPct, cohortFlagged } = opts;
  const parts: string[] = [];
  if (deficitPct !== null) {
    parts.push(`NDVI is ${pct(deficitPct)} below this field's own 3-year norm for this growth stage`);
  } else {
    parts.push(`NDVI is below this field's own 3-year norm for this growth stage`);
  }
  if (cohortFlagged) {
    parts.push(`and below the 15th percentile of ${titleCase(crop)} fields in ${kebele} planted the same week`);
  }
  return `${parts.join(" ")}.`;
}

export function explainNoGreenUp(opts: { crop: string; daysPastSowEnd: number | null; peakNdviSoFar: number | null }): string {
  const { crop, daysPastSowEnd, peakNdviSoFar } = opts;
  const peakStr = peakNdviSoFar !== null ? peakNdviSoFar.toFixed(2) : "no reading";
  return `${titleCase(crop)} was expected to be established by now, but NDVI has not exceeded ${peakStr} in the ${daysPastSowEnd ?? "?"} days since the normal sowing window closed — the crop does not appear to have established.`;
}

export function explainPossibleFlood(opts: { vvAtFlood: number | null; ndviDrop: number | null; usedS1Fallback: boolean }): string {
  const { vvAtFlood, ndviDrop, usedS1Fallback } = opts;
  if (usedS1Fallback) {
    return `Sentinel-1 radar backscatter dropped sharply to ${vvAtFlood?.toFixed(1) ?? "?"} dB — a signature consistent with standing water — while optical imagery was cloud-masked, so this alert is based on radar alone.`;
  }
  return `NDVI dropped by ${ndviDrop !== null ? ndviDrop.toFixed(2) : "a notable margin"} coinciding with a Sentinel-1 backscatter drop to ${vvAtFlood?.toFixed(1) ?? "?"} dB, consistent with flooding.`;
}

export function explainPossibleConversion(opts: { flatDays: number | null; meanNdvi: number | null }): string {
  const { flatDays, meanNdvi } = opts;
  return `NDVI has stayed flat at bare-soil levels (avg ${meanNdvi !== null ? meanNdvi.toFixed(2) : "?"}) for ${flatDays ?? "?"} days with no recorded planting — this field may have been converted to non-agricultural use or abandoned.`;
}

export function explainKebeleDroughtWatch(opts: { crop: string; kebele: string; affectedFraction: number; cohortSize: number }): string {
  const { crop, kebele, affectedFraction, cohortSize } = opts;
  return `${pct(affectedFraction)} of ${cohortSize} ${titleCase(crop)} fields in ${kebele} are showing a simultaneous NDVI decline relative to their own history — consistent with a regional condition (e.g. drought) rather than a single-field problem.`;
}
