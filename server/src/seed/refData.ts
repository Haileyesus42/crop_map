export const ROLES = [
  { id: "role-extension-agent", name: "extension_agent", label: "Extension Agent (DA)",
    permissions: ["review.read", "review.write", "field_visit.write", "events.read", "fields.read", "alerts.read", "alerts.write"] },
  { id: "role-woreda-agronomist", name: "woreda_agronomist", label: "Woreda Agronomist",
    permissions: ["conflicts.read", "conflicts.write", "fields.read", "review.read", "analytics.read", "alerts.read"] },
  { id: "role-bureau-analyst", name: "bureau_analyst", label: "Bureau Analyst",
    permissions: ["analytics.read", "reports.read", "fields.read"] },
  { id: "role-administrator", name: "administrator", label: "Administrator",
    permissions: ["*"] },
] as const;

export const ORGANIZATIONS = [
  { id: "org-sebatamit-coop", name: "Sebatamit Farmers' Cooperative", type: "cooperative", location: "Sebatamit" },
  { id: "org-tana-coop", name: "Tana Basin Cooperative Union", type: "cooperative", location: "Zenzelma" },
  { id: "org-andasa-coop", name: "Andasa Farmers' Cooperative", type: "cooperative", location: "Andasa" },
  { id: "org-woreda-office", name: "Bahir Dar Zuria Woreda Agriculture Office", type: "woreda_office", location: "Bahir Dar Zuria" },
  { id: "org-bureau", name: "Amhara Bureau of Agriculture", type: "bureau", location: "Bahir Dar" },
] as const;

export const SOURCES = [
  { id: "src-sentinel2", type: "satellite_sentinel2", name: "Sentinel-2 L2A", provider: "ESA Copernicus", resolution_m: 10, reliability_score: 0.82 },
  { id: "src-sentinel1", type: "satellite_sentinel1", name: "Sentinel-1 GRD", provider: "ESA Copernicus", resolution_m: 10, reliability_score: 0.88 },
  { id: "src-drone", type: "drone_survey", name: "Woreda Drone Survey Unit", provider: "Amhara Bureau of Agriculture", resolution_m: 0.05, reliability_score: 0.95 },
  { id: "src-da-visit", type: "da_field_visit", name: "DA Field Visit", provider: "Bahir Dar Zuria Woreda Agriculture Office", resolution_m: null, reliability_score: 0.93 },
  { id: "src-farmer-report", type: "farmer_report", name: "Farmer Self-Report", provider: "Public Submission", resolution_m: null, reliability_score: 0.55 },
  { id: "src-coop-record", type: "cooperative_record", name: "Cooperative Record", provider: "Farmers' Cooperative", resolution_m: null, reliability_score: 0.78 },
  { id: "src-gov-import", type: "government_import", name: "Bureau Records Import", provider: "Amhara Bureau of Agriculture", resolution_m: null, reliability_score: 0.85 },
  { id: "src-anomaly-engine", type: "analytics_engine", name: "Anomaly Detection Engine", provider: "Internal", resolution_m: null, reliability_score: 0.75 },
] as const;

export const EVENT_TYPE_META: Record<string, { label: string; category: "administrative" | "agronomic" | "monitoring" | "hazard" }> = {
  field_registered: { label: "Field Registered", category: "administrative" },
  boundary_corrected: { label: "Boundary Corrected", category: "administrative" },
  planting_recorded: { label: "Planting Recorded", category: "agronomic" },
  harvest_recorded: { label: "Harvest Recorded", category: "agronomic" },
  crop_change: { label: "Crop Change", category: "agronomic" },
  irrigation_installed: { label: "Irrigation Installed", category: "agronomic" },
  land_conversion: { label: "Land Conversion", category: "administrative" },
  flood_affected: { label: "Flood Affected", category: "hazard" },
  anomaly_detected: { label: "Anomaly Detected", category: "hazard" },
  field_visit: { label: "Field Visit", category: "monitoring" },
  no_change: { label: "No Change Observed", category: "monitoring" },
};
