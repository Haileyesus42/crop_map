import { Router } from "express";
import { db } from "../db/index.js";
import { parseJsonRows, paginate } from "../db/helpers.js";

const router = Router();

router.get("/users", (_req, res) => {
  const rows = db.prepare(`
    SELECT u.*, r.label AS role_label, o.name AS organization_name
    FROM users u LEFT JOIN roles r ON r.id = u.role_id LEFT JOIN organizations o ON o.id = u.organization_id
    ORDER BY u.name ASC
  `).all();
  res.json({ items: rows });
});

router.get("/roles", (_req, res) => {
  const rows = db.prepare(`SELECT * FROM roles`).all();
  res.json({ items: parseJsonRows(rows as any[], ["permissions_json"]) });
});

router.get("/organizations", (_req, res) => {
  res.json({ items: db.prepare(`SELECT * FROM organizations`).all() });
});

router.get("/sources", (_req, res) => {
  res.json({ items: db.prepare(`SELECT * FROM sources ORDER BY type, name`).all() });
});

router.get("/audit-log", (req, res) => {
  const { entity_type, action } = req.query as Record<string, string>;
  const { page, limit, offset } = paginate(req.query, 30);
  const where: string[] = [];
  const params: Record<string, any> = {};
  if (entity_type) { where.push("a.entity_type = @entity_type"); params.entity_type = entity_type; }
  if (action) { where.push("a.action = @action"); params.action = action; }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = (db.prepare(`SELECT count(*) cnt FROM audit_log a ${whereSql}`).get(params) as any).cnt;
  const rows = db.prepare(`
    SELECT a.*, u.name AS user_name FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
    ${whereSql} ORDER BY a.created_at DESC LIMIT @limit OFFSET @offset
  `).all({ ...params, limit, offset });
  res.json({ items: parseJsonRows(rows as any[], ["details_json"]), total, page, limit });
});

router.get("/system-health", (_req, res) => {
  const counts = Object.fromEntries(
    ["fields", "field_seasons", "field_index_series", "observation_event", "review_queue", "conflicts", "users", "audit_log"].map((t) => [
      t, (db.prepare(`SELECT count(*) c FROM ${t}`).get() as any).c,
    ])
  );
  res.json({
    status: "healthy",
    database: "sqlite (local file)",
    table_counts: counts,
    background_jobs: [
      { name: "Sentinel-2/1 ingestion sync", status: "not_configured", schedule: "manual (see scripts/ingest)" },
      { name: "Anomaly detection engine", status: "not_configured", schedule: "manual (Prompt 2 milestone)" },
    ],
  });
});

export default router;
