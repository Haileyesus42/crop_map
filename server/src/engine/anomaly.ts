import { dateFromDoy } from "../seed/curves.js";
import { daysBetween, dayOfYear, doyDistance, longestRun, medianIqr, percentile, type Run } from "./stats.js";

export interface OpticalObs { obs_date: string; ndvi: number; ndmi?: number | null; }
export interface RadarObs { obs_date: string; vv: number; }
export type Severity = "watch" | "alert" | "critical";

// ---------------------------------------------------------------------------
// 1. Self-baseline: is this field doing worse than ITS OWN history at this
//    point in the growing season?
// ---------------------------------------------------------------------------
export interface SelfBaselineResult {
  flagged: boolean;
  run: Run | null;
  latestNdvi: number | null;
  latestObsDate: string | null;
  baselineMedian: number | null;
  baselineIqr: number | null;
  deficitPct: number | null;
  sampleSize: number;
}

export function detectSelfBaselineAnomaly(
  currentSeries: OpticalObs[],
  priorYearsSeries: OpticalObs[][],
  opts: { doyWindow?: number; minSamples?: number; iqrMultiplier?: number; minRun?: number; iqrFloorFraction?: number; iqrFloorMin?: number } = {},
): SelfBaselineResult {
  const { doyWindow = 15, minSamples = 3, iqrMultiplier = 1.5, minRun = 2, iqrFloorFraction = 0.12, iqrFloorMin = 0.05 } = opts;
  const priorFlat = priorYearsSeries.flat();
  const none: SelfBaselineResult = {
    flagged: false, run: null, latestNdvi: null, latestObsDate: null,
    baselineMedian: null, baselineIqr: null, deficitPct: null, sampleSize: 0,
  };
  if (!currentSeries.length || !priorFlat.length) return none;

  // A handful of historical points can produce a tiny, unrepresentative IQR (e.g. 3
  // samples that happen to cluster), making the threshold nearly equal to the median
  // and flagging ordinary field-to-field variation as an anomaly. Floor it relative to
  // the median so small samples can't produce an unrealistically tight band — kept
  // small so it only catches degenerate tiny-sample cases, not genuine dips.
  const iqrFloor = (med: number) => Math.max(iqrFloorMin, med * iqrFloorFraction);

  const flags: boolean[] = [];
  const baselines: ({ median: number; iqr: number } | null)[] = [];
  const severeFlags: boolean[] = [];
  for (const obs of currentSeries) {
    const doy = dayOfYear(obs.obs_date);
    const nearby = priorFlat.filter((p) => doyDistance(dayOfYear(p.obs_date), doy) <= doyWindow).map((p) => p.ndvi);
    if (nearby.length < minSamples) { flags.push(false); severeFlags.push(false); baselines.push(null); continue; }
    const { median, iqr: rawIqr } = medianIqr(nearby);
    const iqr = Math.max(rawIqr, iqrFloor(median));
    const threshold = median - iqrMultiplier * iqr;
    flags.push(obs.ndvi < threshold);
    // A single reading this far below baseline (or an outright crop-failure-range value
    // during what baseline says should be an established growing season) is unambiguous
    // on its own — cloud gaps can leave exactly one clear look at a real collapse, and
    // requiring a second consecutive confirmation would silently drop it.
    severeFlags.push(obs.ndvi < median - 2.5 * iqr || (median > 0.35 && obs.ndvi < 0.1));
    baselines.push({ median, iqr });
  }

  const run = longestRun(flags);
  const severeRun = longestRun(severeFlags);
  const effectiveRun = run && run.length >= minRun ? run : (severeRun && severeRun.length >= 1 ? severeRun : null);
  if (!effectiveRun) return none;

  const lastIdx = effectiveRun.endIndex;
  const baseline = baselines[lastIdx]!;
  const latestNdvi = currentSeries[lastIdx].ndvi;
  return {
    flagged: true,
    run: effectiveRun,
    latestNdvi,
    latestObsDate: currentSeries[lastIdx].obs_date,
    baselineMedian: baseline.median,
    baselineIqr: baseline.iqr,
    deficitPct: baseline.median > 0 ? (baseline.median - latestNdvi) / baseline.median : null,
    sampleSize: priorFlat.length,
  };
}

// ---------------------------------------------------------------------------
// 2. Cohort comparison: is this field worse than its peers (same crop, same
//    kebele, planted within ~15 days), regardless of its own history?
// ---------------------------------------------------------------------------
export interface CohortMember { fieldId: string; series: OpticalObs[]; }

export interface CohortResult {
  flagged: boolean;
  run: Run | null;
  cohortSize: number;
  cohortP15: number | null;
}

export function detectCohortAnomaly(
  targetSeries: OpticalObs[],
  cohortMembers: CohortMember[],
  opts: { minCohortSize?: number; percentileThreshold?: number; minRun?: number; dateToleranceDays?: number } = {},
): CohortResult {
  const { minCohortSize = 3, percentileThreshold = 15, minRun = 2, dateToleranceDays = 4 } = opts;
  const none: CohortResult = { flagged: false, run: null, cohortSize: cohortMembers.length, cohortP15: null };
  if (cohortMembers.length < minCohortSize || !targetSeries.length) return none;

  const flags: boolean[] = [];
  let lastP15: number | null = null;
  for (const obs of targetSeries) {
    const peerValues: number[] = [];
    for (const peer of cohortMembers) {
      for (const p of peer.series) {
        if (Math.abs(daysBetween(obs.obs_date, p.obs_date)) <= dateToleranceDays) { peerValues.push(p.ndvi); break; }
      }
    }
    if (peerValues.length < minCohortSize) { flags.push(false); continue; }
    const p15 = percentile(peerValues, percentileThreshold);
    lastP15 = p15;
    flags.push(obs.ndvi < p15);
  }

  const run = longestRun(flags);
  if (!run || run.length < minRun) return { ...none, cohortP15: lastP15 };
  return { flagged: true, run, cohortSize: cohortMembers.length, cohortP15: lastP15 };
}

// ---------------------------------------------------------------------------
// Cohort-wide decision: if most of the cohort is self-baseline-flagged at the
// same time, this is a regional event (drought), not N separate field problems.
// ---------------------------------------------------------------------------
export interface CohortMemberBaseline { fieldId: string; selfBaseline: SelfBaselineResult; }

export interface CohortWideDecision {
  cohortWide: boolean;
  affectedFraction: number;
  flaggedFieldIds: string[];
}

export function detectCohortWideDecline(
  members: CohortMemberBaseline[],
  opts: { minCohortSize?: number; fractionThreshold?: number } = {},
): CohortWideDecision {
  const { minCohortSize = 4, fractionThreshold = 0.5 } = opts;
  const flaggedFieldIds = members.filter((m) => m.selfBaseline.flagged).map((m) => m.fieldId);
  const affectedFraction = members.length ? flaggedFieldIds.length / members.length : 0;
  return {
    cohortWide: members.length >= minCohortSize && affectedFraction >= fractionThreshold,
    affectedFraction,
    flaggedFieldIds,
  };
}

// ---------------------------------------------------------------------------
// 3. Calendar checks
// ---------------------------------------------------------------------------
export interface NoGreenUpResult { flagged: boolean; daysPastSowEnd: number | null; peakNdviSoFar: number | null; }

// `referenceDate` is whatever the caller wants "the clock" to start from — the crop
// calendar's sow-end date (spec-literal) or the field's own actual planting date (more
// robust against fields planted late-but-still-within-window; see run.ts).
export function detectNoGreenUp(
  currentSeries: OpticalObs[],
  referenceDate: string,
  asOfDate: string,
  opts: { thresholdNdvi?: number; graceDays?: number } = {},
): NoGreenUpResult {
  const { thresholdNdvi = 0.35, graceDays = 30 } = opts;
  const daysPastSowEnd = daysBetween(referenceDate, asOfDate);
  if (daysPastSowEnd < graceDays) return { flagged: false, daysPastSowEnd, peakNdviSoFar: null };
  const peakNdviSoFar = currentSeries.length ? Math.max(...currentSeries.map((o) => o.ndvi)) : null;
  return { flagged: peakNdviSoFar === null || peakNdviSoFar < thresholdNdvi, daysPastSowEnd, peakNdviSoFar };
}

export function sowEndDateFor(seasonYear: number, sowEndDoy: number): string {
  return dateFromDoy(seasonYear, sowEndDoy).toISOString().slice(0, 10);
}

export interface ConversionResult { flagged: boolean; flatDays: number | null; meanNdvi: number | null; }

export function detectPossibleConversion(
  seriesInWindow: OpticalObs[],
  opts: { bareThreshold?: number; minFlatDays?: number; minSamples?: number } = {},
): ConversionResult {
  const { bareThreshold = 0.22, minFlatDays = 45, minSamples = 4 } = opts;
  if (seriesInWindow.length < minSamples) return { flagged: false, flatDays: null, meanNdvi: null };
  const sorted = [...seriesInWindow].sort((a, b) => a.obs_date.localeCompare(b.obs_date));
  const flatDays = daysBetween(sorted[0].obs_date, sorted[sorted.length - 1].obs_date);
  const meanNdvi = sorted.reduce((s, o) => s + o.ndvi, 0) / sorted.length;
  // Mean-based rather than requiring every single reading below threshold — per-pixel
  // noise on an otherwise-bare field occasionally nudges one or two readings just over
  // a strict per-point cutoff, which shouldn't by itself rule out a real conversion.
  const mostlyBare = sorted.filter((o) => o.ndvi < bareThreshold).length / sorted.length >= 0.85;
  return { flagged: meanNdvi < bareThreshold && mostlyBare && flatDays >= minFlatDays, flatDays, meanNdvi };
}

// ---------------------------------------------------------------------------
// 4. Possible flood — sharp NDVI drop + S1 backscatter signature in Jul-Sep.
//    Must still fire from S1 alone when optical data is stale (cloud cover).
// ---------------------------------------------------------------------------
export interface FloodResult {
  flagged: boolean;
  usedS1Fallback: boolean;
  floodDate: string | null;
  vvAtFlood: number | null;
  ndviDrop: number | null;
}

export function detectPossibleFlood(
  s2SeasonSeries: OpticalObs[],
  s1JasSeries: RadarObs[],
  opts: { vvThreshold?: number; ndviDropThreshold?: number; staleDaysForFallback?: number } = {},
): FloodResult {
  const { vvThreshold = -15, ndviDropThreshold = 0.15, staleDaysForFallback = 20 } = opts;
  const none: FloodResult = { flagged: false, usedS1Fallback: false, floodDate: null, vvAtFlood: null, ndviDrop: null };
  if (!s1JasSeries.length) return none;

  const lowest = s1JasSeries.reduce((min, o) => (o.vv < min.vv ? o : min), s1JasSeries[0]);
  if (lowest.vv >= vvThreshold) return none;

  const floodDate = lowest.obs_date;
  // Distinct, non-overlapping windows: "before" is whatever valid optical readings
  // precede the flood (regardless of gap size — cloud cover means the last clear look
  // at the healthy crop might be weeks back), "after" is readings at/following it.
  // Using a single fixed-radius window for both was liable to degenerate to the same
  // lone data point serving as its own baseline.
  const before = s2SeasonSeries.filter((o) => daysBetween(o.obs_date, floodDate) > 0).sort((a, b) => daysBetween(a.obs_date, floodDate) - daysBetween(b.obs_date, floodDate));
  const after = s2SeasonSeries.filter((o) => daysBetween(o.obs_date, floodDate) <= 0 && daysBetween(o.obs_date, floodDate) >= -20);
  const staleness = before.length ? daysBetween(before[0].obs_date, floodDate) : Infinity;

  if (!after.length || staleness > staleDaysForFallback) {
    // Optical is silent (cloud-masked) around the flood window — SAR evidence alone is enough.
    return { flagged: true, usedS1Fallback: true, floodDate, vvAtFlood: lowest.vv, ndviDrop: null };
  }

  const priorMean = before.slice(0, 3).reduce((s, o) => s + o.ndvi, 0) / Math.min(3, before.length);
  const afterMin = Math.min(...after.map((o) => o.ndvi));
  const drop = priorMean - afterMin;
  if (drop >= ndviDropThreshold) {
    return { flagged: true, usedS1Fallback: false, floodDate, vvAtFlood: lowest.vv, ndviDrop: drop };
  }
  return none;
}

// ---------------------------------------------------------------------------
// Severity
// ---------------------------------------------------------------------------
export function severityForUnderperformance(deficitPct: number | null, runLength: number): Severity {
  const d = deficitPct ?? 0;
  if (d >= 0.4 || runLength >= 5) return "critical";
  if (d >= 0.25 || runLength >= 3) return "alert";
  return "watch";
}

export function severityForNoGreenUp(daysPastSowEnd: number | null): Severity {
  const d = daysPastSowEnd ?? 0;
  if (d >= 45) return "critical";
  if (d >= 35) return "alert";
  return "watch";
}

export function severityForFlood(): Severity {
  return "critical";
}

export function severityForConversion(flatDays: number | null): Severity {
  return (flatDays ?? 0) >= 90 ? "critical" : "alert";
}

export function severityForKebeleWatch(affectedFraction: number): Severity {
  return affectedFraction >= 0.75 ? "critical" : "alert";
}
