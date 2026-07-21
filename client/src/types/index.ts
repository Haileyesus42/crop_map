export type EventType =
  | "field_registered" | "boundary_corrected" | "planting_recorded" | "harvest_recorded"
  | "crop_change" | "irrigation_installed" | "land_conversion" | "flood_affected"
  | "anomaly_detected" | "field_visit" | "no_change";

export type FieldStatus = "active" | "fallow" | "abandoned" | "converted";
export type Irrigation = "rainfed" | "irrigated" | "partially_irrigated";
export type Condition = "good" | "watch" | "stress" | "no_data";

export interface GeoPolygon { type: "Polygon"; coordinates: number[][][]; }

export interface Field {
  id: string;
  parcel_number: string | null;
  plus_code: string;
  kebele: string;
  woreda: string;
  centroid_lat: number;
  centroid_lng: number;
  boundary_geojson: GeoPolygon;
  area_ha: number;
  farmer_name: string;
  cooperative_id: string | null;
  irrigation: Irrigation;
  soil_class: string;
  status: FieldStatus;
  current_season_id: string | null;
  confidence: number;
  created_at: string;
  updated_at: string;
  current_season_year?: number;
  current_season?: string;
  current_crop?: string;
  current_variety?: string | null;
  current_planting_date?: string | null;
  current_expected_harvest_date?: string | null;
  current_actual_harvest_date?: string | null;
  current_season_status?: string;
  condition?: Condition;
  // Present on /api/map/fields responses (from the condition helper); the field-detail
  // endpoint returns a richer object under this same key instead — see FieldDetail below.
  latest_ndvi?: number | null;
  latest_obs_date?: string | null;
}

export interface FieldSeason {
  id: string;
  field_id: string;
  season_year: number;
  season: string;
  crop: string;
  variety: string | null;
  planting_date: string | null;
  expected_harvest_date: string | null;
  actual_harvest_date: string | null;
  status: string;
}

export interface FieldDetail extends Omit<Field, "latest_ndvi"> {
  seasons: FieldSeason[];
  latest_ndvi: { obs_date: string; ndvi: number; ndmi: number; evi: number; savi: number; cloud_frac: number; valid: number } | null;
  latest_s1: { obs_date: string; vv_backscatter: number } | null;
  event_count: number;
  recent_events: ObservationEvent[];
  conflicts: Conflict[];
}

export interface ObservationEvent {
  id: string;
  field_id: string;
  event_type: EventType;
  event_date: string;
  recorded_at: string;
  source_id: string;
  source_name?: string;
  source_type?: string;
  confidence: number;
  description: string;
  geometry_geojson: GeoPolygon | null;
  review_status: "verified" | "pending" | "rejected" | "auto_confirmed";
  reviewer_id: string | null;
  reviewer_name?: string;
  reviewed_at: string | null;
  evidence_json: { type: string; label: string }[];
  metadata_json: Record<string, any>;
  created_at: string;
  kebele?: string;
  farmer_name?: string;
}

export interface CropCalendar {
  id: string;
  crop: string;
  season: string;
  sow_start_doy: number;
  sow_end_doy: number;
  harvest_start_doy: number;
  harvest_end_doy: number;
  peak_ndvi_doy_start: number;
  peak_ndvi_doy_end: number;
}

export interface SeriesPoint {
  obs_date: string;
  ndvi: number | null;
  ndmi: number | null;
  evi: number | null;
  savi: number | null;
  cloud_frac: number;
  valid: number;
}

export interface S1Point { obs_date: string; vv_backscatter: number; }

export interface FieldSeriesResponse {
  field_id: string;
  index: "ndvi" | "ndmi";
  points: SeriesPoint[];
  s1_points: S1Point[];
  seasons: FieldSeason[];
  calendar: CropCalendar[];
}

export interface Conflict {
  id: string;
  field_id: string;
  conflict_type: string;
  priority: "low" | "medium" | "high" | "critical";
  status: "open" | "investigating" | "resolved" | "dismissed";
  event_id_a: string | null;
  event_id_b: string | null;
  description: string;
  detected_at: string;
  resolved_at: string | null;
  resolved_by: string | null;
  resolution_notes: string | null;
  kebele?: string;
  farmer_name?: string;
  centroid_lat?: number;
  centroid_lng?: number;
  resolved_by_name?: string;
}

export interface ReviewQueueItem {
  id: string;
  source_id: string | null;
  source_record_json: Record<string, any>;
  candidate_field_id: string | null;
  match_score: number;
  score_breakdown_json: { kebele_match: boolean; name_similarity: number; area_similarity: number; distance_m: number };
  status: string;
  assigned_to: string | null;
  assigned_to_name?: string;
  priority: "low" | "medium" | "high";
  created_at: string;
  resolved_at: string | null;
  resolution_notes: string | null;
  source_name?: string;
  source_type?: string;
  candidate_field?: Field | null;
}

export interface UserRow {
  id: string;
  name: string;
  email: string;
  role_id: string;
  role_label?: string;
  organization_id: string;
  organization_name?: string;
  title: string;
  avatar_color: string;
  active: number;
  created_at: string;
}

export interface Paginated<T> { items: T[]; total: number; page: number; limit: number; }

export type AlertType = "underperformance" | "no_green_up" | "possible_flood" | "possible_conversion" | "kebele_drought_watch";
export type AlertSeverity = "watch" | "alert" | "critical";
export type AlertStatus = "open" | "assigned" | "visited" | "resolved" | "false_positive";

export interface Alert {
  id: string;
  field_id: string | null;
  kebele: string;
  crop: string | null;
  type: AlertType;
  severity: AlertSeverity;
  detected_at: string;
  last_seen_at: string;
  status: AlertStatus;
  assigned_to: string | null;
  assigned_to_name?: string;
  context_json: Record<string, any> & { explanation: string };
  resolution_code: string | null;
  resolution_notes: string | null;
  created_at: string;
  updated_at: string;
  field_kebele?: string;
  farmer_name?: string;
  centroid_lat?: number | null;
  centroid_lng?: number | null;
  area_ha?: number;
}

export interface AlertDetail extends Alert {
  field: Field | null;
  current_season: FieldSeason | null;
  calendar: CropCalendar[];
  series: SeriesPoint[];
  s1_series: S1Point[];
}
