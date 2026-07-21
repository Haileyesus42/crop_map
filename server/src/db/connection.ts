import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.resolve(__dirname, "../../data");
const DB_PATH = path.join(DATA_DIR, "crop_map.sqlite");
const SCHEMA_PATH = path.resolve(__dirname, "schema.sql");

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export function openDb(): Database.Database {
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  return db;
}

export function resetSchema(db: Database.Database): void {
  const schema = fs.readFileSync(SCHEMA_PATH, "utf-8");
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
    .all() as { name: string }[];
  db.pragma("foreign_keys = OFF");
  for (const { name } of tables) {
    db.exec(`DROP TABLE IF EXISTS "${name}";`);
  }
  db.pragma("foreign_keys = ON");
  db.exec(schema);
}

export { DB_PATH, DATA_DIR };
