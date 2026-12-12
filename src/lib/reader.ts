// Reading: any part of the app can ask for a document to be read (the Shell takes it to the
// Reading section), and the Reader gets the page's words as HTML from here.

import { BlockNoteEditor, type PartialBlock } from "@blocknote/core";
import { editorDoc } from "@lumen/shared/client";
import { lumenSchema } from "@lumen/shared/editor/blocknote";
import { lumen } from "../db/client";

const listeners = new Set<(id: string) => void>();

/** Opens a page to read, in the Reading section. */
export function openReader(pageId: string) {
  for (const l of listeners) l(pageId);
}

/** Hears every `openReader` (the Shell, which goes to the Reading section). */
export function onOpenReader(listener: (pageId: string) => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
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
