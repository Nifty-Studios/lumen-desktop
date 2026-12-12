// Files opened with Lumen from Windows ("Open with", or a double click once it's the chosen app):
// src-tauri/src/opened.rs keeps their paths until the webview takes them, at start and whenever a
// second launch hands more over.

import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

export interface OpenedFile {
  name: string;
  bytes: Uint8Array;
}

/** The files waiting to be opened, read from disk (each is given once). */
export async function takeOpened(): Promise<OpenedFile[]> {
  const paths = await invoke<string[]>("opened_take").catch(() => [] as string[]);
  const files: OpenedFile[] = [];
  for (const path of paths) {
    const data = await invoke<ArrayBuffer>("opened_read", { path });
    files.push({ name: path.split(/[\\/]/).pop() ?? path, bytes: new Uint8Array(data) });
  }
  return files;
}

/** Calls back whenever files are handed over to the running Lumen. */
export function onOpened(callback: () => void): () => void {
  let off: (() => void) | undefined;
  let gone = false;
  void listen("files-opened", callback).then((un) => (gone ? un() : (off = un)));
  return () => {
    gone = true;
    off?.();
  };
}
