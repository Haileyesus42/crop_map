import { Rng } from "./rng.js";
import { randomPersonName } from "./ethiopianNames.js";
import { KEBELES } from "./geo.js";
import { EVENT_TYPE_META } from "./refData.js";
import { CROPS } from "./cropData.js";
import type {
  AuditGen, ConflictGen, EventGen, FieldGen, ReviewGen, SeasonForFn, UserGen,
} from "./types.js";

const rng = new Rng(20260724);
const NOW = new Date("2026-02-01T12:00:00Z");
const TOTAL_REVIEW_QUEUE = 150;
const CEREALS = ["teff", "maize", "wheat", "barley", "finger_millet"];

const isoStamp = (d: Date) => d.toISOString();
const pad = (n: number, w: number) => String(n).padStart(w, "0");
const daysAfter = (d: Date, days: number) => {
  const r = new Date(d.getTime() + days * 86_400_000);
  return r > NOW ? NOW : r;
};
const titleCaseCrop = (c: string) => c.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());

// ---------------------------------------------------------------------------
// Review queue
// ---------------------------------------------------------------------------
function scoreBreakdown(score: number) {
  return {
    kebele_match: rng.bool(score > 0.6 ? 0.85 : 0.3),
    name_similarity: Number(rng.float(Math.max(0, score - 0.2), Math.min(1, score + 0.15)).toFixed(2)),
    area_similarity: Number(rng.float(Math.max(0, score - 0.25), Math.min(1, score + 0.1)).toFixed(2)),
    distance_m: Number(rng.float(5, 600).toFixed(1)),
  };
}

export function generateReviewQueue(fields: FieldGen[], daUsers: UserGen[], allReviewers: UserGen[]): ReviewGen[] {
  const reviewQueue: ReviewGen[] = [];
  const assignPool = daUsers.length ? daUsers : allReviewers;
  const reportSources = ["src-farmer-report", "src-coop-record"];
  const notes = [
    "Reported crop change for the current season.",
    "Requesting field boundary re-survey.",
    "New season planting reported by phone.",
    "Cooperative membership record update.",
  ];

  function pushReview(sourceId: string, sourceRecord: Record<string, unknown>, candidate: FieldGen | null) {
    const score = candidate ? Number(rng.float(0.35, 0.9).toFixed(2)) : Number(rng.float(0.1, 0.4).toFixed(2));
    const status = rng.weighted<string>([["pending", 60], ["approved", 20], ["rejected", 12], ["escalated", 8]]);
    const resolved = status !== "pending";
    const createdAt = rng.dateBetween(new Date("2023-06-01"), NOW);
    reviewQueue.push({
      id: `RQ-${pad(reviewQueue.length + 1, 4)}`, source_id: sourceId, source_record_json: JSON.stringify(sourceRecord),
      candidate_field_id: candidate?.id ?? null, match_score: score, score_breakdown_json: JSON.stringify(scoreBreakdown(score)),
      status, assigned_to: rng.bool(0.7) ? rng.pick(assignPool).id : null,
      priority: score < 0.5 ? "high" : score < 0.75 ? "medium" : "low",
      created_at: isoStamp(createdAt),
      resolved_at: resolved ? isoStamp(daysAfter(createdAt, rng.int(1, 30))) : null,
      resolution_notes: resolved ? "Reviewed against field records and kebele registry; matched to nearest candidate parcel." : null,
    });
  }

  while (reviewQueue.length < TOTAL_REVIEW_QUEUE) {
    const sourceId = rng.pick(reportSources);
    const candidate = rng.bool(0.8) ? rng.pick(fields) : null;
    const { name: reporterName } = randomPersonName(rng);
    pushReview(sourceId, {
      reporter_name: reporterName,
      kebele: candidate ? candidate.kebele : rng.pick(KEBELES).name,
      reported_crop: rng.pick(CROPS as unknown as string[]),
      parcel_reference: candidate?.parcel_number ?? `REF-${rng.int(10000, 99999)}`,
      note: rng.pick(notes),
    }, candidate);
  }
  return reviewQueue;
}

// ---------------------------------------------------------------------------
// Conflicts
// ---------------------------------------------------------------------------
export function generateConflicts(
  fields: FieldGen[],
  seasonFor: SeasonForFn,
  eventsByField: Map<string, EventGen[]>,
  events: EventGen[],
  mismatchFields: FieldGen[],
  mismatchOverrides: Map<string, { year: number; overrideCrop: string }>,
  allReviewers: UserGen[],
): ConflictGen[] {
  const conflicts: ConflictGen[] = [];

  function finalizeConflict(base: {
    field_id: string; conflict_type: string; priority: string;
    event_id_a: string | null; event_id_b: string | null; description: string; detected_at: Date;
  }) {
    const status = rng.weighted<string>([["open", 60], ["investigating", 15], ["resolved", 18], ["dismissed", 7]]);
    const resolved = status === "resolved" || status === "dismissed";
    conflicts.push({
      ...base, id: `CONF-${pad(conflicts.length + 1, 4)}`, status, detected_at: isoStamp(base.detected_at),
      resolved_at: resolved ? isoStamp(daysAfter(base.detected_at, rng.int(2, 60))) : null,
      resolved_by: resolved ? rng.pick(allReviewers).id : null,
      resolution_notes: resolved
        ? (status === "resolved" ? "Reconciled with field visit evidence and cooperative records." : "Reviewed and dismissed after field verification.")
        : null,
    });
  }

  // a) crop_mismatch — storyline fields first
  for (const f of mismatchFields) {
    const season = seasonFor(f.id, 2025)!;
    const override = mismatchOverrides.get(f.id)!;
    const plantingEvent = (eventsByField.get(f.id) ?? []).find((e) => e.event_type === "planting_recorded" && e.event_date.startsWith("2025"));
    finalizeConflict({
      field_id: f.id, conflict_type: "crop_mismatch",
      priority: rng.weighted([["high", 50], ["critical", 20], ["medium", 30]]),
      event_id_a: plantingEvent?.id ?? null, event_id_b: null,
      description: `Farmer/DA record for ${f.id}'s 2025 meher season reports ${titleCaseCrop(season.crop)}, but the satellite phenology signature is more consistent with ${titleCaseCrop(override.overrideCrop)}.`,
      detected_at: daysAfter(new Date("2025-09-15"), rng.int(0, 45)),
    });
  }

  // additional random crop_mismatch to reach ~30 total
  const mismatchIds = new Set(mismatchFields.map((f) => f.id));
  const extraMismatchTargets = rng.pickN(fields.filter((f) => !mismatchIds.has(f.id)), 23);
  for (const f of extraMismatchTargets) {
    const season = seasonFor(f.id, 2025) ?? seasonFor(f.id, 2024);
    if (!season || season.crop === "fallow") continue;
    const altPool = CEREALS.filter((c) => c !== season.crop);
    const alt = rng.pick(altPool);
    finalizeConflict({
      field_id: f.id, conflict_type: "crop_mismatch",
      priority: rng.weighted([["medium", 50], ["high", 35], ["low", 15]]),
      event_id_a: null, event_id_b: null,
      description: `Cooperative record for ${f.id} lists ${titleCaseCrop(season.crop)} for ${season.season_year}, conflicting with the DA-reported ${titleCaseCrop(alt)}.`,
      detected_at: rng.dateBetween(new Date(`${season.season_year}-01-01`), NOW),
    });
  }

  // b) boundary_mismatch
  const boundaryEvents = rng.shuffle(events.filter((e) => e.event_type === "boundary_corrected")).slice(0, 10);
  for (const ev of boundaryEvents) {
    const baseline = (eventsByField.get(ev.field_id) ?? []).find((e) => e.event_type === "field_registered");
    finalizeConflict({
      field_id: ev.field_id, conflict_type: "boundary_mismatch",
      priority: rng.weighted([["medium", 55], ["low", 30], ["high", 15]]),
      event_id_a: baseline?.id ?? ev.id, event_id_b: ev.id,
      description: `Corrected boundary for ${ev.field_id} deviates from the originally registered footprint beyond tolerance.`,
      detected_at: daysAfter(new Date(ev.recorded_at), rng.int(1, 20)),
    });
  }

  // c) duplicate_field
  const byKebele = new Map<string, FieldGen[]>();
  for (const f of fields) {
    const arr = byKebele.get(f.kebele) ?? [];
    arr.push(f);
    byKebele.set(f.kebele, arr);
  }
  let dupCount = 0;
  for (const [, arr] of byKebele) {
    if (dupCount >= 10) break;
    if (arr.length < 2) continue;
    const a = rng.pick(arr);
    const candidates = arr.filter((f) => f.id !== a.id && Math.abs(f.area_ha - a.area_ha) < a.area_ha * 0.12);
    if (!candidates.length) continue;
    const b = rng.pick(candidates);
    finalizeConflict({
      field_id: a.id, conflict_type: "duplicate_field", priority: "medium",
      event_id_a: (eventsByField.get(a.id) ?? [])[0]?.id ?? null,
      event_id_b: (eventsByField.get(b.id) ?? [])[0]?.id ?? null,
      description: `${a.id} and ${b.id} share near-identical location and plot size in ${a.kebele}; likely duplicate registration.`,
      detected_at: rng.dateBetween(new Date("2023-06-01"), NOW),
    });
    dupCount++;
  }

  // d) season_inconsistency
  const multiEventFields = fields.filter((f) => (eventsByField.get(f.id)?.length ?? 0) >= 3);
  const seasonIncTargets = rng.pickN(multiEventFields, 10);
  for (const f of seasonIncTargets) {
    const evs = eventsByField.get(f.id)!;
    const [a, b] = rng.pickN(evs, 2);
    finalizeConflict({
      field_id: f.id, conflict_type: "season_inconsistency",
      priority: rng.weighted([["low", 55], ["medium", 45]]),
      event_id_a: a.id, event_id_b: b.id,
      description: `Recorded ordering of "${EVENT_TYPE_META[a.event_type]?.label ?? a.event_type}" (${a.event_date}) and "${EVENT_TYPE_META[b.event_type]?.label ?? b.event_type}" (${b.event_date}) on ${f.id} requires reconciliation.`,
      detected_at: daysAfter(new Date(Math.max(new Date(a.recorded_at).getTime(), new Date(b.recorded_at).getTime())), rng.int(1, 20)),
    });
  }

  return conflicts;
}

// ---------------------------------------------------------------------------
// Audit log
// ---------------------------------------------------------------------------
export function generateAuditLog(conflicts: ConflictGen[], reviewQueue: ReviewGen[], users: UserGen[], fields: FieldGen[]): AuditGen[] {
  const auditLog: AuditGen[] = [];
  const add = (userId: string | null, action: string, entityType: string, entityId: string, details: Record<string, unknown>, at: string) => {
    auditLog.push({ id: `AUD-${pad(auditLog.length + 1, 5)}`, user_id: userId, action, entity_type: entityType, entity_id: entityId, details_json: JSON.stringify(details), created_at: at });
  };

  for (const c of conflicts) {
    if (c.status === "resolved" || c.status === "dismissed") {
      add(c.resolved_by, c.status === "resolved" ? "conflict.resolve" : "conflict.dismiss", "conflict", c.id, { conflict_type: c.conflict_type }, c.resolved_at!);
    }
  }
  for (const r of reviewQueue) {
    if (r.status !== "pending") {
      const actionMap: Record<string, string> = { approved: "review.approve", rejected: "review.reject", escalated: "review.escalate" };
      add(r.assigned_to, actionMap[r.status] ?? "review.update", "review_queue", r.id, { match_score: r.match_score }, r.resolved_at ?? r.created_at);
    }
  }
  const extraActions: [string, string][] = [["user.login", "user"], ["field.view", "field"], ["report.export", "report"]];
  for (let i = 0; i < 100; i++) {
    const [action, entityType] = rng.pick(extraActions);
    const user = rng.pick(users);
    const entityId = entityType === "field" ? rng.pick(fields).id : entityType === "user" ? user.id : `RPT-${rng.int(1000, 9999)}`;
    add(user.id, action, entityType, entityId, {}, isoStamp(rng.dateBetween(new Date("2023-06-01"), NOW)));
  }
  return auditLog;
}
