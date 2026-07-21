import { Router } from "express";
import { db } from "../db/index.js";
import { parseJsonRows, paginate } from "../db/helpers.js";
import { writeAudit } from "../db/audit.js";

const router = Router();

const REVIEW_SELECT = `
  SELECT r.*, src.name AS source_name, src.type AS source_type, u.name AS assigned_to_name
  FROM review_queue r
  LEFT JOIN sources src ON src.id = r.source_id
  LEFT JOIN users u ON u.id = r.assigned_to
`;

router.get("/", (req, res) => {
  const { status, priority } = req.query as Record<string, string>;
  const { page, limit, offset } = paginate(req.query);
  const where: string[] = [];
  const params: Record<string, any> = {};
  if (status) { where.push("r.status = @status"); params.status = status; }
  if (priority) { where.push("r.priority = @priority"); params.priority = priority; }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = (db.prepare(`SELECT count(*) cnt FROM review_queue r ${whereSql}`).get(params) as any).cnt;
  const order = `ORDER BY CASE r.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END, r.created_at DESC`;
  const rows = db.prepare(`${REVIEW_SELECT} ${whereSql} ${order} LIMIT @limit OFFSET @offset`).all({ ...params, limit, offset });
  res.json({ items: parseJsonRows(rows as any[], ["source_record_json", "score_breakdown_json"]), total, page, limit });
});

router.get("/:id", (req, res) => {
  const item = db.prepare(`${REVIEW_SELECT} WHERE r.id = @id`).get({ id: req.params.id });
  if (!item) return res.status(404).json({ error: "Review queue item not found" });
  const row = parseJsonRows([item as any], ["source_record_json", "score_breakdown_json"])[0];
  const candidate = row.candidate_field_id
    ? db.prepare(`SELECT f.*, fs.crop AS current_crop FROM fields f LEFT JOIN field_seasons fs ON fs.id = f.current_season_id WHERE f.id = @id`).get({ id: row.candidate_field_id })
    : null;
  res.json({ ...row, candidate_field: candidate });
});

router.post("/:id/resolve", (req, res) => {
  const { action, notes, userId } = req.body as { action: string; notes?: string; userId?: string };
  const actionToStatus: Record<string, string> = { approve: "approved", reject: "rejected", escalate: "escalated" };
  const status = actionToStatus[action];
  if (!status) return res.status(400).json({ error: `action must be one of ${Object.keys(actionToStatus).join(", ")}` });

  const item = db.prepare(`SELECT * FROM review_queue WHERE id = @id`).get({ id: req.params.id });
  if (!item) return res.status(404).json({ error: "Review queue item not found" });

  const now = new Date().toISOString();
  db.prepare(`UPDATE review_queue SET status=@status, resolution_notes=@notes, resolved_at=@now, assigned_to=COALESCE(@userId, assigned_to) WHERE id=@id`)
    .run({ status, notes: notes ?? null, now, userId: userId ?? null, id: req.params.id });

  writeAudit(db, {
    userId, action: `review.${action}`, entityType: "review_queue", entityId: req.params.id, details: { notes },
  });

  const updated = db.prepare(`${REVIEW_SELECT} WHERE r.id = @id`).get({ id: req.params.id });
  res.json(parseJsonRows([updated as any], ["source_record_json", "score_breakdown_json"])[0]);
});

export default router;
