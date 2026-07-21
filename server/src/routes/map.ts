import { Router } from "express";
import { db } from "../db/index.js";
import { parseJsonRows } from "../db/helpers.js";
import { computeFieldConditions } from "./conditionHelper.js";

const router = Router();

router.get("/fields", (req, res) => {
  const { kebele, crop, condition } = req.query as Record<string, string>;
  const where: string[] = [];
  const params: Record<string, any> = {};
  if (kebele) { where.push("f.kebele = @kebele"); params.kebele = kebele; }
  if (crop) { where.push("fs.crop = @crop"); params.crop = crop; }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const rows = db.prepare(`
    SELECT f.id, f.kebele, f.centroid_lat, f.centroid_lng, f.boundary_geojson, f.status, f.irrigation, f.confidence,
           fs.crop AS current_crop, fs.status AS current_season_status
    FROM fields f LEFT JOIN field_seasons fs ON fs.id = f.current_season_id
    ${whereSql}
  `).all(params) as any[];

  const conditions = computeFieldConditions(db);
  let items = parseJsonRows(rows, ["boundary_geojson"]).map((r) => ({
    ...r,
    ...(conditions.get(r.id) ?? { condition: "no_data", latest_ndvi: null, latest_obs_date: null }),
  }));

  if (condition) items = items.filter((r) => r.condition === condition);

  res.json({ items });
});

// Placeholder until the Prompt-2 anomaly engine populates a real `alerts` table.
router.get("/alerts", (_req, res) => {
  res.json({ items: [], note: "Alert detection is not wired up yet — see the anomaly engine milestone." });
});

router.get("/flood", (_req, res) => {
  const rows = db.prepare(`
    SELECT e.id AS event_id, e.field_id, e.event_date, e.description, f.centroid_lat, f.centroid_lng, f.kebele, f.area_ha
    FROM observation_event e JOIN fields f ON f.id = e.field_id
    WHERE e.event_type = 'flood_affected'
    ORDER BY e.event_date DESC
  `).all();
  res.json({ items: rows });
});

export default router;
