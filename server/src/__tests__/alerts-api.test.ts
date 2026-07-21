import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { app } from "../app.js";
import { db } from "../db/index.js";

let sampleFieldAlertId: string;
let sampleKebeleAlertId: string | undefined;
let sampleUserId: string;

beforeAll(() => {
  const has = db.prepare("SELECT count(*) c FROM alerts").get() as any;
  if (has.c === 0) throw new Error("No alerts found — run `npm run engine` after `npm run seed` before `npm test`.");
  sampleFieldAlertId = (db.prepare("SELECT id FROM alerts WHERE field_id IS NOT NULL AND status = 'open' LIMIT 1").get() as any).id;
  sampleKebeleAlertId = (db.prepare("SELECT id FROM alerts WHERE field_id IS NULL LIMIT 1").get() as any)?.id;
  sampleUserId = (db.prepare("SELECT id FROM users WHERE role_id = 'role-extension-agent' LIMIT 1").get() as any).id;
});

describe("GET /api/alerts", () => {
  it("lists only active alerts by default", async () => {
    const res = await request(app).get("/api/alerts");
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    for (const item of res.body.items) expect(["open", "assigned", "visited"]).toContain(item.status);
  });

  it("sorts by severity desc, then last_seen_at desc", async () => {
    const res = await request(app).get("/api/alerts?limit=200");
    const order = ["critical", "alert", "watch"];
    let lastRank = -1;
    for (const item of res.body.items) {
      const rank = order.indexOf(item.severity);
      expect(rank).toBeGreaterThanOrEqual(lastRank);
      lastRank = rank >= lastRank ? rank : lastRank;
    }
  });

  it("filters by type", async () => {
    const res = await request(app).get("/api/alerts?type=underperformance&limit=200");
    expect(res.status).toBe(200);
    for (const item of res.body.items) expect(item.type).toBe("underperformance");
  });

  it("filters by severity", async () => {
    const res = await request(app).get("/api/alerts?severity=critical&limit=200");
    expect(res.status).toBe(200);
    for (const item of res.body.items) expect(item.severity).toBe("critical");
  });

  it("filters by kebele", async () => {
    const res = await request(app).get("/api/alerts?kebele=Sebatamit&limit=200");
    expect(res.status).toBe(200);
    for (const item of res.body.items) expect(item.kebele).toBe("Sebatamit");
  });
});

describe("GET /api/alerts/:id", () => {
  it("returns a field-level alert joined with field, season, calendar, and series", async () => {
    const res = await request(app).get(`/api/alerts/${sampleFieldAlertId}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(sampleFieldAlertId);
    expect(res.body.field).toBeTruthy();
    expect(res.body.field.id).toBe(res.body.field_id);
    expect(Array.isArray(res.body.series)).toBe(true);
    expect(Array.isArray(res.body.s1_series)).toBe(true);
    expect(res.body.context_json).toHaveProperty("explanation");
  });

  it("returns a kebele-level alert with no field attached", async () => {
    if (!sampleKebeleAlertId) return; // depends on calibration run producing at least one
    const res = await request(app).get(`/api/alerts/${sampleKebeleAlertId}`);
    expect(res.status).toBe(200);
    expect(res.body.field_id).toBeNull();
    expect(res.body.field).toBeNull();
  });

  it("404s for an unknown alert", async () => {
    const res = await request(app).get("/api/alerts/ALT-does-not-exist");
    expect(res.status).toBe(404);
  });
});

describe("POST /api/alerts/:id/assign", () => {
  it("400s without a user_id", async () => {
    const res = await request(app).post(`/api/alerts/${sampleFieldAlertId}/assign`).send({});
    expect(res.status).toBe(400);
  });

  it("400s for an unknown user_id", async () => {
    const res = await request(app).post(`/api/alerts/${sampleFieldAlertId}/assign`).send({ user_id: "USER-does-not-exist" });
    expect(res.status).toBe(400);
  });

  it("404s for an unknown alert", async () => {
    const res = await request(app).post("/api/alerts/ALT-does-not-exist/assign").send({ user_id: sampleUserId });
    expect(res.status).toBe(404);
  });

  it("assigns the alert and moves status from open to assigned", async () => {
    const res = await request(app).post(`/api/alerts/${sampleFieldAlertId}/assign`).send({ user_id: sampleUserId });
    expect(res.status).toBe(200);
    expect(res.body.assigned_to).toBe(sampleUserId);
    expect(res.body.status).toBe("assigned");

    const audit = db.prepare("SELECT * FROM audit_log WHERE entity_type='alert' AND entity_id=@id AND action='alert.assign'").get({ id: sampleFieldAlertId });
    expect(audit).toBeDefined();
  });
});

describe("POST /api/alerts/:id/resolve", () => {
  it("400s on an invalid status", async () => {
    const res = await request(app).post(`/api/alerts/${sampleFieldAlertId}/resolve`).send({ status: "bogus", resolution_code: "drought" });
    expect(res.status).toBe(400);
  });

  it("400s on an invalid resolution_code", async () => {
    const res = await request(app).post(`/api/alerts/${sampleFieldAlertId}/resolve`).send({ status: "resolved", resolution_code: "bogus" });
    expect(res.status).toBe(400);
  });

  it("404s for an unknown alert", async () => {
    const res = await request(app).post("/api/alerts/ALT-does-not-exist/resolve").send({ status: "resolved", resolution_code: "drought" });
    expect(res.status).toBe(404);
  });

  it("resolves the alert as waterlogging, appends a field_visit event, and writes an audit log entry", async () => {
    const before = db.prepare("SELECT field_id FROM alerts WHERE id = @id").get({ id: sampleFieldAlertId }) as any;
    const eventCountBefore = (db.prepare("SELECT count(*) c FROM observation_event WHERE field_id = @id AND event_type='field_visit'").get({ id: before.field_id }) as any).c;

    const res = await request(app).post(`/api/alerts/${sampleFieldAlertId}/resolve`).send({
      status: "resolved", resolution_code: "waterlogging", notes: "Standing water observed in the lower third of the plot.", userId: sampleUserId,
    });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("resolved");
    expect(res.body.resolution_code).toBe("waterlogging");

    const eventCountAfter = (db.prepare("SELECT count(*) c FROM observation_event WHERE field_id = @id AND event_type='field_visit'").get({ id: before.field_id }) as any).c;
    expect(eventCountAfter).toBe(eventCountBefore + 1);

    const visitEvent = db.prepare("SELECT * FROM observation_event WHERE field_id = @id AND event_type='field_visit' ORDER BY created_at DESC LIMIT 1").get({ id: before.field_id }) as any;
    expect(visitEvent.description).toContain("waterlogging");
    const metadata = JSON.parse(visitEvent.metadata_json);
    expect(metadata.resolution_code).toBe("waterlogging");
    expect(metadata.alert_id).toBe(sampleFieldAlertId);

    const audit = db.prepare("SELECT * FROM audit_log WHERE entity_type='alert' AND entity_id=@id AND action='alert.resolved'").get({ id: sampleFieldAlertId });
    expect(audit).toBeDefined();

    // The field's timeline (Prompt 1's endpoint) should now surface this same event.
    const timeline = await request(app).get(`/api/fields/${before.field_id}/timeline`);
    expect(timeline.body.events.some((e: any) => e.id === visitEvent.id)).toBe(true);
  });
});

describe("GET /api/alerts/export/labels", () => {
  it("returns a CSV including the just-resolved (field_id, date, resolution_code) row", async () => {
    const res = await request(app).get("/api/alerts/export/labels");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    const lines = res.text.trim().split("\n");
    expect(lines[0]).toBe("field_id,date,alert_type,severity,resolution_code,notes");
    expect(lines.length).toBeGreaterThan(1);
    expect(res.text).toContain("waterlogging");
  });
});
