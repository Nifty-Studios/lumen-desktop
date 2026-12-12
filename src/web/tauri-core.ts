// The web build's stand-in for "@tauri-apps/api/core" (vite.config.ts aliases it in `--mode web`).
// Each native command the app calls (src-tauri/src/*.rs) gets a browser version here.

import { loadSpellchecker, type Spellchecker, type SpellingVariant } from "@lumen/shared/spell";

let next = 0;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();
const worker = new Worker(new URL("./db.worker.ts", import.meta.url), { type: "module" });
worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
  const p = pending.get(e.data.id);
  if (!p) return;
  pending.delete(e.data.id);
  if (e.data.error !== undefined) p.reject(new Error(e.data.error));
  else p.resolve(e.data.result);
};
function ask<T>(msg: Record<string, unknown>): Promise<T> {
  const id = ++next;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
    worker.postMessage({ id, ...msg });
  });
}

/** Whether the notes are kept between visits (false in private windows or a second tab). */
export const storageStatus = () => ask<{ persistent: boolean }>({ op: "status" });

// ---------- files: IndexedDB, keyed by file id ----------
const idb = new Promise<IDBDatabase>((resolve, reject) => {
  const open = indexedDB.open("lumen-files", 1);
  open.onupgradeneeded = () => open.result.createObjectStore("files");
  open.onsuccess = () => resolve(open.result);
  open.onerror = () => reject(open.error);
});
async function store<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await idb;
  return new Promise<T>((resolve, reject) => {
    const req = fn(db.transaction("files", mode).objectStore("files"));
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

// ---------- spelling: the same dictionaries the phone uses ----------
const spellers = new Map<SpellingVariant, Promise<Spellchecker>>();
let personal: string[] = [];
function speller(variant: SpellingVariant) {
  let s = spellers.get(variant);
  if (!s) {
    s = loadSpellchecker(variant).then((sp) => (sp.setPersonal(personal), sp));
    spellers.set(variant, s);
  }
  return s;
}

function download(bytes: BlobPart, name: string) {
  const url = URL.createObjectURL(new Blob([bytes]));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

type Args = Record<string, unknown> | ArrayBuffer | Uint8Array | undefined;
interface Options {
  headers?: Record<string, string>;
}

export async function invoke<T>(cmd: string, args?: Args, options?: Options): Promise<T> {
  const a = (args ?? {}) as Record<string, unknown>;
  switch (cmd) {
    case "db_query":
      return ask<T>({ op: "query", query: { sql: a.sql, params: a.params, method: a.method } });
    case "db_batch":
      return ask<T>({ op: "batch", queries: a.queries });
    case "boot_take":
      return [] as T; // no prefetch: the worker opens the database while the page loads
    case "boot_plan":
      return undefined as T;
    case "file_put":
      await store("readwrite", (s) => s.put(args instanceof Uint8Array ? args : new Uint8Array(args as ArrayBuffer), options?.headers?.["x-id"] ?? ""));
      return undefined as T;
    case "file_get": {
      const bytes = await store<Uint8Array | undefined>("readonly", (s) => s.get(a.id as string));
      return (bytes ? bytes.slice().buffer : new ArrayBuffer(0)) as T;
    }
    case "save_file":
      download(args as BlobPart, decodeURIComponent(options?.headers?.["x-path"] ?? "Lumen export"));
      return undefined as T;
    case "spell_warm":
      void speller(a.variant as SpellingVariant);
      return undefined as T;
    case "spell_personal":
      personal = (a.words as string[]) ?? [];
      for (const s of spellers.values()) void s.then((sp) => sp.setPersonal(personal));
      return undefined as T;
    case "spell_check": {
      const sp = await speller(a.variant as SpellingVariant);
      return sp.misspelled(a.words as string[]) as T;
    }
    case "spell_suggest": {
      const sp = await speller(a.variant as SpellingVariant);
      return sp.suggest(a.word as string, (a.max as number) ?? 6) as T;
    }
    case "opened_take":
      return [] as T; // files opened with Lumen from the system: only the installed app
    case "schedule_reminders":
      return 0 as T; // browsers can't wake a closed tab: reminders show while Lumen is open
    case "device_location":
      return new Promise<T>((resolve, reject) =>
        navigator.geolocation.getCurrentPosition(
          (p) => resolve({ lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy } as T),
          (e) => reject(new Error(e.message)),
          { maximumAge: 30 * 60_000, timeout: 15_000 },
        ),
      );
    default:
      throw new Error(`"${cmd}" isn't available in the browser`);
  }
}

// A second tab can't open the saved notes (the browser gives the database to one tab), so it
// runs in memory. Say so plainly instead of letting someone write notes that vanish.
void storageStatus().then(({ persistent }) => {
  if (persistent) return;
  const note = document.createElement("div");
  note.setAttribute("role", "alert");
  note.textContent = "Lumen is open in another tab, or this browser can't keep files. Changes here won't be saved: close this tab and use the other one.";
  Object.assign(note.style, {
    position: "fixed", left: "50%", bottom: "16px", transform: "translateX(-50%)", zIndex: "9999", maxWidth: "560px",
    padding: "10px 16px", borderRadius: "14px", font: "13px/1.4 system-ui, sans-serif", color: "#fff",
    background: "rgba(150, 40, 30, 0.88)", backdropFilter: "blur(12px)", boxShadow: "0 10px 30px -12px rgba(0,0,0,.5)",
  });
  document.body.append(note);
});
