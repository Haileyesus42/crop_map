import { Router } from "express";
import { db } from "../db/index.js";
import { parseJsonRows, paginate, newId } from "../db/helpers.js";
import { writeAudit } from "../db/audit.js";

const router = Router();

const RESOLVE_STATUSES = ["visited", "resolved", "false_positive"];
const RESOLUTION_CODES = [
  "waterlogging", "pest", "disease", "nutrient", "drought", "late_planting", "flood", "converted", "other", "no_issue_found",
];

const ALERT_SELECT = `
  SELECT a.*, f.kebele AS field_kebele, f.farmer_name, f.centroid_lat, f.centroid_lng, f.area_ha, u.name AS assigned_to_name
  FROM alerts a
  LEFT JOIN fields f ON f.id = a.field_id
  LEFT JOIN users u ON u.id = a.assigned_to
`;
const SEVERITY_ORDER = `CASE a.severity WHEN 'critical' THEN 0 WHEN 'alert' THEN 1 ELSE 2 END`;

// IMPORTANT: keep this route registered before "/:id" — otherwise Express matches
// "export" as an :id param and this handler is never reached.
router.get("/export/labels", (_req, res) => {
  const rows = db.prepare(`
    SELECT field_id, type, severity, resolution_code, resolution_notes, updated_at
    FROM alerts WHERE resolution_code IS NOT NULL
    ORDER BY updated_at DESC
  `).all() as any[];

  const headers = ["field_id", "date", "alert_type", "severity", "resolution_code", "notes"];
  const escape = (v: any) => {
    const s = v === null || v === undefined ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.join(","), ...rows.map((r) => [
    r.field_id ?? "", (r.updated_at ?? "").slice(0, 10), r.type, r.severity, r.resolution_code, r.resolution_notes ?? "",
  ].map(escape).join(","))];

  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", "attachment; filename=alert-labels.csv");
  res.send(lines.join("\n"));
});

router.get("/", (req, res) => {
  const { status, severity, type, kebele, assigned_to } = req.query as Record<string, string>;
  const { page, limit, offset } = paginate(req.query);
  const where: string[] = [];
  const params: Record<string, any> = {};
  if (status) { where.push("a.status = @status"); params.status = status; }
  else { where.push("a.status IN ('open','assigned','visited')"); } // default: active alerts only
  if (severity) { where.push("a.severity = @severity"); params.severity = severity; }
  if (type) { where.push("a.type = @type"); params.type = type; }
  if (kebele) { where.push("a.kebele = @kebele"); params.kebele = kebele; }
  if (assigned_to) { where.push("a.assigned_to = @assigned_to"); params.assigned_to = assigned_to; }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = (db.prepare(`SELECT count(*) cnt FROM alerts a ${whereSql}`).get(params) as any).cnt;
  const rows = db.prepare(`
    ${ALERT_SELECT} ${whereSql}
    ORDER BY ${SEVERITY_ORDER} ASC, a.last_seen_at DESC
    LIMIT @limit OFFSET @offset
  `).all({ ...params, limit, offset });

  res.json({ items: parseJsonRows(rows as any[], ["context_json"]), total, page, limit });
});

router.get("/:id", (req, res) => {
  const alert = db.prepare(`${ALERT_SELECT} WHERE a.id = @id`).get({ id: req.params.id });
  if (!alert) return res.status(404).json({ error: "Alert not found" });
  const a = parseJsonRows([alert as any], ["context_json"])[0];

  let field = null, season = null, calendar: any[] = [], series: any[] = [], s1Series: any[] = [];
  if (a.field_id) {
    field = db.prepare(`SELECT * FROM fields WHERE id = @id`).get({ id: a.field_id });
    season = db.prepare(`
      SELECT fs.* FROM field_seasons fs JOIN fields f ON f.id = fs.field_id
      WHERE f.id = @id AND fs.id = f.current_season_id
    `).get({ id: a.field_id });
    if (season) {
      calendar = db.prepare(`SELECT * FROM crop_calendar WHERE crop = @crop AND season = @season`).all({ crop: (season as any).crop, season: (season as any).season });
    }
    const detectedAt = new Date(a.detected_at);
    const windowStart = new Date(detectedAt.getTime() - 100 * 86_400_000).toISOString().slice(0, 10);
    const windowEnd = new Date(new Date(a.last_seen_at).getTime() + 40 * 86_400_000).toISOString().slice(0, 10);
    series = db.prepare(`
      SELECT obs_date, ndvi, ndmi, evi, savi, cloud_frac, valid FROM field_index_series
      WHERE field_id = @id AND source = 'S2' AND obs_date BETWEEN @start AND @end ORDER BY obs_date ASC
    `).all({ id: a.field_id, start: windowStart, end: windowEnd });
    s1Series = db.prepare(`
      SELECT obs_date, vv_backscatter FROM field_index_series
      WHERE field_id = @id AND source = 'S1' AND obs_date BETWEEN @start AND @end ORDER BY obs_date ASC
    `).all({ id: a.field_id, start: windowStart, end: windowEnd });
  }

  res.json({ ...a, field, current_season: season, calendar, series, s1_series: s1Series });
});

router.post("/:id/assign", (req, res) => {
  const { user_id } = req.body as { user_id?: string };
  if (!user_id) return res.status(400).json({ error: "user_id is required" });

  const alert = db.prepare(`SELECT * FROM alerts WHERE id = @id`).get({ id: req.params.id }) as any;
  if (!alert) return res.status(404).json({ error: "Alert not found" });
  const user = db.prepare(`SELECT id FROM users WHERE id = @id`).get({ id: user_id });
  if (!user) return res.status(400).json({ error: "Unknown user_id" });

  const nextStatus = alert.status === "open" ? "assigned" : alert.status;
  db.prepare(`UPDATE alerts SET assigned_to=@userId, status=@status, updated_at=@now WHERE id=@id`)
    .run({ userId: user_id, status: nextStatus, now: new Date().toISOString(), id: req.params.id });

  writeAudit(db, { userId: user_id, action: "alert.assign", entityType: "alert", entityId: req.params.id, details: { user_id } });

  const updated = db.prepare(`${ALERT_SELECT} WHERE a.id = @id`).get({ id: req.params.id });
  res.json(parseJsonRows([updated as any], ["context_json"])[0]);
});

router.post("/:id/resolve", (req, res) => {
  const { status, resolution_code, notes, userId } = req.body as { status: string; resolution_code: string; notes?: string; userId?: string };
  if (!RESOLVE_STATUSES.includes(status)) return res.status(400).json({ error: `status must be one of ${RESOLVE_STATUSES.join(", ")}` });
  if (!RESOLUTION_CODES.includes(resolution_code)) return res.status(400).json({ error: `resolution_code must be one of ${RESOLUTION_CODES.join(", ")}` });

  const alert = db.prepare(`SELECT * FROM alerts WHERE id = @id`).get({ id: req.params.id }) as any;
  if (!alert) return res.status(404).json({ error: "Alert not found" });

  const now = new Date().toISOString();
  db.prepare(`UPDATE alerts SET status=@status, resolution_code=@code, resolution_notes=@notes, updated_at=@now WHERE id=@id`)
    .run({ status, code: resolution_code, notes: notes ?? null, now, id: req.params.id });

  if (alert.field_id) {
    const source = db.prepare(`SELECT * FROM sources WHERE id = 'src-da-visit'`).get() as any;
    db.prepare(`
      INSERT INTO observation_event (id, field_id, event_type, event_date, recorded_at, source_id, confidence, description, geometry_geojson, review_status, reviewer_id, reviewed_at, evidence_json, metadata_json, created_at)
      VALUES (@id, @fieldId, 'field_visit', @eventDate, @recordedAt, @sourceId, @confidence, @description, NULL, 'verified', @reviewerId, @recordedAt, @evidence, @metadata, @createdAt)
    `).run({
      id: newId("EVT"), fieldId: alert.field_id, eventDate: now, recordedAt: now, sourceId: source?.id ?? "src-da-visit",
      confidence: source?.reliability_score ?? 0.9,
      description: `DA field visit resolved a "${alert.type.replace(/_/g, " ")}" alert: ${resolution_code.replace(/_/g, " ")}.${notes ? ` ${notes}` : ""}`,
      reviewerId: userId ?? null,
      evidence: JSON.stringify([{ type: "document", label: `Resolution: ${resolution_code.replace(/_/g, " ")}` }]),
      metadata: JSON.stringify({ alert_id: alert.id, alert_type: alert.type, resolution_code, notes: notes ?? null }),
      createdAt: now,
    });
  }

  writeAudit(db, {
    userId, action: `alert.${status}`, entityType: "alert", entityId: req.params.id,
    details: { resolution_code, notes },
  });

  const updated = db.prepare(`${ALERT_SELECT} WHERE a.id = @id`).get({ id: req.params.id });
  res.json(parseJsonRows([updated as any], ["context_json"])[0]);
});

export default router;
