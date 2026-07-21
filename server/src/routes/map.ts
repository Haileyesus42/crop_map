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

router.get("/alerts", (_req, res) => {
  const rows = db.prepare(`
    SELECT a.id, a.field_id, a.kebele, a.crop, a.type, a.severity, a.status, a.detected_at, a.last_seen_at, a.context_json,
           f.centroid_lat, f.centroid_lng
    FROM alerts a LEFT JOIN fields f ON f.id = a.field_id
    WHERE a.status IN ('open', 'assigned', 'visited')
  `).all() as any[];
  const items = parseJsonRows(rows, ["context_json"]).map((r) => ({
    ...r,
    explanation: r.context_json?.explanation ?? null,
    context_json: undefined,
  }));
  res.json({ items });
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
