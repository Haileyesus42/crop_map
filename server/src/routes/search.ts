import { Router } from "express";
import { db } from "../db/index.js";
import { parseJsonRows } from "../db/helpers.js";
import { boundingBox, haversineMeters } from "../db/spatial.js";

const router = Router();

const FIELD_SELECT = `
  SELECT f.*, fs.crop AS current_crop, fs.status AS current_season_status
  FROM fields f LEFT JOIN field_seasons fs ON fs.id = f.current_season_id
`;
const FIELD_SELECT_IN_BOX = `
  ${FIELD_SELECT}
  WHERE f.centroid_lat BETWEEN @minLat AND @maxLat AND f.centroid_lng BETWEEN @minLng AND @maxLng
`;

router.get("/", (req, res) => {
  const { q = "", mode = "auto", lat, lng, radius } = req.query as Record<string, string>;

  if (mode === "nearby" || (lat && lng)) {
    const latN = Number(lat);
    const lngN = Number(lng);
    const radiusM = Number(radius) || 500;
    if (Number.isNaN(latN) || Number.isNaN(lngN)) return res.status(400).json({ error: "lat/lng required for nearby search" });
    const box = boundingBox(latN, lngN, radiusM);
    const rows = db.prepare(FIELD_SELECT_IN_BOX).all(box) as any[];
    const nearby = rows
      .map((r) => ({ ...r, distance_m: Math.round(haversineMeters(latN, lngN, r.centroid_lat, r.centroid_lng)) }))
      .filter((r) => r.distance_m <= radiusM)
      .sort((a, b) => a.distance_m - b.distance_m)
      .slice(0, 50);
    return res.json({ mode: "nearby", results: parseJsonRows(nearby, ["boundary_geojson"]) });
  }

  if (!q) return res.json({ mode, results: [] });

  // Field ID direct match
  if (/^FLD-/i.test(q)) {
    const field = db.prepare(`${FIELD_SELECT} WHERE f.id = @q`).get({ q: q.toUpperCase() });
    if (field) return res.json({ mode: "id", results: [parseJsonRows([field as any], ["boundary_geojson"])[0]] });
  }

  // Plus code
  if (/^[23456789CFGHJMPQRVWX]{4}\+[23456789CFGHJMPQRVWX]{2}$/i.test(q)) {
    const field = db.prepare(`${FIELD_SELECT} WHERE f.plus_code = @q`).get({ q: q.toUpperCase() });
    if (field) return res.json({ mode: "plus_code", results: [parseJsonRows([field as any], ["boundary_geojson"])[0]] });
  }

  // Coordinates "lat,lng" — no radius given, so use a generous fixed box and return the 10 nearest.
  const coordMatch = q.match(/^\s*(-?\d+(\.\d+)?)\s*,\s*(-?\d+(\.\d+)?)\s*$/);
  if (coordMatch) {
    const latN = Number(coordMatch[1]);
    const lngN = Number(coordMatch[3]);
    const box = boundingBox(latN, lngN, 5_000);
    const rows = db.prepare(FIELD_SELECT_IN_BOX).all(box) as any[];
    const nearby = rows
      .map((r) => ({ ...r, distance_m: Math.round(haversineMeters(latN, lngN, r.centroid_lat, r.centroid_lng)) }))
      .sort((a, b) => a.distance_m - b.distance_m)
      .slice(0, 10);
    return res.json({ mode: "coordinates", results: parseJsonRows(nearby, ["boundary_geojson"]) });
  }

  // Generic: parcel number, farmer name, field id substring, plus code
  const rows = db.prepare(`
    ${FIELD_SELECT}
    WHERE f.id LIKE @q OR f.parcel_number LIKE @q OR f.farmer_name LIKE @q OR f.plus_code LIKE @q
    LIMIT 50
  `).all({ q: `%${q}%` });

  res.json({ mode: "general", results: parseJsonRows(rows as any[], ["boundary_geojson"]) });
});

export default router;
