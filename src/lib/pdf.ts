// PDFs in Lumen. pdf.js (Apache-2.0) draws pages and reads their text; pdf-lib (MIT) writes the
// result. The original file never changes: highlights, notes, text boxes, drawings, text edits,
// form values and page changes are kept as data on the page (so they sync and merge like any
// other edit) and drawn into a new PDF when it's saved or exported.

import type { PDFDocumentProxy } from "pdfjs-dist";

// ---- marks (stored on the page as properties.pdf_marks) ----------------------------------

/** Positions are fractions of the page (0..1), from its top-left corner, unrotated. */
export type Mark =
  | { id: string; kind: "highlight"; page: number; rects: [number, number, number, number][]; color: string }
  | { id: string; kind: "note"; page: number; x: number; y: number; text: string }
  | { id: string; kind: "text"; page: number; x: number; y: number; text: string; size: number; color: string }
  | { id: string; kind: "ink"; page: number; paths: [number, number][][]; color: string; width: number }
  /** Text changed in place: the old words covered, the new ones written over. */
  | { id: string; kind: "edit"; page: number; x: number; y: number; w: number; h: number; text: string; size: number; original: string; font: "sans" | "serif" | "mono" };

/** Pages: their order (indexes into the original), rotations, and which were removed. */
export interface PageOps {
  order: number[];
  rotate: Record<number, number>;
}

export type PdfMode = "view" | "edit" | "convert";

export const HIGHLIGHTS = ["#f8e45c", "#9be38a", "#8fd0ff", "#ffadc9"];

// ---- loading and drawing ---------------------------------------------------------------------

let pdfjs: Promise<typeof import("pdfjs-dist")> | undefined;

/** pdf.js with its worker, loaded the first time a PDF is opened. */
export function loadPdfJs() {
  pdfjs ??= (async () => {
    const lib = await import("pdfjs-dist");
    const worker = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
    lib.GlobalWorkerOptions.workerSrc = worker;
    return lib;
  })();
  return pdfjs;
}

export async function openPdfDoc(bytes: Uint8Array): Promise<PDFDocumentProxy> {
  const lib = await loadPdfJs();
  // pdf.js takes ownership of the buffer it's given, so it gets a copy.
  return lib.getDocument({ data: bytes.slice() }).promise;
}

export interface TextItem {
  text: string;
  /** Fractions of the page, top-left origin. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** Font size in points. */
  size: number;
  font: "sans" | "serif" | "mono";
  bold: boolean;
}

/** The words on a page with where they sit (for editing in place and for converting). */
export async function pageText(doc: PDFDocumentProxy, index: number): Promise<{ items: TextItem[]; width: number; height: number }> {
  const page = await doc.getPage(index + 1);
  const view = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const styles = content.styles as Record<string, { fontFamily?: string }>;
  const items: TextItem[] = [];
  for (const raw of content.items) {
    if (!("str" in raw) || !raw.str.trim()) continue;
    const [a, b, , , e, f] = raw.transform as number[];
    const size = Math.hypot(a!, b!) || 12;
    const family = (styles[raw.fontName]?.fontFamily ?? "") + " " + raw.fontName;
    const font = /mono|courier/i.test(family) ? "mono" : /serif|times|roman|georgia|garamond|cambria/i.test(family) && !/sans/i.test(family) ? "serif" : "sans";
    // PDF space has y going up from the bottom; pages here go down from the top.
    const [x, yTop] = view.convertToViewportPoint(e!, f! + size * 0.85);
    items.push({
      text: raw.str,
      x: x! / view.width,
      y: yTop! / view.height,
      w: raw.width / view.width,
      h: (size * 1.15) / view.height,
      size,
      font,
      bold: /bold|black|heavy/i.test(raw.fontName + family),
    });
  }
  return { items, width: view.width, height: view.height };
}

// ---- converting to an editable page ------------------------------------------------------------

/**
 * A PDF's text as Markdown: lines joined into paragraphs, bigger text as headings, bullets kept.
 * Works well on ordinary documents; columns and positioned layouts come out in reading order
 * of the text, not their look.
 */
export async function pdfToMarkdown(doc: PDFDocumentProxy, marks: Mark[] = []): Promise<string> {
  // Text changed in Lumen replaces the original words.
  const edits = new Map(marks.flatMap((m) => (m.kind === "edit" ? [[`${m.page}:${m.x.toFixed(4)}:${m.y.toFixed(4)}`, m.text] as const] : [])));
  const out: string[] = [];
  const sizes: number[] = [];
  const pages: TextItem[][] = [];
  for (let i = 0; i < doc.numPages; i++) {
    const { items } = await pageText(doc, i);
    for (const it of items) it.text = edits.get(`${i}:${it.x.toFixed(4)}:${it.y.toFixed(4)}`) ?? it.text;
    pages.push(items);
    for (const it of items) for (let k = 0; k < it.text.length; k++) sizes.push(Math.round(it.size));
  }
  // The most common size is body text.
  const counts = new Map<number, number>();
  for (const s of sizes) counts.set(s, (counts.get(s) ?? 0) + 1);
  const body = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 12;

  for (const items of pages) {
    // Lines: items at (nearly) the same height, left to right.
    const lines: { y: number; h: number; size: number; bold: boolean; text: string; x: number }[] = [];
    for (const it of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
      const line = lines.find((l) => Math.abs(l.y - it.y) < it.h * 0.45);
      if (line) {
        const gap = it.x - line.x;
        line.text += (gap > 0 && !line.text.endsWith(" ") && !it.text.startsWith(" ") ? " " : "") + it.text;
        line.size = Math.max(line.size, it.size);
        line.bold &&= it.bold;
      } else lines.push({ y: it.y, h: it.h, size: it.size, bold: it.bold, text: it.text, x: it.x + it.w });
    }
    lines.sort((a, b) => a.y - b.y);
    let para: string[] = [];
    let lastY = -1;
    let lastH = 0;
    const flush = () => {
      if (para.length) out.push(para.join(" ").replace(/\s+/g, " ").replace(/(\w)- (\w)/g, "$1$2").trim(), "");
      para = [];
    };
    for (const l of lines) {
      const text = l.text.trim();
      if (!text) continue;
      const big = l.size / body;
      const heading = big >= 1.7 ? "# " : big >= 1.35 ? "## " : big >= 1.12 || (l.bold && text.length < 80 && !/[.,;:]$/.test(text)) ? "### " : "";
      const bullet = /^[•·▪●◦‣\-–]\s+/.test(text);
      const numbered = /^\d+[.)]\s+/.test(text);
      const newPara = lastY < 0 || l.y - lastY > lastH * 1.6;
      if (heading) {
        flush();
        out.push(heading + text, "");
      } else if (bullet || numbered) {
        flush();
        out.push(bullet ? `- ${text.replace(/^[•·▪●◦‣\-–]\s+/, "")}` : text);
      } else {
        if (newPara) flush();
        para.push(text);
      }
      lastY = l.y;
      lastH = l.h;
    }
    flush();
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

// ---- saving with marks ----------------------------------------------------------------------

const hex = (c: string) => {
  const m = c.replace("#", "");
  return [parseInt(m.slice(0, 2), 16) / 255, parseInt(m.slice(2, 4), 16) / 255, parseInt(m.slice(4, 6), 16) / 255] as const;
};

/** Windows-1252 only for the standard fonts; anything else would stop pdf-lib. */
const winAnsi = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, "...").replace(/[^\x20-\x7e\xa0-\xff–—€\n]/g, "?");

/**
 * The PDF with every mark, edit, form value and page change drawn in: what "Save as PDF" makes.
 */
export async function buildPdf(original: Uint8Array, marks: Mark[], ops: PageOps | undefined, fields: Record<string, string | boolean>): Promise<Uint8Array> {
  const { PDFDocument, StandardFonts, rgb, degrees, LineCapStyle } = await import("pdf-lib");
  const src = await PDFDocument.load(original, { ignoreEncryption: true });

  // Forms: fill what's filled, then flatten so it prints the same everywhere.
  try {
    const form = src.getForm();
    for (const [name, value] of Object.entries(fields)) {
      const field = form.getFieldMaybe(name);
      if (!field) continue;
      const kind = field.constructor.name;
      if (kind === "PDFTextField") (field as unknown as { setText(t: string): void }).setText(String(value));
      else if (kind === "PDFCheckBox") value ? (field as unknown as { check(): void }).check() : (field as unknown as { uncheck(): void }).uncheck();
      else if (kind === "PDFDropdown" || kind === "PDFOptionList") (field as unknown as { select(v: string): void }).select(String(value));
      else if (kind === "PDFRadioGroup") (field as unknown as { select(v: string): void }).select(String(value));
    }
    if (Object.keys(fields).length) form.flatten();
  } catch {
    // A broken form shouldn't stop the rest from saving.
  }

  const fonts = {
    sans: await src.embedFont(StandardFonts.Helvetica),
    serif: await src.embedFont(StandardFonts.TimesRoman),
    mono: await src.embedFont(StandardFonts.Courier),
  };
  const pages = src.getPages();
  for (const m of marks) {
    const page = pages[m.page];
    if (!page) continue;
    const { width: W, height: H } = page.getSize();
    const X = (fx: number) => fx * W;
    const Y = (fy: number) => H - fy * H;
    switch (m.kind) {
      case "highlight": {
        const [r, g, b] = hex(m.color);
        for (const [x, y, w, h] of m.rects) page.drawRectangle({ x: X(x), y: Y(y + h), width: w * W, height: h * H, color: rgb(r, g, b), opacity: 0.38, blendMode: undefined });
        break;
      }
      case "note": {
        const text = winAnsi(m.text);
        const size = 9;
        const lines = text.split("\n").flatMap((l) => l.match(/.{1,40}(\s|$)/g) ?? [l]);
        const w = Math.max(...lines.map((l) => fonts.sans.widthOfTextAtSize(l, size))) + 12;
        const h = lines.length * size * 1.3 + 10;
        page.drawRectangle({ x: X(m.x), y: Y(m.y) - h, width: w, height: h, color: rgb(1, 0.96, 0.7), opacity: 0.95 });
        lines.forEach((l, i) => page.drawText(l.trim(), { x: X(m.x) + 6, y: Y(m.y) - 8 - (i + 0.8) * size * 1.3 + 4, size, font: fonts.sans, color: rgb(0.2, 0.18, 0.1) }));
        break;
      }
      case "text": {
        const [r, g, b] = hex(m.color);
        winAnsi(m.text)
          .split("\n")
          .forEach((l, i) => page.drawText(l, { x: X(m.x), y: Y(m.y) - m.size * (i + 1) * 1.2 + m.size * 0.25, size: m.size, font: fonts.sans, color: rgb(r, g, b) }));
        break;
      }
      case "ink": {
        const [r, g, b] = hex(m.color);
        for (const path of m.paths)
          for (let i = 1; i < path.length; i++)
            page.drawLine({ start: { x: X(path[i - 1]![0]), y: Y(path[i - 1]![1]) }, end: { x: X(path[i]![0]), y: Y(path[i]![1]) }, thickness: m.width, color: rgb(r, g, b), lineCap: LineCapStyle.Round });
        break;
      }
      case "edit": {
        // Cover the old words, then write the new ones in the same place and size.
        page.drawRectangle({ x: X(m.x) - 1, y: Y(m.y + m.h) - 1, width: m.w * W + 2, height: m.h * H + 2, color: rgb(1, 1, 1) });
        const font = fonts[m.font];
        let size = m.size;
        const text = winAnsi(m.text);
        // Longer text shrinks a little to fit, rather than running over the next words.
        while (size > 5 && font.widthOfTextAtSize(text, size) > m.w * W * 1.25) size -= 0.5;
        page.drawText(text, { x: X(m.x), y: Y(m.y + m.h) + m.h * H * 0.22, size, font, color: rgb(0, 0, 0) });
        break;
      }
    }
  }

  // Page changes: copy pages in the new order, rotated.
  if (ops && (ops.order.length !== pages.length || ops.order.some((p, i) => p !== i) || Object.keys(ops.rotate).length)) {
    const out = await PDFDocument.create();
    const copied = await out.copyPages(src, ops.order);
    copied.forEach((p, i) => {
      const turn = ops.rotate[ops.order[i]!] ?? 0;
      if (turn) p.setRotation(degrees((p.getRotation().angle + turn) % 360));
      out.addPage(p);
    });
    out.setTitle(src.getTitle() ?? "");
    return out.save();
  }
  return src.save();
}

/** Form fields in a PDF: name, kind, current value and choices. */
export interface FormField {
  name: string;
  kind: "text" | "check" | "choice";
  value: string | boolean;
  options: string[];
}

export async function formFields(original: Uint8Array): Promise<FormField[]> {
  const { PDFDocument } = await import("pdf-lib");
  try {
    const doc = await PDFDocument.load(original, { ignoreEncryption: true });
    return doc
      .getForm()
      .getFields()
      .flatMap((f): FormField[] => {
        const kind = f.constructor.name;
        const name = f.getName();
        const any = f as unknown as { getText?(): string | undefined; isChecked?(): boolean; getSelected?(): string[] | string | undefined; getOptions?(): string[] };
        if (kind === "PDFTextField") return [{ name, kind: "text", value: any.getText?.() ?? "", options: [] }];
        if (kind === "PDFCheckBox") return [{ name, kind: "check", value: !!any.isChecked?.(), options: [] }];
        if (kind === "PDFDropdown" || kind === "PDFOptionList" || kind === "PDFRadioGroup") {
          const sel = any.getSelected?.();
          return [{ name, kind: "choice", value: (Array.isArray(sel) ? sel[0] : sel) ?? "", options: any.getOptions?.() ?? [] }];
        }
        return [];
      });
  } catch {
    return [];
  }
}
