export function formatDate(value: string | null | undefined, opts: Intl.DateTimeFormatOptions = {}): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", ...opts });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-US", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function timeAgo(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value).getTime();
  const diff = Date.now() - d;
  const sec = Math.floor(diff / 1000);
  if (sec < 60) return "just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day}d ago`;
  const mo = Math.floor(day / 30);
  if (mo < 12) return `${mo}mo ago`;
  return `${Math.floor(mo / 12)}y ago`;
}

export function formatNumber(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "—";
  return new Intl.NumberFormat("en-US").format(n);
}

export function formatHa(ha: number | null | undefined): string {
  if (ha === null || ha === undefined) return "—";
  return `${new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 }).format(ha)} ha`;
}

export function formatPercent(v: number | null | undefined, digits = 0): string {
  if (v === null || v === undefined) return "—";
  return `${(v * 100).toFixed(digits)}%`;
}

export function titleCase(s: string | null | undefined): string {
  if (!s) return "—";
  return s.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return parts.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");
}

export const EVENT_TYPE_LABEL: Record<string, string> = {
  field_registered: "Field Registered",
  boundary_corrected: "Boundary Corrected",
  planting_recorded: "Planting Recorded",
  harvest_recorded: "Harvest Recorded",
  crop_change: "Crop Change",
  irrigation_installed: "Irrigation Installed",
  land_conversion: "Land Conversion",
  flood_affected: "Flood Affected",
  anomaly_detected: "Anomaly Detected",
  field_visit: "Field Visit",
  no_change: "No Change Observed",
};

export const EVENT_TYPE_COLOR: Record<string, string> = {
  field_registered: "brand",
  boundary_corrected: "brand",
  planting_recorded: "green",
  harvest_recorded: "green",
  crop_change: "amber",
  irrigation_installed: "blue",
  land_conversion: "amber",
  flood_affected: "red",
  anomaly_detected: "red",
  field_visit: "teal",
  no_change: "gray",
};

export const PRIORITY_COLOR: Record<string, string> = {
  low: "gray", medium: "blue", high: "amber", critical: "red",
};

export const STATUS_COLOR: Record<string, string> = {
  active: "green", fallow: "amber", abandoned: "gray", converted: "red",
  open: "red", investigating: "amber", resolved: "green", dismissed: "gray",
  pending: "amber", approved: "green", rejected: "red", escalated: "red",
  verified: "green", auto_confirmed: "blue",
  planted: "blue", growing: "green", harvested: "brand", failed: "red",
  good: "green", watch: "amber", stress: "red", no_data: "gray",
  assigned: "blue", visited: "teal", false_positive: "gray",
};

export const ALERT_SEVERITY_COLOR: Record<string, string> = {
  watch: "amber", alert: "red", critical: "red",
};

export const ALERT_TYPE_LABEL: Record<string, string> = {
  underperformance: "Underperformance",
  no_green_up: "No Green-Up",
  possible_flood: "Possible Flood",
  possible_conversion: "Possible Conversion",
  kebele_drought_watch: "Kebele Drought Watch",
};

export const RESOLUTION_CODES = [
  "waterlogging", "pest", "disease", "nutrient", "drought", "late_planting", "flood", "converted", "other", "no_issue_found",
] as const;

export function confidenceColor(c: number): string {
  if (c >= 0.85) return "var(--success-500)";
  if (c >= 0.65) return "var(--warning-500)";
  return "var(--danger-500)";
}

export const CONDITION_COLOR: Record<string, string> = {
  good: "var(--condition-good)",
  watch: "var(--condition-watch)",
  stress: "var(--condition-stress)",
  no_data: "var(--condition-no-data)",
};
