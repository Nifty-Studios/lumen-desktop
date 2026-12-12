// Reading mode: any part of the app can ask for a document to be read full screen (the Shell
// shows the Reader), and the Reader gets the page's words as HTML from here.

import { useEffect, useState } from "react";
import { BlockNoteEditor, type PartialBlock } from "@blocknote/core";
import { editorDoc } from "@lumen/shared/client";
import { lumenSchema } from "@lumen/shared/editor/blocknote";
import { lumen } from "../db/client";

let target: string | null = null;
const listeners = new Set<(id: string | null) => void>();

/** Opens a page in reading mode (null closes it). */
export function openReader(pageId: string | null) {
  target = pageId;
  for (const l of listeners) l(pageId);
}

/** The page being read, if any. */
export function useReaderTarget(): string | null {
  const [id, setId] = useState(target);
  useEffect(() => {
    listeners.add(setId);
    return () => void listeners.delete(setId);
  }, []);
  return id;
}

let html: BlockNoteEditor<any, any, any> | undefined;

/** A page's words as HTML (headings, lists, pictures, tables, styles), for reading. */
export async function pageHtml(pageId: string): Promise<string> {
  const page = await lumen.getBlock(pageId);
  if (!page) return "";
  const blocks = await lumen.loadPageBlocks(pageId);
  const doc = editorDoc(page, blocks) as PartialBlock<any, any, any>[];
  // A headless editor with Lumen's schema, kept for the next document.
  html ??= BlockNoteEditor.create({ schema: lumenSchema });
  if (!doc.length) return "";
  return await html.blocksToHTMLLossy(doc as never);
}
