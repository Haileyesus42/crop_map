import type Database from "better-sqlite3";

export interface FieldCondition {
  condition: "good" | "watch" | "stress" | "no_data";
  latest_ndvi: number | null;
  latest_obs_date: string | null;
}

// Lightweight heuristic for map/dashboard coloring — NOT the calendar-aware,
// cohort-comparing anomaly engine (that lives in the Prompt-2 engine and writes
// to the `alerts` table). This only looks at each field's most recent handful
// of Sentinel-2 passes to decide "does this look okay right now", while still
// accounting for the obvious case a raw NDVI threshold would get wrong: a
// successfully harvested field reads as low/bare-soil NDVI by design, that's
// not "stress" — it's the season working as intended.
export function computeFieldConditions(db: Database.Database): Map<string, FieldCondition> {
  const seasons = db.prepare(`
    SELECT f.id AS field_id, fs.crop, fs.status, fs.actual_harvest_date
    FROM fields f LEFT JOIN field_seasons fs ON fs.id = f.current_season_id
  `).all() as { field_id: string; crop: string | null; status: string | null; actual_harvest_date: string | null }[];
  const seasonByField = new Map(seasons.map((s) => [s.field_id, s]));

  const rows = db.prepare(`
    WITH ranked AS (
      SELECT field_id, obs_date, ndvi, valid,
        ROW_NUMBER() OVER (PARTITION BY field_id ORDER BY obs_date DESC) AS rn
      FROM field_index_series
      WHERE source = 'S2'
    )
    SELECT field_id, obs_date, ndvi, valid FROM ranked WHERE rn <= 6
    ORDER BY field_id, obs_date DESC
  `).all() as { field_id: string; obs_date: string; ndvi: number | null; valid: number }[];

  const byField = new Map<string, typeof rows>();
  for (const r of rows) {
    const arr = byField.get(r.field_id) ?? [];
    arr.push(r);
    byField.set(r.field_id, arr);
  }

  const out = new Map<string, FieldCondition>();
  for (const [fieldId, obs] of byField) {
    const season = seasonByField.get(fieldId);
    const latestValid = obs.find((o) => o.valid === 1 && o.ndvi !== null);

    if (!season?.crop) {
      // No current season (abandoned/converted) — nothing to classify against.
      out.set(fieldId, { condition: "no_data", latest_ndvi: latestValid?.ndvi ?? null, latest_obs_date: obs[0]?.obs_date ?? null });
      continue;
    }
    if (season.crop === "fallow") {
      out.set(fieldId, { condition: "good", latest_ndvi: latestValid?.ndvi ?? null, latest_obs_date: latestValid?.obs_date ?? null });
      continue;
    }
    if (!latestValid) {
      out.set(fieldId, { condition: "no_data", latest_ndvi: null, latest_obs_date: obs[0]?.obs_date ?? null });
      continue;
    }
    if (season.status === "failed") {
      out.set(fieldId, { condition: "stress", latest_ndvi: latestValid.ndvi, latest_obs_date: latestValid.obs_date });
      continue;
    }
    if (season.status === "harvested" && season.actual_harvest_date && latestValid.obs_date >= season.actual_harvest_date) {
      // Bare soil after a completed harvest is the expected, successful outcome.
      out.set(fieldId, { condition: "good", latest_ndvi: latestValid.ndvi, latest_obs_date: latestValid.obs_date });
      continue;
    }
    const ndvi = latestValid.ndvi!;
    const condition = ndvi < 0.3 ? "stress" : ndvi < 0.45 ? "watch" : "good";
    out.set(fieldId, { condition, latest_ndvi: ndvi, latest_obs_date: latestValid.obs_date });
  }
  return out;
}
