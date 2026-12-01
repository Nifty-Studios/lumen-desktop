// Opening Word and PDF files in Lumen.
//
// A Word file becomes a page: mammoth (BSD-2) turns the .docx into HTML, BlockNote reads that
// into blocks (headings, lists, tables, images, bold/italic, links), and the page is shown as
// paper so it feels like the document. The original .docx is kept with the page.
//
// A PDF becomes a page that shows the PDF itself (format.pdf); marks and text edits are kept as
// data on the page and drawn into a new PDF when it's saved (see sections/pdf).

import { BlockNoteEditor, type Block as EditorBlock, type PartialBlock } from "@blocknote/core";
import { DEFAULT_LAYOUT } from "@lumen/shared/compile";
import { lumenSchema } from "@lumen/shared/editor/blocknote";
import { uuidv7, richText } from "@lumen/shared";
import type { Space } from "@lumen/shared/schema/client";
import { lumen } from "../db/client";

export const OPEN_ACCEPT = ".docx,.pdf,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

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
function withIds(blocks: PartialBlock[]): EditorBlock[] {
  return blocks.map((b) => ({ ...b, id: b.id ?? uuidv7(), children: withIds((b.children ?? []) as PartialBlock[]) })) as unknown as EditorBlock[];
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

const baseName = (name: string) => name.replace(/\.[^.]+$/, "");

/** Opens a .docx as a new page (in page view) and keeps the original with it. Returns the page id. */
export async function openDocx(space: Space, parentId: string | null, file: { name: string; bytes: Uint8Array }): Promise<string> {
  const { blocks } = await docxToBlocks(file.bytes);
  const id = await newPage(space, parentId, baseName(file.name), { layout: { ...DEFAULT_LAYOUT, showTitle: false }, icon: { type: "icon", name: "file-text", color: "blue" } });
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

/** Opens a PDF as a new page that shows it. Returns the page id. */
export async function openPdf(space: Space, parentId: string | null, file: { name: string; bytes: Uint8Array }): Promise<string> {
  const id = await newPage(space, parentId, baseName(file.name), { icon: { type: "icon", name: "file-text", color: "red" } });
  const ref = await lumen.files.add({ spaceId: space.id, blockId: id, name: file.name, type: "application/pdf", data: file.bytes });
  await lumen.store.write([{ table: "block", id, changes: [{ path: ["format", "pdf"], value: { ...ref, mode: "view" } }] }]);
  return id;
}

/** Opens either kind of file by its name. */
export async function openFile(space: Space, parentId: string | null, file: { name: string; bytes: Uint8Array }): Promise<string> {
  if (/\.pdf$/i.test(file.name)) return openPdf(space, parentId, file);
  if (/\.docx$/i.test(file.name)) return openDocx(space, parentId, file);
  if (/\.doc$/i.test(file.name)) throw new Error("Old .doc files can't be opened. Save it as .docx in Word first.");
  throw new Error("Lumen opens Word (.docx) and PDF files.");
}
