import { Router } from "express";
import { db } from "../db/index.js";

const router = Router();

router.get("/crop-distribution", (_req, res) => {
  const bySeason = db.prepare(`
    SELECT season_year, crop, count(*) c FROM field_seasons
    GROUP BY season_year, crop ORDER BY season_year ASC, c DESC
  `).all();
  const current = db.prepare(`
    SELECT fs.crop AS crop, count(*) c FROM fields f JOIN field_seasons fs ON fs.id = f.current_season_id
    GROUP BY fs.crop ORDER BY c DESC
  `).all();
  res.json({ current, by_season_year: bySeason });
});

router.get("/kebele-comparison", (_req, res) => {
  const rows = db.prepare(`
    SELECT f.kebele,
      count(DISTINCT f.id) AS field_count,
      sum(f.area_ha) AS total_area_ha,
      avg(f.confidence) AS avg_confidence,
      sum(CASE WHEN f.irrigation != 'rainfed' THEN 1 ELSE 0 END) AS irrigated_count,
      (SELECT count(*) FROM conflicts c JOIN fields ff ON ff.id = c.field_id WHERE ff.kebele = f.kebele AND c.status IN ('open','investigating')) AS open_conflicts
    FROM fields f
    GROUP BY f.kebele ORDER BY field_count DESC
  `).all();
  res.json({ kebeles: rows });
});

router.get("/condition-trends", (_req, res) => {
  const monthly = db.prepare(`
    SELECT substr(obs_date, 1, 7) AS month, avg(ndvi) AS avg_ndvi, avg(ndmi) AS avg_ndmi, count(*) AS obs_count
    FROM field_index_series WHERE source = 'S2' AND valid = 1
    GROUP BY month ORDER BY month ASC
  `).all();
  const cloudCoverage = db.prepare(`
    SELECT substr(obs_date, 1, 7) AS month,
      sum(CASE WHEN valid = 0 THEN 1 ELSE 0 END) AS invalid_count,
      count(*) AS total_count
    FROM field_index_series WHERE source = 'S2'
    GROUP BY month ORDER BY month ASC
  `).all();
  res.json({ monthly, cloud_coverage: cloudCoverage });
});

router.get("/season-progress", (req, res) => {
  const year = req.query.year ? Number(req.query.year) : 2025;
  const byStatus = db.prepare(`
    SELECT status, count(*) c FROM field_seasons WHERE season_year = @year GROUP BY status ORDER BY c DESC
  `).all({ year });
  const byCrop = db.prepare(`
    SELECT crop, count(*) c FROM field_seasons WHERE season_year = @year GROUP BY crop ORDER BY c DESC
  `).all({ year });
  res.json({ season_year: year, by_status: byStatus, by_crop: byCrop });
});

export default router;
