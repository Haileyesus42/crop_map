import { Router } from "express";
import { db } from "../db/index.js";
import { parseJsonFields, parseJsonRows, paginate } from "../db/helpers.js";

const router = Router();

const FIELD_SELECT = `
  SELECT f.*, fs.season_year AS current_season_year, fs.season AS current_season, fs.crop AS current_crop,
         fs.variety AS current_variety, fs.planting_date AS current_planting_date,
         fs.expected_harvest_date AS current_expected_harvest_date, fs.actual_harvest_date AS current_actual_harvest_date,
         fs.status AS current_season_status
  FROM fields f
  LEFT JOIN field_seasons fs ON fs.id = f.current_season_id
`;

router.get("/", (req, res) => {
  const { search, kebele, crop, irrigation, status } = req.query as Record<string, string>;
  const { page, limit, offset } = paginate(req.query);
  const where: string[] = [];
  const params: Record<string, any> = {};

  if (search) {
    where.push(`(f.id LIKE @search OR f.parcel_number LIKE @search OR f.plus_code LIKE @search OR f.farmer_name LIKE @search)`);
    params.search = `%${search}%`;
  }
  if (kebele) { where.push(`f.kebele = @kebele`); params.kebele = kebele; }
  if (irrigation) { where.push(`f.irrigation = @irrigation`); params.irrigation = irrigation; }
  if (status) { where.push(`f.status = @status`); params.status = status; }
  if (crop) { where.push(`fs.crop = @crop`); params.crop = crop; }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = (db.prepare(`SELECT count(*) c FROM fields f LEFT JOIN field_seasons fs ON fs.id = f.current_season_id ${whereSql}`).get(params) as any).c;
  const rows = db.prepare(`${FIELD_SELECT} ${whereSql} ORDER BY f.updated_at DESC LIMIT @limit OFFSET @offset`).all({ ...params, limit, offset });

  res.json({ items: parseJsonRows(rows as any[], ["boundary_geojson"]), total, page, limit });
});

router.get("/meta/kebeles", (_req, res) => {
  const rows = db.prepare(`SELECT kebele, count(*) c FROM fields GROUP BY kebele ORDER BY c DESC`).all();
  res.json({ kebeles: rows });
});

router.get("/:id", (req, res) => {
  const field = db.prepare(`${FIELD_SELECT} WHERE f.id = @id`).get({ id: req.params.id });
  if (!field) return res.status(404).json({ error: "Field not found" });

  const seasons = db.prepare(`SELECT * FROM field_seasons WHERE field_id = @id ORDER BY season_year DESC`).all({ id: req.params.id });
  const latestS2 = db.prepare(`
    SELECT obs_date, ndvi, ndmi, evi, savi, cloud_frac, valid FROM field_index_series
    WHERE field_id = @id AND source = 'S2' AND valid = 1 ORDER BY obs_date DESC LIMIT 1
  `).get({ id: req.params.id });
  const latestS1 = db.prepare(`
    SELECT obs_date, vv_backscatter FROM field_index_series
    WHERE field_id = @id AND source = 'S1' ORDER BY obs_date DESC LIMIT 1
  `).get({ id: req.params.id });
  const recentEvents = db.prepare(`
    SELECT e.*, s.name AS source_name, s.type AS source_type, u.name AS reviewer_name
    FROM observation_event e
    LEFT JOIN sources s ON s.id = e.source_id
    LEFT JOIN users u ON u.id = e.reviewer_id
    WHERE e.field_id = @id ORDER BY e.event_date DESC LIMIT 10
  `).all({ id: req.params.id });
  const eventCount = (db.prepare(`SELECT count(*) c FROM observation_event WHERE field_id = @id`).get({ id: req.params.id }) as any).c;
  const conflicts = db.prepare(`SELECT * FROM conflicts WHERE field_id = @id ORDER BY detected_at DESC`).all({ id: req.params.id });

  res.json({
    ...parseJsonFields(field as any, ["boundary_geojson"]),
    seasons,
    latest_ndvi: latestS2 ?? null,
    latest_s1: latestS1 ?? null,
    event_count: eventCount,
    recent_events: parseJsonRows(recentEvents as any[], ["evidence_json", "metadata_json", "geometry_geojson"]),
    conflicts,
  });
});

router.get("/:id/timeline", (req, res) => {
  const field = db.prepare(`SELECT id FROM fields WHERE id = @id`).get({ id: req.params.id });
  if (!field) return res.status(404).json({ error: "Field not found" });

  const events = db.prepare(`
    SELECT e.*, s.name AS source_name, s.type AS source_type, s.reliability_score AS source_reliability, u.name AS reviewer_name
    FROM observation_event e
    LEFT JOIN sources s ON s.id = e.source_id
    LEFT JOIN users u ON u.id = e.reviewer_id
    WHERE e.field_id = @id
    ORDER BY e.event_date ASC, e.created_at ASC
  `).all({ id: req.params.id });

  res.json({ field_id: req.params.id, events: parseJsonRows(events as any[], ["evidence_json", "metadata_json", "geometry_geojson"]) });
});

router.get("/:id/series", (req, res) => {
  const field = db.prepare(`SELECT id FROM fields WHERE id = @id`).get({ id: req.params.id });
  if (!field) return res.status(404).json({ error: "Field not found" });

  const index = (req.query.index as string) || "ndvi";
  if (!["ndvi", "ndmi"].includes(index)) return res.status(400).json({ error: "index must be one of ndvi, ndmi" });

  const yearsParam = (req.query.years as string) || "";
  const years = yearsParam ? yearsParam.split(",").map((y) => Number(y.trim())).filter((y) => !Number.isNaN(y)) : [2023, 2024, 2025];
  const minDate = `${Math.min(...years)}-01-01`;
  const maxDate = `${Math.max(...years)}-12-31`;

  const optical = db.prepare(`
    SELECT obs_date, ndvi, ndmi, evi, savi, cloud_frac, valid FROM field_index_series
    WHERE field_id = @id AND source = 'S2' AND obs_date BETWEEN @minDate AND @maxDate
    ORDER BY obs_date ASC
  `).all({ id: req.params.id, minDate, maxDate });

  const s1Points = db.prepare(`
    SELECT obs_date, vv_backscatter FROM field_index_series
    WHERE field_id = @id AND source = 'S1' AND obs_date BETWEEN @minDate AND @maxDate
    ORDER BY obs_date ASC
  `).all({ id: req.params.id, minDate, maxDate });

  const seasons = db.prepare(`
    SELECT * FROM field_seasons WHERE field_id = @id AND season_year BETWEEN @minYear AND @maxYear ORDER BY season_year ASC
  `).all({ id: req.params.id, minYear: Math.min(...years), maxYear: Math.max(...years) }) as any[];

  const crops = [...new Set(seasons.map((s) => s.crop).filter((c) => c !== "fallow"))];
  const calendar = crops.length
    ? db.prepare(`SELECT * FROM crop_calendar WHERE crop IN (${crops.map(() => "?").join(",")}) AND season = 'meher'`).all(...crops)
    : [];

  res.json({
    field_id: req.params.id,
    index,
    points: optical,
    s1_points: s1Points,
    seasons,
    calendar,
  });
});

export default router;
