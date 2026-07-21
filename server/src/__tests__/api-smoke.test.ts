import { describe, it, expect, beforeAll } from "vitest";
import request from "supertest";
import { app } from "../app.js";
import { db } from "../db/index.js";

let sampleFieldId: string;
let sampleEventId: string;
let sampleReviewId: string;
let sampleConflictId: string;

beforeAll(() => {
  sampleFieldId = (db.prepare("SELECT id FROM fields LIMIT 1").get() as any).id;
  sampleEventId = (db.prepare("SELECT id FROM observation_event LIMIT 1").get() as any).id;
  sampleReviewId = (db.prepare("SELECT id FROM review_queue WHERE status = 'pending' LIMIT 1").get() as any)?.id
    ?? (db.prepare("SELECT id FROM review_queue LIMIT 1").get() as any).id;
  sampleConflictId = (db.prepare("SELECT id FROM conflicts WHERE status = 'open' LIMIT 1").get() as any)?.id
    ?? (db.prepare("SELECT id FROM conflicts LIMIT 1").get() as any).id;
});

describe("GET /api/health", () => {
  it("reports ok", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });
});

describe("GET /api/fields", () => {
  it("lists fields with pagination envelope", async () => {
    const res = await request(app).get("/api/fields?limit=5");
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty("items");
    expect(res.body).toHaveProperty("total");
    expect(res.body.items.length).toBeLessThanOrEqual(5);
  });

  it("filters by kebele", async () => {
    const res = await request(app).get("/api/fields?kebele=Sebatamit&limit=100");
    expect(res.status).toBe(200);
    for (const f of res.body.items) expect(f.kebele).toBe("Sebatamit");
  });

  it("lists kebeles", async () => {
    const res = await request(app).get("/api/fields/meta/kebeles");
    expect(res.status).toBe(200);
    expect(res.body.kebeles.length).toBe(10);
  });

  it("gets a field by id with seasons and recent events", async () => {
    const res = await request(app).get(`/api/fields/${sampleFieldId}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(sampleFieldId);
    expect(Array.isArray(res.body.seasons)).toBe(true);
    expect(Array.isArray(res.body.recent_events)).toBe(true);
  });

  it("404s for an unknown field id", async () => {
    const res = await request(app).get("/api/fields/FLD-999999");
    expect(res.status).toBe(404);
  });

  it("returns a field's timeline", async () => {
    const res = await request(app).get(`/api/fields/${sampleFieldId}/timeline`);
    expect(res.status).toBe(200);
    expect(res.body.field_id).toBe(sampleFieldId);
    expect(Array.isArray(res.body.events)).toBe(true);
  });

  it("404s for timeline of an unknown field", async () => {
    const res = await request(app).get("/api/fields/FLD-999999/timeline");
    expect(res.status).toBe(404);
  });

  it("returns a field's NDVI series with calendar context", async () => {
    const res = await request(app).get(`/api/fields/${sampleFieldId}/series?index=ndvi&years=2023,2024,2025`);
    expect(res.status).toBe(200);
    expect(res.body.index).toBe("ndvi");
    expect(Array.isArray(res.body.points)).toBe(true);
    expect(Array.isArray(res.body.s1_points)).toBe(true);
    expect(Array.isArray(res.body.calendar)).toBe(true);
  });

  it("400s for an invalid series index", async () => {
    const res = await request(app).get(`/api/fields/${sampleFieldId}/series?index=bogus`);
    expect(res.status).toBe(400);
  });
});

describe("GET /api/search", () => {
  it("finds a field by id", async () => {
    const res = await request(app).get(`/api/search?q=${sampleFieldId}`);
    expect(res.status).toBe(200);
    expect(res.body.mode).toBe("id");
    expect(res.body.results[0].id).toBe(sampleFieldId);
  });

  it("returns empty results with no query", async () => {
    const res = await request(app).get("/api/search");
    expect(res.status).toBe(200);
    expect(res.body.results).toEqual([]);
  });

  it("400s for nearby mode without lat/lng", async () => {
    const res = await request(app).get("/api/search?mode=nearby");
    expect(res.status).toBe(400);
  });

  it("finds fields near a coordinate", async () => {
    const field = db.prepare("SELECT centroid_lat, centroid_lng FROM fields LIMIT 1").get() as any;
    const res = await request(app).get(`/api/search?mode=nearby&lat=${field.centroid_lat}&lng=${field.centroid_lng}&radius=2000`);
    expect(res.status).toBe(200);
    expect(res.body.results.length).toBeGreaterThan(0);
  });
});

describe("GET /api/map/*", () => {
  it("returns field polygons with condition", async () => {
    const res = await request(app).get("/api/map/fields");
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeGreaterThan(0);
    expect(["good", "watch", "stress", "no_data"]).toContain(res.body.items[0].condition);
  });

  it("returns open alerts (populated once `npm run engine` has run)", async () => {
    const res = await request(app).get("/api/map/alerts");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.items)).toBe(true);
    expect(res.body.items.length).toBeGreaterThan(0);
    expect(res.body.items[0]).toHaveProperty("severity");
    expect(res.body.items[0]).toHaveProperty("explanation");
  });

  it("returns flood-affected fields", async () => {
    const res = await request(app).get("/api/map/flood");
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBe(6);
  });
});

describe("GET /api/dashboard/summary", () => {
  it("returns KPI totals", async () => {
    const res = await request(app).get("/api/dashboard/summary");
    expect(res.status).toBe(200);
    expect(res.body.totals.total_fields).toBe(800);
    expect(Array.isArray(res.body.crop_distribution)).toBe(true);
  });
});

describe("GET /api/analytics/*", () => {
  it("crop-distribution", async () => {
    const res = await request(app).get("/api/analytics/crop-distribution");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.current)).toBe(true);
  });
  it("kebele-comparison", async () => {
    const res = await request(app).get("/api/analytics/kebele-comparison");
    expect(res.status).toBe(200);
    expect(res.body.kebeles.length).toBe(10);
  });
  it("condition-trends", async () => {
    const res = await request(app).get("/api/analytics/condition-trends");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.monthly)).toBe(true);
  });
  it("season-progress", async () => {
    const res = await request(app).get("/api/analytics/season-progress?year=2025");
    expect(res.status).toBe(200);
    expect(res.body.season_year).toBe(2025);
  });
});

describe("GET /api/events", () => {
  it("recent events", async () => {
    const res = await request(app).get("/api/events/recent?limit=5");
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBeLessThanOrEqual(5);
  });
  it("gets an event by id", async () => {
    const res = await request(app).get(`/api/events/${sampleEventId}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(sampleEventId);
  });
  it("404s for an unknown event", async () => {
    const res = await request(app).get("/api/events/EVT-999999");
    expect(res.status).toBe(404);
  });
});

describe("GET/POST /api/review-queue", () => {
  it("lists items", async () => {
    const res = await request(app).get("/api/review-queue?limit=10");
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(150);
  });
  it("gets an item by id", async () => {
    const res = await request(app).get(`/api/review-queue/${sampleReviewId}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(sampleReviewId);
  });
  it("404s for an unknown item", async () => {
    const res = await request(app).get("/api/review-queue/RQ-9999");
    expect(res.status).toBe(404);
  });
  it("400s on an invalid resolve action", async () => {
    const res = await request(app).post(`/api/review-queue/${sampleReviewId}/resolve`).send({ action: "not-a-real-action" });
    expect(res.status).toBe(400);
  });
  it("resolves an item and writes an audit log entry", async () => {
    const res = await request(app).post(`/api/review-queue/${sampleReviewId}/resolve`).send({ action: "approve", notes: "looks right", userId: "USER-001" });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("approved");
    const audit = db.prepare("SELECT * FROM audit_log WHERE entity_type='review_queue' AND entity_id=@id ORDER BY created_at DESC LIMIT 1").get({ id: sampleReviewId });
    expect(audit).toBeDefined();
  });
});

describe("GET/POST /api/conflicts", () => {
  it("lists conflicts", async () => {
    const res = await request(app).get("/api/conflicts?limit=10");
    expect(res.status).toBe(200);
    expect(res.body.total).toBeGreaterThan(0);
  });
  it("gets a conflict by id", async () => {
    const res = await request(app).get(`/api/conflicts/${sampleConflictId}`);
    expect(res.status).toBe(200);
    expect(res.body.id).toBe(sampleConflictId);
  });
  it("404s for an unknown conflict", async () => {
    const res = await request(app).get("/api/conflicts/CONF-9999");
    expect(res.status).toBe(404);
  });
  it("400s on an invalid resolve status", async () => {
    const res = await request(app).post(`/api/conflicts/${sampleConflictId}/resolve`).send({ status: "not-a-status" });
    expect(res.status).toBe(400);
  });
  it("resolves a conflict and writes an audit log entry", async () => {
    const res = await request(app).post(`/api/conflicts/${sampleConflictId}/resolve`).send({ status: "resolved", resolution_notes: "verified in field", resolved_by: "USER-001" });
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("resolved");
    const audit = db.prepare("SELECT * FROM audit_log WHERE entity_type='conflict' AND entity_id=@id ORDER BY created_at DESC LIMIT 1").get({ id: sampleConflictId });
    expect(audit).toBeDefined();
  });
});

describe("GET /api/reports/*", () => {
  it("field-history requires fieldId", async () => {
    const res = await request(app).get("/api/reports/field-history");
    expect(res.status).toBe(400);
  });
  it("field-history 404s for an unknown field", async () => {
    const res = await request(app).get("/api/reports/field-history?fieldId=FLD-999999");
    expect(res.status).toBe(404);
  });
  it("field-history returns seasons and events", async () => {
    const res = await request(app).get(`/api/reports/field-history?fieldId=${sampleFieldId}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.seasons)).toBe(true);
  });
  it("kebele-season", async () => {
    const res = await request(app).get("/api/reports/kebele-season?kebele=Sebatamit&year=2025");
    expect(res.status).toBe(200);
    expect(res.body.kebele).toBe("Sebatamit");
  });
  it("land-conversion", async () => {
    const res = await request(app).get("/api/reports/land-conversion");
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(4);
  });
  it("flood-damage", async () => {
    const res = await request(app).get("/api/reports/flood-damage");
    expect(res.status).toBe(200);
    expect(res.body.count).toBe(6);
  });
});

describe("GET /api/admin/*", () => {
  it("users", async () => {
    const res = await request(app).get("/api/admin/users");
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBe(15);
  });
  it("roles", async () => {
    const res = await request(app).get("/api/admin/roles");
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBe(4);
  });
  it("organizations", async () => {
    const res = await request(app).get("/api/admin/organizations");
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBe(5);
  });
  it("sources", async () => {
    const res = await request(app).get("/api/admin/sources");
    expect(res.status).toBe(200);
    expect(res.body.items.length).toBe(8);
  });
  it("audit-log", async () => {
    const res = await request(app).get("/api/admin/audit-log?limit=5");
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.items)).toBe(true);
  });
  it("system-health", async () => {
    const res = await request(app).get("/api/admin/system-health");
    expect(res.status).toBe(200);
    expect(res.body.table_counts.fields).toBe(800);
  });
});

describe("unknown routes", () => {
  it("404s", async () => {
    const res = await request(app).get("/api/not-a-real-route");
    expect(res.status).toBe(404);
  });
});
