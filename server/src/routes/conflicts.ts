import { Router } from "express";
import { db } from "../db/index.js";
import { paginate } from "../db/helpers.js";
import { writeAudit } from "../db/audit.js";

const router = Router();

const CONFLICT_SELECT = `
  SELECT c.*, f.kebele, f.farmer_name, f.centroid_lat, f.centroid_lng, u.name AS resolved_by_name
  FROM conflicts c
  LEFT JOIN fields f ON f.id = c.field_id
  LEFT JOIN users u ON u.id = c.resolved_by
`;

router.get("/", (req, res) => {
  const { status, priority, type } = req.query as Record<string, string>;
  const { page, limit, offset } = paginate(req.query);
  const where: string[] = [];
  const params: Record<string, any> = {};
  if (status) { where.push("c.status = @status"); params.status = status; }
  if (priority) { where.push("c.priority = @priority"); params.priority = priority; }
  if (type) { where.push("c.conflict_type = @type"); params.type = type; }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = (db.prepare(`SELECT count(*) cnt FROM conflicts c ${whereSql}`).get(params) as any).cnt;
  const order = `ORDER BY CASE c.priority WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END, c.detected_at DESC`;
  const rows = db.prepare(`${CONFLICT_SELECT} ${whereSql} ${order} LIMIT @limit OFFSET @offset`).all({ ...params, limit, offset });
  res.json({ items: rows, total, page, limit });
});

router.get("/:id", (req, res) => {
  const conflict = db.prepare(`${CONFLICT_SELECT} WHERE c.id = @id`).get({ id: req.params.id });
  if (!conflict) return res.status(404).json({ error: "Conflict not found" });
  const c = conflict as any;
  const eventA = c.event_id_a ? db.prepare(`SELECT e.*, s.name AS source_name FROM observation_event e LEFT JOIN sources s ON s.id=e.source_id WHERE e.id=@id`).get({ id: c.event_id_a }) : null;
  const eventB = c.event_id_b ? db.prepare(`SELECT e.*, s.name AS source_name FROM observation_event e LEFT JOIN sources s ON s.id=e.source_id WHERE e.id=@id`).get({ id: c.event_id_b }) : null;
  res.json({ ...c, event_a: eventA, event_b: eventB });
});

router.post("/:id/resolve", (req, res) => {
  const { status, resolution_notes, resolved_by } = req.body as { status: string; resolution_notes?: string; resolved_by?: string };
  const allowed = ["resolved", "dismissed", "investigating", "open"];
  if (!allowed.includes(status)) return res.status(400).json({ error: `status must be one of ${allowed.join(", ")}` });

  const conflict = db.prepare(`SELECT * FROM conflicts WHERE id = @id`).get({ id: req.params.id });
  if (!conflict) return res.status(404).json({ error: "Conflict not found" });

  const now = new Date().toISOString();
  const resolvedAt = status === "resolved" || status === "dismissed" ? now : null;
  db.prepare(`UPDATE conflicts SET status=@status, resolution_notes=@notes, resolved_by=@resolvedBy, resolved_at=@resolvedAt WHERE id=@id`)
    .run({ status, notes: resolution_notes ?? null, resolvedBy: resolved_by ?? null, resolvedAt, id: req.params.id });

  writeAudit(db, {
    userId: resolved_by, action: `conflict.${status}`, entityType: "conflict", entityId: req.params.id,
    details: { resolution_notes },
  });

  const updated = db.prepare(`${CONFLICT_SELECT} WHERE c.id = @id`).get({ id: req.params.id });
  res.json(updated);
});

export default router;
