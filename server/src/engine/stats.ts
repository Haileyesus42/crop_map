export function dayOfYear(dateStr: string): number {
  const d = new Date(dateStr + "T00:00:00Z");
  const start = Date.UTC(d.getUTCFullYear(), 0, 1);
  return Math.floor((d.getTime() - start) / 86_400_000) + 1;
}

// Circular day-of-year distance (so Dec 28 and Jan 3 count as 6 days apart, not 360).
export function doyDistance(a: number, b: number, yearLength = 365): number {
  const diff = Math.abs(a - b);
  return Math.min(diff, yearLength - diff);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b + "T00:00:00Z").getTime() - new Date(a + "T00:00:00Z").getTime()) / 86_400_000);
}

export function median(values: number[]): number {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

// Linear-interpolation percentile (0-100), matching the common "inclusive" definition.
export function percentile(values: number[], p: number): number {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b);
  if (sorted.length === 1) return sorted[0];
  const rank = (p / 100) * (sorted.length - 1);
  const lo = Math.floor(rank);
  const hi = Math.ceil(rank);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (rank - lo);
}

export function iqr(values: number[]): number {
  return percentile(values, 75) - percentile(values, 25);
}

export interface MedianIqr { median: number; iqr: number; q1: number; q3: number; n: number; }

export function medianIqr(values: number[]): MedianIqr {
  return {
    median: median(values),
    iqr: iqr(values),
    q1: percentile(values, 25),
    q3: percentile(values, 75),
    n: values.length,
  };
}

// Finds the longest run of consecutive `true` flags and reports its bounding indices.
// "Consecutive" here means consecutive within the given (already-filtered-to-valid) array,
// not consecutive calendar dates — cloud gaps must not reset persistence.
export interface Run { startIndex: number; endIndex: number; length: number; }

export function longestRun(flags: boolean[]): Run | null {
  let best: Run | null = null;
  let runStart = -1;
  for (let i = 0; i <= flags.length; i++) {
    const on = i < flags.length && flags[i];
    if (on && runStart === -1) runStart = i;
    if (!on && runStart !== -1) {
      const length = i - runStart;
      if (!best || length > best.length) best = { startIndex: runStart, endIndex: i - 1, length };
      runStart = -1;
    }
  }
  return best;
}
