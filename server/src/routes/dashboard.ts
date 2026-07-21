import { Router } from "express";
import { db } from "../db/index.js";
import { parseJsonRows } from "../db/helpers.js";

const router = Router();

router.get("/summary", (_req, res) => {
  const c = (sql: string, params: Record<string, any> = {}) => (db.prepare(sql).get(params) as any).c;
  const sum = (sql: string, params: Record<string, any> = {}) => (db.prepare(sql).get(params) as any).s ?? 0;

  const totalFields = c(`SELECT count(*) c FROM fields`);
  const totalHa = sum(`SELECT sum(area_ha) s FROM fields`);
  const abandoned = c(`SELECT count(*) c FROM fields WHERE status = 'abandoned'`);
  const converted = c(`SELECT count(*) c FROM fields WHERE status = 'converted'`);
  const fallowCurrent = c(`
    SELECT count(*) c FROM fields f JOIN field_seasons fs ON fs.id = f.current_season_id
    WHERE fs.crop = 'fallow'
  `);
  const cultivated = totalFields - abandoned - converted - fallowCurrent;

  const cropDistribution = db.prepare(`
    SELECT fs.crop AS crop, count(*) c FROM fields f JOIN field_seasons fs ON fs.id = f.current_season_id
    WHERE fs.crop != 'fallow' GROUP BY fs.crop ORDER BY c DESC
  `).all();

  const floodAffectedHa = sum(`
    SELECT sum(f.area_ha) s FROM fields f
    WHERE f.id IN (SELECT DISTINCT field_id FROM observation_event WHERE event_type = 'flood_affected')
  `);

  const eligibleForPlanting = c(`SELECT count(*) c FROM fields WHERE status NOT IN ('abandoned', 'converted')`);
  const plantedCurrentSeason = c(`
    SELECT count(*) c FROM fields f JOIN field_seasons fs ON fs.id = f.current_season_id
    WHERE fs.planting_date IS NOT NULL
  `);
  const plantingProgressPct = eligibleForPlanting > 0 ? Number(((plantedCurrentSeason / eligibleForPlanting) * 100).toFixed(1)) : 0;

  const totals = {
    total_fields: totalFields,
    total_area_ha: Number(totalHa.toFixed(1)),
    cultivated,
    fallow: fallowCurrent,
    abandoned,
    converted,
    active_alerts: c(`SELECT count(*) c FROM alerts WHERE status IN ('open','assigned','visited')`),
    flood_affected_ha: Number(floodAffectedHa.toFixed(1)),
    planting_progress_pct: plantingProgressPct,
  };

  const conditionTrend = db.prepare(`
    SELECT substr(obs_date, 1, 7) AS month, avg(ndvi) AS avg_ndvi
    FROM field_index_series WHERE source = 'S2' AND valid = 1
    GROUP BY month ORDER BY month ASC
  `).all();

  const recentEvents = db.prepare(`
    SELECT e.id, e.field_id, e.event_type, e.event_date, e.confidence, e.review_status, e.created_at,
           s.name AS source_name, s.type AS source_type, f.kebele, f.farmer_name
    FROM observation_event e
    LEFT JOIN sources s ON s.id = e.source_id
    LEFT JOIN fields f ON f.id = e.field_id
    ORDER BY e.created_at DESC LIMIT 12
  `).all();

  const kebeleCounts = db.prepare(`SELECT kebele, count(*) c FROM fields GROUP BY kebele ORDER BY c DESC`).all();

  const openConflicts = c(`SELECT count(*) c FROM conflicts WHERE status IN ('open', 'investigating')`);
  const pendingReviews = c(`SELECT count(*) c FROM review_queue WHERE status = 'pending'`);

  const topAlerts = db.prepare(`
    SELECT a.id, a.field_id, a.kebele, a.type, a.severity, a.last_seen_at, f.farmer_name, f.area_ha
    FROM alerts a LEFT JOIN fields f ON f.id = a.field_id
    WHERE a.status = 'open' AND a.field_id IS NOT NULL
    ORDER BY CASE a.severity WHEN 'critical' THEN 0 WHEN 'alert' THEN 1 ELSE 2 END ASC, a.last_seen_at DESC
    LIMIT 5
  `).all();

  res.json({
    totals: { ...totals, open_conflicts: openConflicts, pending_reviews: pendingReviews },
    crop_distribution: cropDistribution,
    condition_trend: conditionTrend,
    recent_events: parseJsonRows(recentEvents as any[], []),
    kebele_counts: kebeleCounts,
    top_alerts: topAlerts,
  });
});

export default router;
