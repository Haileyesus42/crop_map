import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";

// Collision-proof id generation for new rows. Date.now()-based ids collide when
// two writes land in the same millisecond (realistic under concurrent requests).
export function newId(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}

export function parseJsonFields<T extends Record<string, any>>(row: T, fields: string[]): T {
  const out: Record<string, any> = { ...row };
  for (const f of fields) {
    if (typeof out[f] === "string") {
      try {
        out[f] = JSON.parse(out[f]);
      } catch {
        // leave as-is if not valid JSON
      }
    }
  }
  return out as T;
}

export function parseJsonRows<T extends Record<string, any>>(rows: T[], fields: string[]): T[] {
  return rows.map((r) => parseJsonFields(r, fields));
}

export function paginate(query: Record<string, any>, defaultLimit = 25, maxLimit = 200) {
  const page = Math.max(1, parseInt(query.page as string, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit as string, 10) || defaultLimit));
  const offset = (page - 1) * limit;
  return { page, limit, offset };
}
