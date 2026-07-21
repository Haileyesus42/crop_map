import { describe, it, expect } from "vitest";
import {
  detectSelfBaselineAnomaly, detectCohortAnomaly, detectCohortWideDecline, detectNoGreenUp,
  detectPossibleConversion, detectPossibleFlood, severityForUnderperformance, severityForKebeleWatch,
  type OpticalObs, type RadarObs,
} from "../anomaly.js";

function dateStr(year: number, doy: number): string {
  return new Date(Date.UTC(year, 0, 1) + (doy - 1) * 86_400_000).toISOString().slice(0, 10);
}

// A smooth double-logistic-ish curve, sampled every 5 days, optionally with a
// mid-season dip (bell-shaped subtraction) — mirrors the seed generator's own model
// closely enough to exercise the detector realistically without depending on it.
function makeSeasonSeries(year: number, opts: {
  startDoy: number; endDoy: number; bare: number; peak: number; peakDoy: number;
  dip?: { startDoy: number; durationDays: number; depth: number };
}): OpticalObs[] {
  const points: OpticalObs[] = [];
  for (let doy = opts.startDoy; doy <= opts.endDoy; doy += 5) {
    const t = doy - opts.startDoy;
    const peakT = opts.peakDoy - opts.startDoy;
    const width = 35;
    const shape = Math.exp(-Math.pow((t - peakT) / width, 2));
    let ndvi = opts.bare + (opts.peak - opts.bare) * shape;
    if (opts.dip) {
      const dt = doy - opts.dip.startDoy;
      if (dt >= 0 && dt <= opts.dip.durationDays) {
        const bell = Math.sin((dt / opts.dip.durationDays) * Math.PI);
        ndvi -= opts.dip.depth * bell;
      }
    }
    points.push({ obs_date: dateStr(year, doy), ndvi: Math.max(0.05, Number(ndvi.toFixed(4))) });
  }
  return points;
}

describe("detectSelfBaselineAnomaly", () => {
  it("fires on a designed mid-season collapse", () => {
    const prior2023 = makeSeasonSeries(2023, { startDoy: 170, endDoy: 320, bare: 0.15, peak: 0.65, peakDoy: 250 });
    const prior2024 = makeSeasonSeries(2024, { startDoy: 170, endDoy: 320, bare: 0.15, peak: 0.62, peakDoy: 250 });
    const current2025 = makeSeasonSeries(2025, {
      startDoy: 170, endDoy: 320, bare: 0.15, peak: 0.65, peakDoy: 250,
      dip: { startDoy: 235, durationDays: 30, depth: 0.28 },
    });
    const result = detectSelfBaselineAnomaly(current2025, [prior2023, prior2024]);
    expect(result.flagged).toBe(true);
    expect(result.run?.length).toBeGreaterThanOrEqual(1);
    expect(result.deficitPct).toBeGreaterThan(0.15);
  });

  it("does not fire on a normal curve consistent with its own history", () => {
    const prior2023 = makeSeasonSeries(2023, { startDoy: 170, endDoy: 320, bare: 0.15, peak: 0.65, peakDoy: 250 });
    const prior2024 = makeSeasonSeries(2024, { startDoy: 170, endDoy: 320, bare: 0.16, peak: 0.63, peakDoy: 248 });
    const current2025 = makeSeasonSeries(2025, { startDoy: 170, endDoy: 320, bare: 0.15, peak: 0.66, peakDoy: 252 });
    const result = detectSelfBaselineAnomaly(current2025, [prior2023, prior2024]);
    expect(result.flagged).toBe(false);
  });

  it("does not evaluate (and does not flag) with no prior-year history", () => {
    const current2025 = makeSeasonSeries(2025, {
      startDoy: 170, endDoy: 320, bare: 0.15, peak: 0.65, peakDoy: 250,
      dip: { startDoy: 213, durationDays: 30, depth: 0.28 },
    });
    const result = detectSelfBaselineAnomaly(current2025, []);
    expect(result.flagged).toBe(false);
    expect(result.sampleSize).toBe(0);
  });
});

describe("detectCohortAnomaly", () => {
  it("flags a field that lags well behind its planting-cohort peers", () => {
    const target = makeSeasonSeries(2025, { startDoy: 170, endDoy: 320, bare: 0.15, peak: 0.30, peakDoy: 250 });
    const peers = Array.from({ length: 6 }, (_, i) => ({
      fieldId: `peer-${i}`,
      series: makeSeasonSeries(2025, { startDoy: 170, endDoy: 320, bare: 0.15, peak: 0.6 + i * 0.01, peakDoy: 250 }),
    }));
    const result = detectCohortAnomaly(target, peers);
    expect(result.flagged).toBe(true);
  });

  it("does not flag a field performing in line with its cohort", () => {
    const target = makeSeasonSeries(2025, { startDoy: 170, endDoy: 320, bare: 0.15, peak: 0.6, peakDoy: 250 });
    const peers = Array.from({ length: 6 }, (_, i) => ({
      fieldId: `peer-${i}`,
      series: makeSeasonSeries(2025, { startDoy: 170, endDoy: 320, bare: 0.15, peak: 0.58 + i * 0.01, peakDoy: 250 }),
    }));
    const result = detectCohortAnomaly(target, peers);
    expect(result.flagged).toBe(false);
  });
});

describe("detectCohortWideDecline", () => {
  it("declares a region-wide decline (kebele watch) instead of many field alerts when most of the cohort is down", () => {
    const members = Array.from({ length: 8 }, (_, i) => ({
      fieldId: `f-${i}`,
      selfBaseline: { flagged: i < 6, run: null, latestNdvi: 0.2, latestObsDate: null, baselineMedian: null, baselineIqr: null, deficitPct: 0.3, sampleSize: 10 },
    }));
    const result = detectCohortWideDecline(members);
    expect(result.cohortWide).toBe(true);
    expect(result.affectedFraction).toBeCloseTo(0.75, 2);
    expect(result.flaggedFieldIds).toHaveLength(6);
  });

  it("does not declare a region-wide decline when only a minority of the cohort is down", () => {
    const members = Array.from({ length: 8 }, (_, i) => ({
      fieldId: `f-${i}`,
      selfBaseline: { flagged: i < 2, run: null, latestNdvi: 0.2, latestObsDate: null, baselineMedian: null, baselineIqr: null, deficitPct: 0.3, sampleSize: 10 },
    }));
    const result = detectCohortWideDecline(members);
    expect(result.cohortWide).toBe(false);
  });

  it("does not declare a region-wide decline for a cohort too small to be meaningful", () => {
    const members = Array.from({ length: 2 }, (_, i) => ({
      fieldId: `f-${i}`,
      selfBaseline: { flagged: true, run: null, latestNdvi: 0.2, latestObsDate: null, baselineMedian: null, baselineIqr: null, deficitPct: 0.3, sampleSize: 10 },
    }));
    const result = detectCohortWideDecline(members);
    expect(result.cohortWide).toBe(false);
  });
});

describe("detectNoGreenUp", () => {
  it("flags a crop that never establishes past the grace period", () => {
    const stunted: OpticalObs[] = Array.from({ length: 10 }, (_, i) => ({ obs_date: dateStr(2025, 180 + i * 5), ndvi: 0.2 + i * 0.005 }));
    const result = detectNoGreenUp(stunted, dateStr(2025, 180), dateStr(2025, 280), { graceDays: 85 });
    expect(result.flagged).toBe(true);
  });

  it("does not flag before the grace period has elapsed", () => {
    const stunted: OpticalObs[] = [{ obs_date: dateStr(2025, 190), ndvi: 0.2 }];
    const result = detectNoGreenUp(stunted, dateStr(2025, 180), dateStr(2025, 200), { graceDays: 85 });
    expect(result.flagged).toBe(false);
  });

  it("does not flag a healthy, established crop", () => {
    const healthy = makeSeasonSeries(2025, { startDoy: 170, endDoy: 320, bare: 0.15, peak: 0.65, peakDoy: 250 });
    const result = detectNoGreenUp(healthy, dateStr(2025, 170), dateStr(2025, 320), { graceDays: 85 });
    expect(result.flagged).toBe(false);
  });
});

describe("detectPossibleConversion", () => {
  it("flags a field that stays flat at bare-soil levels for an extended period", () => {
    const flat: OpticalObs[] = Array.from({ length: 15 }, (_, i) => ({ obs_date: dateStr(2025, 10 + i * 5), ndvi: 0.15 + (i % 3) * 0.01 }));
    const result = detectPossibleConversion(flat);
    expect(result.flagged).toBe(true);
  });

  it("does not flag a field with a normal growing season", () => {
    const healthy = makeSeasonSeries(2025, { startDoy: 170, endDoy: 320, bare: 0.15, peak: 0.65, peakDoy: 250 });
    const result = detectPossibleConversion(healthy);
    expect(result.flagged).toBe(false);
  });

  it("tolerates occasional noise slightly above the bare threshold", () => {
    const mostlyFlat: OpticalObs[] = Array.from({ length: 15 }, (_, i) => ({
      obs_date: dateStr(2025, 10 + i * 5), ndvi: i === 5 ? 0.24 : 0.16,
    }));
    const result = detectPossibleConversion(mostlyFlat);
    expect(result.flagged).toBe(true);
  });
});

describe("detectPossibleFlood", () => {
  it("fires from Sentinel-1 alone when optical data is stale through a cloud gap", () => {
    const s1: RadarObs[] = [
      { obs_date: "2025-07-12", vv: -9.5 },
      { obs_date: "2025-07-24", vv: -9.1 },
      { obs_date: "2025-08-05", vv: -8.8 },
      { obs_date: "2025-08-29", vv: -19.2 }, // flood signature
      { obs_date: "2025-09-10", vv: -9.0 },
    ];
    // No optical readings anywhere near the flood date — a real cloud-gap scenario.
    const s2: OpticalObs[] = [
      { obs_date: "2025-06-15", ndvi: 0.4 },
      { obs_date: "2025-10-10", ndvi: 0.2 },
    ];
    const result = detectPossibleFlood(s2, s1);
    expect(result.flagged).toBe(true);
    expect(result.usedS1Fallback).toBe(true);
  });

  it("fires with optical corroboration when a clear NDVI drop coincides with the SAR signature", () => {
    const s1: RadarObs[] = [
      { obs_date: "2025-08-20", vv: -9.0 },
      { obs_date: "2025-09-01", vv: -18.5 },
    ];
    const s2: OpticalObs[] = [
      { obs_date: "2025-08-18", ndvi: 0.55 },
      { obs_date: "2025-08-23", ndvi: 0.52 },
      { obs_date: "2025-09-02", ndvi: 0.18 },
      { obs_date: "2025-09-07", ndvi: 0.15 },
    ];
    const result = detectPossibleFlood(s2, s1);
    expect(result.flagged).toBe(true);
    expect(result.usedS1Fallback).toBe(false);
    expect(result.ndviDrop).toBeGreaterThan(0.15);
  });

  it("does not fire when SAR shows no drop", () => {
    const s1: RadarObs[] = [
      { obs_date: "2025-07-12", vv: -9.5 },
      { obs_date: "2025-08-05", vv: -8.8 },
      { obs_date: "2025-09-10", vv: -9.0 },
    ];
    const s2: OpticalObs[] = [{ obs_date: "2025-08-01", ndvi: 0.5 }, { obs_date: "2025-09-01", ndvi: 0.45 }];
    const result = detectPossibleFlood(s2, s1);
    expect(result.flagged).toBe(false);
  });

  it("does not fire when optical data confirms the crop is fine despite a borderline SAR reading", () => {
    const s1: RadarObs[] = [{ obs_date: "2025-08-20", vv: -9.0 }, { obs_date: "2025-09-01", vv: -15.4 }];
    const s2: OpticalObs[] = [
      { obs_date: "2025-08-18", ndvi: 0.55 },
      { obs_date: "2025-08-28", ndvi: 0.56 },
      { obs_date: "2025-09-02", ndvi: 0.54 },
    ];
    const result = detectPossibleFlood(s2, s1);
    expect(result.flagged).toBe(false);
  });
});

describe("severity functions", () => {
  it("escalates underperformance severity with deficit magnitude and persistence", () => {
    expect(severityForUnderperformance(0.1, 2)).toBe("watch");
    expect(severityForUnderperformance(0.3, 2)).toBe("alert");
    expect(severityForUnderperformance(0.5, 2)).toBe("critical");
    expect(severityForUnderperformance(0.1, 6)).toBe("critical");
  });

  it("escalates kebele watch severity with the affected fraction", () => {
    expect(severityForKebeleWatch(0.5)).toBe("alert");
    expect(severityForKebeleWatch(0.9)).toBe("critical");
  });
});
