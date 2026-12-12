// Opening Word and PDF files in Lumen.
//
// A Word file becomes a page: mammoth (BSD-2) turns the .docx into HTML, BlockNote reads that
// into blocks (headings, lists, tables, images, bold/italic, links), and the page is shown as
// paper so it feels like the document. The original .docx is kept with the page.
//
// An ePub book becomes a page the same way: its chapters in reading order (from the package's
// spine), pictures embedded, shown as paper; the original .epub is kept with the page.
//
// A PDF becomes a page that shows the PDF itself (format.pdf); marks and text edits are kept as
// data on the page and drawn into a new PDF when it's saved (see sections/pdf).
//
// Every file opens in one of two looks (`format.reading`): "theme", shown in the UI as Lumen (the
// words without the white page, at Lumen's reading size, on the theme; a PDF is converted into
// real text for it, pdfConvert.ts) or "paper", the original (the white page; a PDF as itself).
// Lumen is the default. A converted PDF keeps the original, so the look can change any time.

import { BlockNoteEditor, type Block as EditorBlock, type PartialBlock } from "@blocknote/core";
import { DEFAULT_LAYOUT } from "@lumen/shared/compile";
import { lumenSchema } from "@lumen/shared/editor/blocknote";
import { uuidv7, richText, titleFromFileName } from "@lumen/shared";
import type { Space } from "@lumen/shared/schema/client";
import { lumen } from "../db/client";
import { openPdfDoc } from "./pdf";
import { pdfToBlocks, type ConvertProgress } from "./pdfConvert";

/** How an opened file is shown: as Lumen text (on the theme) or as the original pages. */
export type Look = "lumen" | "paper";
/**
 * Why a file is opened: to read it (it goes to the reading library, `format.library`, which Notes
 * leaves out), to edit it as a document (Documents, on white paper), or to mark up a PDF's own
 * pages (PdfView, also in Documents).
 */
export type OpenIntent = "read" | "edit" | "markup";

/** A PDF with no text in it (scanned pages): it can be read or marked up, not edited as text. */
export class NoTextError extends Error {
  constructor() {
    super("This PDF is pictures of pages (scanned), with no text to edit.");
  }
}

/** What each intent adds to the new page's format. */
const intentFormat = (intent: OpenIntent): Record<string, unknown> =>
  intent === "read" ? { library: true } : { document: true };
export const lookToReading = (look: Look) => (look === "lumen" ? "theme" : "paper");

export const OPEN_ACCEPT = ".docx,.pdf,.epub,application/pdf,application/epub+zip,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const MAX_IMAGE_SIDE = 1800;

/** Large photos inside a Word file are scaled down before they go into the page. */
async function shrinkImage(contentType: string, base64: string): Promise<string> {
  const src = `data:${contentType};base64,${base64}`;
  if (base64.length < 1_200_000) return src;
  const img = new Image();
  img.src = src;
  await img.decode().catch(() => {});
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.85);
}

/** Every block (and child) gets an id, so saving can create them. */
export function withIds(blocks: PartialBlock[]): EditorBlock[] {
  return blocks.map((b) => ({ ...b, id: b.id ?? uuidv7(), children: withIds((b.children ?? []) as PartialBlock[]) })) as unknown as EditorBlock[];
}

let filler: BlockNoteEditor<any, any, any> | undefined;
/**
 * Partial blocks (as the PDF converter makes them) made whole: every prop, style and table cell
 * filled in by Lumen's schema, ready to save. A headless editor, kept for the next time.
 */
export function fullBlocks(blocks: PartialBlock[]): EditorBlock[] {
  filler ??= BlockNoteEditor.create({ schema: lumenSchema });
  filler.replaceBlocks(filler.document, blocks.length ? (blocks as never) : [{ type: "paragraph" }]);
  return withIds(filler.document as PartialBlock[]);
}

/** A Word document's content as editor blocks. */
export async function docxToBlocks(bytes: Uint8Array): Promise<{ blocks: EditorBlock[]; warnings: string[] }> {
  const mammoth = (await import("mammoth")).default;
  const result = await mammoth.convertToHtml(
    { arrayBuffer: bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer },
    {
      convertImage: mammoth.images.imgElement(async (image) => ({ src: await shrinkImage(image.contentType, await image.readAsBase64String()) })),
      styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => h2:fresh", "p[style-name='Quote'] => blockquote:fresh", "p[style-name='Intense Quote'] => blockquote:fresh"],
    },
  );
  // A headless editor only to read the HTML with Lumen's schema.
  const editor = BlockNoteEditor.create({ schema: lumenSchema });
  const blocks = await editor.tryParseHTMLToBlocks(result.value);
  return { blocks: withIds(blocks as PartialBlock[]), warnings: result.messages.filter((m) => m.type === "warning").map((m) => m.message) };
}

async function newPage(space: Space, parentId: string | null, title: string, format: Record<string, unknown>) {
  const id = await lumen.createPage(space, parentId);
  await lumen.store.write([
    {
      table: "block",
      id,
      changes: [{ path: ["properties"], value: { title: richText(title) } }, ...Object.entries(format).map(([k, v]) => ({ path: ["format", k], value: v as never }))],
    },
  ]);
  return id;
}

/** A tidy title from the file's name ("_Some_Site.com_My_Book.pdf" → "My Book"). */
const baseName = (name: string) => titleFromFileName(name);

/** Opens a .docx as a new page (in page view) and keeps the original with it. Returns the page id. */
export async function openDocx(space: Space, parentId: string | null, file: { name: string; bytes: Uint8Array }, look: Look = "paper", intent: OpenIntent = "edit"): Promise<string> {
  const { blocks } = await docxToBlocks(file.bytes);
  const id = await newPage(space, parentId, baseName(file.name), {
    ...intentFormat(intent),
    layout: { ...DEFAULT_LAYOUT, showTitle: false },
    reading: lookToReading(intent === "edit" ? "paper" : look),
    icon: { type: "icon", name: "file-text", color: "blue" },
  });
  const session = await lumen.openPage(id);
  try {
    await session.save(blocks);
  } finally {
    session.close();
  }
  const ref = await lumen.files.add({ spaceId: space.id, blockId: id, name: file.name, data: file.bytes });
  await lumen.store.write([{ table: "block", id, changes: [{ path: ["format", "source"], value: { ...ref } }] }]);
  return id;
}

// ---- ePub ----------------------------------------------------------------------------------

const IMAGE_TYPES: Record<string, string> = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp", svg: "image/svg+xml" };

function toBase64(bytes: Uint8Array) {
  let out = "";
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
}

/** A path inside the book, from a link written relative to `from` (a file in the book). */
const resolveIn = (from: string, href: string) => decodeURIComponent(new URL(href, `https://book/${from}`).pathname.slice(1));

/** An ePub book's chapters as editor blocks, with its title and author. */
export async function epubToBlocks(bytes: Uint8Array): Promise<{ title: string; author: string; blocks: EditorBlock[] }> {
  const { unzipSync, strFromU8 } = await import("fflate");
  const files = unzipSync(bytes);
  const read = (path: string) => (files[path] ? strFromU8(files[path]!) : null);
  const parse = (text: string, type: DOMParserSupportedType) => new DOMParser().parseFromString(text, type);

  const container = read("META-INF/container.xml");
  const opfPath = container && parse(container, "application/xml").querySelector("rootfile")?.getAttribute("full-path");
  const opfText = opfPath && read(opfPath);
  if (!opfPath || !opfText) throw new Error("This ePub has no table of contents Lumen can read.");
  const opf = parse(opfText, "application/xml");
  const meta = (name: string) => opf.getElementsByTagNameNS("*", name)[0]?.textContent?.trim() ?? "";

  const manifest = new Map<string, { path: string; type: string }>();
  for (const item of Array.from(opf.getElementsByTagNameNS("*", "item")))
    manifest.set(item.getAttribute("id") ?? "", { path: resolveIn(opfPath, item.getAttribute("href") ?? ""), type: item.getAttribute("media-type") ?? "" });
  const chapters = Array.from(opf.getElementsByTagNameNS("*", "itemref"))
    .map((ref) => manifest.get(ref.getAttribute("idref") ?? ""))
    .filter((c): c is { path: string; type: string } => !!c && /html/.test(c.type));

  const images = new Map<string, Promise<string>>();
  const image = (path: string) => {
    let src = images.get(path);
    if (!src) {
      const data = files[path];
      const type = IMAGE_TYPES[path.split(".").pop()?.toLowerCase() ?? ""] ?? "image/jpeg";
      src = data ? shrinkImage(type, toBase64(data)) : Promise.resolve("");
      images.set(path, src);
    }
    return src;
  };

  const parts: string[] = [];
  for (const chapter of chapters) {
    const text = read(chapter.path);
    if (!text) continue;
    let doc = parse(text, "application/xhtml+xml");
    if (doc.querySelector("parsererror")) doc = parse(text, "text/html");
    const body = doc.body ?? doc.getElementsByTagName("body")[0];
    if (!body) continue;
    body.querySelectorAll("script, style, link, nav[*|type='toc']").forEach((n) => n.remove());
    // Cover pages often draw their picture as <svg><image href>: make it a plain <img>.
    for (const svg of Array.from(body.querySelectorAll("svg"))) {
      const href = svg.querySelector("image")?.getAttribute("href") ?? svg.querySelector("image")?.getAttributeNS("http://www.w3.org/1999/xlink", "href");
      if (!href) continue;
      const img = doc.createElement("img");
      img.setAttribute("src", href);
      svg.replaceWith(img);
    }
    for (const img of Array.from(body.querySelectorAll("img"))) {
      const src = img.getAttribute("src");
      if (!src || src.startsWith("data:")) continue;
      const data = await image(resolveIn(chapter.path, src));
      if (data) img.setAttribute("src", data);
      else img.remove();
    }
    // Links between chapters can't be followed inside one page.
    for (const a of Array.from(body.querySelectorAll("a[href]"))) if (!/^https?:/.test(a.getAttribute("href") ?? "")) a.removeAttribute("href");
    parts.push(body.innerHTML);
  }
  if (!parts.length) throw new Error("This ePub has no chapters Lumen can read.");

  const editor = BlockNoteEditor.create({ schema: lumenSchema });
  const blocks = await editor.tryParseHTMLToBlocks(parts.join("\n"));
  return { title: meta("title"), author: meta("creator"), blocks: withIds(blocks as PartialBlock[]) };
}

/** Opens an .epub as a new page (in page view, on paper) and keeps the original. Returns the page id. */
export async function openEpub(space: Space, parentId: string | null, file: { name: string; bytes: Uint8Array }, look: Look = "paper", intent: OpenIntent = "read"): Promise<string> {
  const { title, author, blocks } = await epubToBlocks(file.bytes);
  const id = await newPage(space, parentId, title || baseName(file.name), {
    ...intentFormat(intent),
    layout: { ...DEFAULT_LAYOUT, showTitle: false },
    reading: lookToReading(intent === "edit" ? "paper" : look),
    book: { author },
    icon: { type: "icon", name: "book-open", color: "purple" },
  });
  const session = await lumen.openPage(id);
  try {
    await session.save(blocks);
  } finally {
    session.close();
  }
  const ref = await lumen.files.add({ spaceId: space.id, blockId: id, name: file.name, type: "application/epub+zip", data: file.bytes });
  await lumen.store.write([{ table: "block", id, changes: [{ path: ["format", "source"], value: { ...ref } }] }]);
  return id;
}

/**
 * Opens a PDF as a new page that shows it. In the Lumen look its words are converted into the
 * page too (`onProgress` hears each page). Returns the page id.
 */
export async function openPdf(space: Space, parentId: string | null, file: { name: string; bytes: Uint8Array }, look: Look = "paper", onProgress?: (p: ConvertProgress) => void, intent: OpenIntent = "read"): Promise<string> {
  // Converted before the page exists, so a PDF Lumen can't read leaves nothing half-made behind.
  const wantText = intent === "edit" || (intent === "read" && look === "lumen");
  const blocks = wantText ? await pdfToBlocks(await openPdfDoc(file.bytes), onProgress).catch(() => null) : null;
  if (intent === "edit") {
    // Edited as a document: its words on white paper in Documents, the PDF kept as the source.
    if (!blocks?.length) throw new NoTextError();
    const id = await newPage(space, parentId, baseName(file.name), { ...intentFormat(intent), layout: { ...DEFAULT_LAYOUT, showTitle: false }, reading: "paper", icon: { type: "icon", name: "file-text", color: "red" } });
    const ref = await lumen.files.add({ spaceId: space.id, blockId: id, name: file.name, type: "application/pdf", data: file.bytes });
    await lumen.store.write([{ table: "block", id, changes: [{ path: ["format", "source"], value: { ...ref } }] }]);
    await saveConverted(id, blocks);
    return id;
  }
  const id = await newPage(space, parentId, baseName(file.name), { ...intentFormat(intent), icon: { type: "icon", name: "file-text", color: "red" }, reading: lookToReading(blocks ? "lumen" : "paper") });
  const ref = await lumen.files.add({ spaceId: space.id, blockId: id, name: file.name, type: "application/pdf", data: file.bytes });
  await lumen.store.write([{ table: "block", id, changes: [{ path: ["format", "pdf"], value: { ...ref, mode: "view" } }] }]);
  if (blocks) await saveConverted(id, blocks);
  return id;
}

/** The converted words go into the page; `format.converted` marks it so it's done once. */
async function saveConverted(pageId: string, blocks: PartialBlock[]) {
  const session = await lumen.openPage(pageId);
  try {
    await session.save(fullBlocks(blocks));
  } finally {
    session.close();
  }
  await lumen.store.write([{ table: "block", id: pageId, changes: [{ path: ["format", "converted"], value: { at: Date.now(), from: "pdf" } }] }]);
}

/** Whether a PDF page already holds its words as Lumen text. */
export const isConverted = (format: Record<string, unknown>) => !!format.converted;

/** Converts an opened PDF (already a page) into Lumen text, e.g. when its look is switched to Lumen. */
export async function convertPdfPage(pageId: string, onProgress?: (p: ConvertProgress) => void): Promise<void> {
  const page = await lumen.getBlock(pageId);
  const ref = page?.format.pdf as unknown as { id: string } | undefined;
  if (!page || !ref) throw new Error("This page isn't a PDF.");
  const bytes = await lumen.files.get(ref.id);
  if (!bytes) throw new Error("The PDF isn't on this device yet. It downloads when you're online and signed in.");
  await saveConverted(pageId, await pdfToBlocks(await openPdfDoc(bytes), onProgress));
}

/** Opens any of the three kinds of file by its name, for reading (in a look), editing or marking up. */
export async function openFile(
  space: Space,
  parentId: string | null,
  file: { name: string; bytes: Uint8Array },
  { look = "paper", intent = "read", onProgress }: { look?: Look; intent?: OpenIntent; onProgress?: (p: ConvertProgress) => void } = {},
): Promise<string> {
  if (/\.pdf$/i.test(file.name)) return openPdf(space, parentId, file, intent === "markup" ? "paper" : look, onProgress, intent);
  if (/\.docx$/i.test(file.name)) return openDocx(space, parentId, file, look, intent === "markup" ? "edit" : intent);
  if (/\.epub$/i.test(file.name)) return openEpub(space, parentId, file, look, intent === "markup" ? "read" : intent);
  if (/\.doc$/i.test(file.name)) throw new Error("Old .doc files can't be opened. Save it as .docx in Word first.");
  throw new Error("Lumen opens Word (.docx), PDF and ePub files.");
}

/** What a page was opened from, for icons and the reading list. */
export function documentKind(format: Record<string, unknown>): "pdf" | "docx" | "epub" | "page" {
  if (format.pdf) return "pdf";
  const src = format.source as { name?: string } | undefined;
  if (src?.name && /\.epub$/i.test(src.name)) return "epub";
  if (src?.name && /\.docx$/i.test(src.name)) return "docx";
  return "page";
}
