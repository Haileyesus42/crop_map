import type Database from "better-sqlite3";
import { newId } from "./helpers.js";

export interface AuditEntry {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  details?: Record<string, unknown>;
}

// TODO(auth): actor must come from the authenticated session, never the
// request body, once real auth exists.
export function writeAudit(db: Database.Database, entry: AuditEntry): void {
  db.prepare(`
    INSERT INTO audit_log (id, user_id, action, entity_type, entity_id, details_json, created_at)
    VALUES (@id, @userId, @action, @entityType, @entityId, @details, @createdAt)
  `).run({
    id: newId("AUD"),
    userId: entry.userId ?? "anonymous",
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    details: JSON.stringify(entry.details ?? {}),
    createdAt: new Date().toISOString(),
  });
}
