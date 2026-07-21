-- Crop Monitoring Platform — SQLite schema
-- Event-sourced, append-only, bitemporal design (forked from land_map's Property
-- History Platform, adapted to agricultural field monitoring).
-- observation_event is the immutable source of truth; fields/field_seasons tables
-- hold derived "current state" snapshots. field_index_series is a first-class
-- per-field satellite time-series table — the core analytical asset of the product.

PRAGMA foreign_keys = ON;

CREATE TABLE organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL, -- cooperative | bureau | woreda_office | ngo
  location TEXT
);

CREATE TABLE roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE, -- extension_agent | woreda_agronomist | bureau_analyst | administrator
  label TEXT NOT NULL,
  permissions_json TEXT NOT NULL
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  role_id TEXT NOT NULL REFERENCES roles(id),
  organization_id TEXT REFERENCES organizations(id),
  title TEXT,
  avatar_color TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE sources (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL, -- satellite_sentinel2 | satellite_sentinel1 | drone_survey | da_field_visit | farmer_report | cooperative_record | government_import | analytics_engine
  name TEXT NOT NULL,
  provider TEXT,
  resolution_m REAL,
  reliability_score REAL NOT NULL DEFAULT 0.8
);

CREATE TABLE fields (
  id TEXT PRIMARY KEY,
  parcel_number TEXT,
  plus_code TEXT,
  kebele TEXT NOT NULL,
  woreda TEXT NOT NULL DEFAULT 'Bahir Dar Zuria',
  centroid_lat REAL NOT NULL,
  centroid_lng REAL NOT NULL,
  boundary_geojson TEXT NOT NULL,
  area_ha REAL NOT NULL,
  farmer_name TEXT NOT NULL,
  cooperative_id TEXT REFERENCES organizations(id),
  irrigation TEXT NOT NULL DEFAULT 'rainfed', -- rainfed | irrigated | partially_irrigated
  soil_class TEXT NOT NULL, -- vertisol | nitisol | luvisol | cambisol
  status TEXT NOT NULL DEFAULT 'active', -- active | fallow | abandoned | converted
  current_season_id TEXT,
  confidence REAL NOT NULL DEFAULT 0.8,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE field_seasons (
  id TEXT PRIMARY KEY,
  field_id TEXT NOT NULL REFERENCES fields(id),
  season_year INTEGER NOT NULL, -- 2023 | 2024 | 2025
  season TEXT NOT NULL DEFAULT 'meher', -- meher | belg
  crop TEXT NOT NULL, -- teff | maize | wheat | barley | finger_millet | chickpea | khat | vegetables | fallow
  variety TEXT,
  planting_date TEXT,
  expected_harvest_date TEXT,
  actual_harvest_date TEXT,
  status TEXT NOT NULL DEFAULT 'planted' -- planted | growing | harvested | failed | fallow
);

CREATE TABLE crop_calendar (
  id TEXT PRIMARY KEY, -- `${crop}_${season}`
  crop TEXT NOT NULL,
  season TEXT NOT NULL,
  sow_start_doy INTEGER NOT NULL,
  sow_end_doy INTEGER NOT NULL,
  harvest_start_doy INTEGER NOT NULL,
  harvest_end_doy INTEGER NOT NULL,
  peak_ndvi_doy_start INTEGER NOT NULL,
  peak_ndvi_doy_end INTEGER NOT NULL
);

CREATE TABLE field_index_series (
  id TEXT PRIMARY KEY,
  field_id TEXT NOT NULL REFERENCES fields(id),
  obs_date TEXT NOT NULL,
  source TEXT NOT NULL, -- S2 | S1
  ndvi REAL,
  ndmi REAL,
  evi REAL,
  savi REAL,
  vv_backscatter REAL,
  vh_backscatter REAL,
  vh_vv_ratio REAL,
  cloud_frac REAL NOT NULL DEFAULT 0,
  valid INTEGER NOT NULL DEFAULT 1,
  -- 'synthetic' for seed-generated rows; 'gee_s2_l2a' | 'gee_s1_grd' (or an alternate
  -- backend's tag) once scripts/ingest has loaded real Sentinel observations.
  source_detail TEXT NOT NULL DEFAULT 'synthetic'
);

CREATE TABLE observation_event (
  id TEXT PRIMARY KEY,
  field_id TEXT NOT NULL REFERENCES fields(id),
  event_type TEXT NOT NULL, -- field_registered | boundary_corrected | planting_recorded | harvest_recorded | crop_change | irrigation_installed | land_conversion | flood_affected | anomaly_detected | field_visit | no_change
  event_date TEXT NOT NULL,      -- valid time: when the change is believed to have happened
  recorded_at TEXT NOT NULL,     -- transaction time: when the platform recorded it
  source_id TEXT NOT NULL REFERENCES sources(id),
  confidence REAL NOT NULL,
  description TEXT NOT NULL,
  geometry_geojson TEXT,
  review_status TEXT NOT NULL DEFAULT 'auto_confirmed', -- verified | pending | rejected | auto_confirmed
  reviewer_id TEXT REFERENCES users(id),
  reviewed_at TEXT,
  evidence_json TEXT NOT NULL DEFAULT '[]',
  metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE review_queue (
  id TEXT PRIMARY KEY,
  source_id TEXT REFERENCES sources(id),
  source_record_json TEXT NOT NULL,
  candidate_field_id TEXT REFERENCES fields(id),
  match_score REAL NOT NULL,
  score_breakdown_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected | escalated
  assigned_to TEXT REFERENCES users(id),
  priority TEXT NOT NULL DEFAULT 'medium', -- low | medium | high
  created_at TEXT NOT NULL,
  resolved_at TEXT,
  resolution_notes TEXT
);

CREATE TABLE conflicts (
  id TEXT PRIMARY KEY,
  field_id TEXT NOT NULL REFERENCES fields(id),
  conflict_type TEXT NOT NULL, -- crop_mismatch | boundary_mismatch | duplicate_field | season_inconsistency
  priority TEXT NOT NULL, -- low | medium | high | critical
  status TEXT NOT NULL DEFAULT 'open', -- open | investigating | resolved | dismissed
  event_id_a TEXT REFERENCES observation_event(id),
  event_id_b TEXT REFERENCES observation_event(id),
  description TEXT NOT NULL,
  detected_at TEXT NOT NULL,
  resolved_at TEXT,
  resolved_by TEXT REFERENCES users(id),
  resolution_notes TEXT
);

CREATE TABLE alerts (
  id TEXT PRIMARY KEY,
  field_id TEXT REFERENCES fields(id), -- NULL for kebele_drought_watch (a kebele/crop-cohort-level alert)
  kebele TEXT NOT NULL,
  crop TEXT, -- crop cohort context; NULL not expected in practice but kept nullable for safety
  type TEXT NOT NULL, -- underperformance | no_green_up | possible_flood | possible_conversion | kebele_drought_watch
  severity TEXT NOT NULL, -- watch | alert | critical
  detected_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', -- open | assigned | visited | resolved | false_positive
  assigned_to TEXT REFERENCES users(id),
  context_json TEXT NOT NULL DEFAULT '{}',
  resolution_code TEXT, -- waterlogging | pest | disease | nutrient | drought | late_planting | flood | converted | other | no_issue_found
  resolution_notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  -- No REFERENCES users(id): unauthenticated mutations record the sentinel "anonymous"
  -- here (see db/audit.ts), which would violate a foreign key against a real user row.
  user_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  details_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE INDEX idx_fields_kebele ON fields(kebele);
CREATE INDEX idx_fields_status ON fields(status);
CREATE INDEX idx_fields_parcel ON fields(parcel_number);
CREATE INDEX idx_fields_plus_code ON fields(plus_code);
CREATE INDEX idx_fields_centroid ON fields(centroid_lat, centroid_lng);
CREATE INDEX idx_seasons_field ON field_seasons(field_id);
CREATE INDEX idx_seasons_year_season ON field_seasons(season_year, season);
CREATE INDEX idx_series_field_date ON field_index_series(field_id, obs_date);
-- One row per field per observation date per source — what the real ingestion
-- pipeline's upsert (scripts/ingest/load_db.py) keys its ON CONFLICT on.
CREATE UNIQUE INDEX idx_series_unique ON field_index_series(field_id, obs_date, source);
CREATE INDEX idx_events_field ON observation_event(field_id);
CREATE INDEX idx_events_date ON observation_event(event_date);
CREATE INDEX idx_events_type ON observation_event(event_type);
CREATE INDEX idx_events_review_status ON observation_event(review_status);
CREATE INDEX idx_conflicts_status ON conflicts(status);
CREATE INDEX idx_conflicts_field ON conflicts(field_id);
CREATE INDEX idx_review_queue_status ON review_queue(status);
CREATE INDEX idx_audit_log_entity ON audit_log(entity_type, entity_id);
CREATE INDEX idx_alerts_field ON alerts(field_id);
CREATE INDEX idx_alerts_status ON alerts(status);
CREATE INDEX idx_alerts_kebele ON alerts(kebele);
CREATE INDEX idx_alerts_type ON alerts(type);
