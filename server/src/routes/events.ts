import { Router } from "express";
import { db } from "../db/index.js";
import { parseJsonFields, parseJsonRows } from "../db/helpers.js";

const router = Router();

router.get("/recent", (req, res) => {
  const limit = Math.min(100, Number(req.query.limit) || 20);
  const rows = db.prepare(`
    SELECT e.*, s.name AS source_name, s.type AS source_type, f.kebele, f.farmer_name
    FROM observation_event e
    LEFT JOIN sources s ON s.id = e.source_id
    LEFT JOIN fields f ON f.id = e.field_id
    ORDER BY e.created_at DESC LIMIT @limit
  `).all({ limit });
  res.json({ items: parseJsonRows(rows as any[], ["evidence_json", "metadata_json", "geometry_geojson"]) });
});

router.get("/:id", (req, res) => {
  const row = db.prepare(`
    SELECT e.*, s.name AS source_name, s.type AS source_type, s.reliability_score, u.name AS reviewer_name, f.farmer_name
    FROM observation_event e
    LEFT JOIN sources s ON s.id = e.source_id
    LEFT JOIN users u ON u.id = e.reviewer_id
    LEFT JOIN fields f ON f.id = e.field_id
    WHERE e.id = @id
  `).get({ id: req.params.id });
  if (!row) return res.status(404).json({ error: "Event not found" });
  res.json(parseJsonFields(row as any, ["evidence_json", "metadata_json", "geometry_geojson"]));
});

export default router;
