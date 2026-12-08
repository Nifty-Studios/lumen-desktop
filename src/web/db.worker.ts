// Lumen's database in the browser: SQLite compiled to WebAssembly, kept in the origin private
// file system through the "opfs-sahpool" VFS (works without cross-origin isolation headers).
// It answers exactly like src-tauri/src/db.rs: rows as arrays, "get" = first row or null,
// "run" = [], and a batch is one transaction.

import sqlite3InitModule from "@sqlite.org/sqlite-wasm";

interface Query {
  sql: string;
  params?: unknown[];
  method?: string;
}
type Request = { id: number; op: "query"; query: Query } | { id: number; op: "batch"; queries: Query[] };

type Db = {
  exec(opts: { sql: string; bind?: unknown[]; rowMode: "array"; returnValue: "resultRows" }): unknown[][];
  exec(sql: string): unknown;
};

/** Like db.rs to_sql: booleans become 0/1, arrays and objects their JSON text. */
const bindValue = (v: unknown) =>
  v === undefined || v === null ? null : typeof v === "boolean" ? (v ? 1 : 0) : typeof v === "object" ? JSON.stringify(v) : v;

/** Like db.rs to_json: blobs come back as arrays of bytes. */
const cell = (v: unknown) => (v instanceof Uint8Array ? Array.from(v) : typeof v === "bigint" ? Number(v) : v);

function run(db: Db, q: Query): unknown {
  const rows = db.exec({ sql: q.sql, bind: (q.params ?? []).map(bindValue), rowMode: "array", returnValue: "resultRows" }).map((r) => r.map(cell));
  if (q.method === "run") return [];
  if (q.method === "get") return rows[0] ?? null;
  return rows;
}

const ready: Promise<{ db: Db; persistent: boolean }> = (async () => {
  const sqlite3 = await sqlite3InitModule();
  try {
    const pool = await sqlite3.installOpfsSAHPoolVfs({ name: "lumen-pool", clearOnInit: false });
    const db = new pool.OpfsSAHPoolDb("/lumen.db") as unknown as Db;
    db.exec("PRAGMA foreign_keys = ON; PRAGMA temp_store = MEMORY; PRAGMA cache_size = -16000;");
    return { db, persistent: true };
  } catch (e) {
    // No OPFS (old browser, private window) or another tab holds the database.
    console.warn("[lumen] persistent storage unavailable, using memory:", e);
    const db = new sqlite3.oo1.DB(":memory:", "c") as unknown as Db;
    db.exec("PRAGMA foreign_keys = ON;");
    return { db, persistent: false };
  }
})();

self.onmessage = async (e: MessageEvent<Request | { id: number; op: "status" }>) => {
  const msg = e.data;
  try {
    const { db, persistent } = await ready;
    if (msg.op === "status") return postMessage({ id: msg.id, result: { persistent } });
    if (msg.op === "query") return postMessage({ id: msg.id, result: run(db, msg.query) });
    db.exec("BEGIN");
    try {
      const results = msg.queries.map((q) => {
        try {
          return run(db, q);
        } catch (err) {
          throw new Error(`${(err as Error).message} in: ${q.sql}`);
        }
      });
      db.exec("COMMIT");
      postMessage({ id: msg.id, result: results });
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  } catch (err) {
    postMessage({ id: msg.id, error: (err as Error).message ?? String(err) });
  }
};
