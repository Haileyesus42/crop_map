import type { KebeleDef } from "./geo.js";

export interface FieldGen {
  id: string;
  parcel_number: string | null;
  plus_code: string;
  kebele: string;
  woreda: string;
  centroid_lat: number;
  centroid_lng: number;
  boundary_geojson: string;
  area_ha: number;
  farmer_name: string;
  cooperative_id: string | null;
  irrigation: string;
  soil_class: string;
  status: string;
  current_season_id: string | null;
  confidence: number;
  created_at: string;
  updated_at: string;
  _createdAtDate: Date;
  _kebele: KebeleDef;
}

export interface FieldSeasonGen {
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
  _plantingDate: Date | null;
  _actualHarvestDate: Date | null;
}

export interface UserGen {
  id: string; name: string; email: string; role_id: string; organization_id: string;
  title: string; avatar_color: string; active: number; created_at: string;
}

export interface EventGen {
  id: string;
  field_id: string;
  event_type: string;
  event_date: string;
  recorded_at: string;
  source_id: string;
  confidence: number;
  description: string;
  geometry_geojson: string | null;
  review_status: string;
  reviewer_id: string | null;
  reviewed_at: string | null;
  evidence_json: string;
  metadata_json: string;
  created_at: string;
  _date: Date;
}

export interface SeriesRow {
  id: string; field_id: string; obs_date: string; source: string;
  ndvi: number | null; ndmi: number | null; evi: number | null; savi: number | null;
  vv_backscatter: number | null; cloud_frac: number; valid: number;
}

export interface ReviewGen {
  id: string; source_id: string; source_record_json: string; candidate_field_id: string | null;
  match_score: number; score_breakdown_json: string; status: string; assigned_to: string | null;
  priority: string; created_at: string; resolved_at: string | null; resolution_notes: string | null;
}

export interface ConflictGen {
  id: string; field_id: string; conflict_type: string; priority: string; status: string;
  event_id_a: string | null; event_id_b: string | null; description: string;
  detected_at: string; resolved_at: string | null; resolved_by: string | null; resolution_notes: string | null;
}

export interface AuditGen {
  id: string; user_id: string | null; action: string; entity_type: string; entity_id: string;
  details_json: string; created_at: string;
}

export interface StorylineOverlays {
  floodOverlays: Map<string, number>;
  lateFailedCap: Map<string, number>;
  stressOverlays: Map<string, { startDoy: number; depth: number; durationDays: number }>;
  mismatchOverrides: Map<string, { year: number; overrideCrop: string }>;
}

export type SeasonForFn = (fieldId: string, year: number) => FieldSeasonGen | undefined;
