// One page out to a file: Word, PDF, Markdown, web page or plain text, laid out with the page's
// own page setup (size, margins, header, footer, page numbers).

import { buildManuscript, DEFAULT_LAYOUT, FORMAT_INFO, pageOptions, pageSource, readLayout, type Format } from "@lumen/shared/compile";
import { plainText } from "@lumen/shared";
import { lumen } from "../db/client";
import { saveBytes } from "./files";
import { fileName, render } from "./render";

export type PageFormat = Extract<Format, "docx" | "pdf" | "md" | "html" | "txt">;

/** The page as file bytes (and a file name). */
export async function pageBytes(pageId: string, format: PageFormat): Promise<{ name: string; bytes: Uint8Array }> {
  const page = await lumen.getBlock(pageId);
  if (!page) throw new Error("That page is gone.");
  const blocks = await lumen.loadPageBlocks(pageId);
  const title = plainText(page.properties.title) || "Untitled";
  const layout = readLayout(page.format) ?? DEFAULT_LAYOUT;
  const m = buildManuscript(pageSource(page, blocks), pageOptions(title, lumen.account.current?.user.name ?? "", layout));
  return { name: `${fileName(title)}.${FORMAT_INFO[format].ext}`, bytes: await render(m, format) };
}

/** Asks where to save, then writes the page there. Resolves to the path, or null if cancelled. */
export async function exportPage(pageId: string, format: PageFormat): Promise<string | null> {
  const { name, bytes } = await pageBytes(pageId, format);
  const info = FORMAT_INFO[format];
  return saveBytes(name, bytes, { name: info.name, extensions: [info.ext] });
}
