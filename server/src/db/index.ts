import { openDb } from "./connection.js";

export const db = openDb();

const check = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='fields'").get();
if (!check) {
  console.warn("\n[warn] Database has no tables yet. Run `npm run seed` (from the server workspace) before starting the API.\n");
}
