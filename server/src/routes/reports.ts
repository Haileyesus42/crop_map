import { Router } from "express";
import { db } from "../db/index.js";
import { parseJsonRows } from "../db/helpers.js";

const router = Router();

router.get("/field-history", (req, res) => {
  const { fieldId } = req.query as Record<string, string>;
  if (!fieldId) return res.status(400).json({ error: "fieldId is required" });
  const field = db.prepare(`SELECT * FROM fields WHERE id = @id`).get({ id: fieldId });
  if (!field) return res.status(404).json({ error: "Field not found" });
  const seasons = db.prepare(`SELECT * FROM field_seasons WHERE field_id = @id ORDER BY season_year ASC`).all({ id: fieldId });
  const events = db.prepare(`SELECT e.*, s.name AS source_name FROM observation_event e LEFT JOIN sources s ON s.id=e.source_id WHERE e.field_id=@id ORDER BY e.event_date ASC`).all({ id: fieldId });
  const conflicts = db.prepare(`SELECT * FROM conflicts WHERE field_id=@id`).all({ id: fieldId });
  res.json({
    report_type: "field_history",
    generated_at: new Date().toISOString(),
    field: parseJsonRows([field as any], ["boundary_geojson"])[0],
    seasons,
    events: parseJsonRows(events as any[], ["evidence_json", "metadata_json", "geometry_geojson"]),
    conflicts,
  });
});

router.get("/kebele-season", (req, res) => {
  const { kebele, year } = req.query as Record<string, string>;
  const seasonYear = year ? Number(year) : 2025;
  const where = kebele ? "WHERE f.kebele = @kebele" : "";
  const params: Record<string, any> = kebele ? { kebele } : {};

  const fields = db.prepare(`SELECT f.*, fs.crop AS current_crop FROM fields f LEFT JOIN field_seasons fs ON fs.id = f.current_season_id ${where}`).all(params);
  const seasonBreakdown = db.prepare(`
    SELECT fs.crop, fs.status, count(*) c
    FROM field_seasons fs JOIN fields f ON f.id = fs.field_id
    ${where ? where + " AND" : "WHERE"} fs.season_year = @seasonYear
    GROUP BY fs.crop, fs.status ORDER BY c DESC
  `).all({ ...params, seasonYear });

  res.json({
    report_type: "kebele_season",
    generated_at: new Date().toISOString(),
    kebele: kebele ?? "All",
    season_year: seasonYear,
    field_count: (fields as any[]).length,
    season_breakdown: seasonBreakdown,
    fields: parseJsonRows(fields as any[], ["boundary_geojson"]).slice(0, 500),
  });
});

router.get("/land-conversion", (_req, res) => {
  const rows = db.prepare(`
    SELECT e.*, f.kebele, f.farmer_name, f.area_ha, f.centroid_lat, f.centroid_lng
    FROM observation_event e JOIN fields f ON f.id = e.field_id
    WHERE e.event_type = 'land_conversion'
    ORDER BY e.event_date DESC
  `).all();
  res.json({
    report_type: "land_conversion",
    generated_at: new Date().toISOString(),
    count: rows.length,
    items: parseJsonRows(rows as any[], ["evidence_json", "metadata_json", "geometry_geojson"]),
  });
});

router.get("/flood-damage", (_req, res) => {
  const rows = db.prepare(`
    SELECT e.*, f.kebele, f.farmer_name, f.area_ha, f.centroid_lat, f.centroid_lng
    FROM observation_event e JOIN fields f ON f.id = e.field_id
    WHERE e.event_type = 'flood_affected'
    ORDER BY e.event_date DESC
  `).all() as any[];
  const totalHa = rows.reduce((s, r) => s + (r.area_ha ?? 0), 0);
  res.json({
    report_type: "flood_damage",
    generated_at: new Date().toISOString(),
    count: rows.length,
    total_area_ha: Number(totalHa.toFixed(1)),
    items: parseJsonRows(rows, ["evidence_json", "metadata_json", "geometry_geojson"]),
  });
});

export default router;
