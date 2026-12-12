// A PDF turned into real Lumen text: the words lifted off the white page and laid out like any
// other page, at Lumen's own reading size and on the theme.
//
// pdf.js gives the words with where they sit and in which font, and the drawing instructions.
// Every page is scanned first, then laid out once it's known what repeats across pages:
// - fonts: bold, italic and fixed-width from the font itself (pdf.js reads its flags), falling
//   back to its name;
// - furniture: running headers, footers and page numbers (the same words in the same place on
//   many pages, numbers aside) are dropped;
// - lines: words on one baseline, in order; small raised words become superscript (footnote
//   markers); a wide gap splits a line into cells;
// - columns: where two columns of text run side by side (a gutter nothing crosses), the left
//   one is read before the right; titles and figures across both stay in place;
// - tables: a grid of ruled lines, or two or more rows whose cells start at the same places;
// - pictures: photos (image drawings) and figures (clusters of vector drawing, like charts,
//   with their labels) are cut out of a render of the page and placed where they were;
// - paragraphs: lines joined while the spacing, size and indent say they belong together, words
//   broken by a hyphen at a line end joined again, a paragraph carried over a page or column
//   break when the sentence plainly continues;
// - headings from text bigger than the body (or short, all-bold lines), lists from bullets
//   (typed or drawn) and numbers, code from fixed-width text, links from the PDF's link areas.
//
// Scanned pages (a picture and no text) come through as that picture.

import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { PartialBlock } from "@blocknote/core";
import { loadPdfJs } from "./pdf";

export interface ConvertProgress {
  /** Pages read so far, and the count. */
  done: number;
  pages: number;
}

type Matrix = [number, number, number, number, number, number];
type Box = { x: number; y: number; x2: number; y2: number };

interface Piece {
  text: string;
  x: number;
  x2: number;
  /** Baseline, from the top of the page, in points. */
  y: number;
  size: number;
  bold: boolean;
  italic: boolean;
  mono: boolean;
  sup?: boolean;
  sub?: boolean;
  href?: string;
}

/** Words on one baseline that sit close together. */
interface Segment {
  pieces: Piece[];
  x: number;
  x2: number;
  y: number;
  size: number;
  /** A bullet was drawn just before it. */
  bullet?: boolean;
}

/** What a page holds, in reading order. */
type Item =
  | { kind: "line"; seg: Segment; page: number; left: number; right: number }
  | { kind: "table"; rows: Piece[][][]; page: number }
  | { kind: "image"; src: string; page: number };

/** One page as scanned: its words and what was drawn. */
interface Scan {
  index: number;
  W: number;
  H: number;
  pieces: Piece[];
  pictures: { box: Box; src: string }[];
  dots: Box[];
  grids: { box: Box; xs: number[]; ys: number[] }[];
}

// ---- small geometry ----------------------------------------------------------------------

const mul = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m: Matrix, x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** The box a rectangle (x0,y0)-(x1,y1) covers after a transform. */
function boxOf(m: Matrix, x0: number, y0: number, x1: number, y1: number): Box {
  const pts = [apply(m, x0, y0), apply(m, x1, y0), apply(m, x0, y1), apply(m, x1, y1)];
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { x: Math.min(...xs), y: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}
const area = (b: Box) => Math.max(0, b.x2 - b.x) * Math.max(0, b.y2 - b.y);
const near = (a: Box, b: Box, pad: number) => a.x <= b.x2 + pad && b.x <= a.x2 + pad && a.y <= b.y2 + pad && b.y <= a.y2 + pad;
const union = (a: Box, b: Box): Box => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), x2: Math.max(a.x2, b.x2), y2: Math.max(a.y2, b.y2) });
/** A word's box: from its top (about a size above the baseline) to a little under it. */
const pieceBox = (p: Piece): Box => ({ x: p.x, y: p.y - p.size * 0.8, x2: p.x2, y2: p.y + p.size * 0.2 });
const centerIn = (p: Piece, b: Box) => {
  const cx = (p.x + p.x2) / 2;
  const cy = p.y - p.size * 0.3;
  return cx >= b.x && cx <= b.x2 && cy >= b.y && cy <= b.y2;
};

const median = (xs: number[], fallback: number) => {
  if (!xs.length) return fallback;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)]!;
};

/** Values within `tol` of each other as one, sorted. */
function distinct(values: number[], tol: number): number[] {
  const out: number[] = [];
  for (const v of [...values].sort((a, b) => a - b)) if (!out.length || v - out[out.length - 1]! > tol) out.push(v);
  return out;
}

// Bullets as typed: the usual marks, and the private-use ones Word's Symbol and Wingdings fonts use.
const PRIVATE_BULLETS = [0xf0b7, 0xf0a7, 0xf076, 0xf0d8, 0xf0fc, 0xf0a8, 0xf06e].map((c) => String.fromCharCode(c)).join("");
const BULLET = new RegExp(`^[•·▪▫●○◦‣⁃∙■□➢➤►▶✓✔*${PRIVATE_BULLETS}]\\s*|^[-–—]\\s+`);
const NUMBERED = /^(\(?\d{1,3}[.)]|\(?[a-z][.)]|\(?[ivx]{1,4}[.)])(\s+|$)/i;

// ---- scanning a page ------------------------------------------------------------------------

async function scanPage(doc: PDFDocumentProxy, index: number, OPS: Record<string, number>): Promise<Scan> {
  const page = await doc.getPage(index + 1);
  const view = page.getViewport({ scale: 1 });
  const W = view.width;
  const H = view.height;
  const toView = view.transform as Matrix;

  // The drawing instructions first: they also load the fonts, so their flags can be read.
  const ops = await page.getOperatorList();
  const content = await page.getTextContent();
  const styles = content.styles as Record<string, { fontFamily?: string }>;
  const fonts = new Map<string, { bold: boolean; italic: boolean; mono: boolean }>();
  const fontOf = (name: string) => {
    let f = fonts.get(name);
    if (!f) {
      let obj: { bold?: boolean; black?: boolean; italic?: boolean; fallbackName?: string } | undefined;
      try {
        obj = page.commonObjs.has(name) ? (page.commonObjs.get(name) as typeof obj) : undefined;
      } catch {
        obj = undefined;
      }
      const label = `${obj?.fallbackName ?? ""} ${styles[name]?.fontFamily ?? ""} ${name}`;
      f = {
        bold: !!(obj?.bold || obj?.black) || /bold|black|heavy|semibold|demi/i.test(label),
        italic: !!obj?.italic || /italic|oblique/i.test(label),
        mono: /mono|courier|consol|menlo|code/i.test(label),
      };
      fonts.set(name, f);
    }
    return f;
  };

  // Link areas.
  const links: { box: Box; href: string }[] = [];
  for (const a of (await page.getAnnotations()) as { subtype?: string; url?: string; rect?: number[] }[]) {
    if (a.subtype !== "Link" || !a.url || !a.rect) continue;
    const [x0, y0, x1, y1] = a.rect as [number, number, number, number];
    links.push({ box: boxOf(toView, x0, y0, x1, y1), href: a.url });
  }

  // Pictures and drawings, with where they land on the page.
  const images: Box[] = [];
  const paths: { box: Box; thin: boolean }[] = [];
  {
    let ctm: Matrix = [1, 0, 0, 1, 0, 0];
    const stack: Matrix[] = [];
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i];
      const args = ops.argsArray[i] as unknown[];
      if (fn === OPS.save) stack.push(ctm);
      else if (fn === OPS.restore) ctm = stack.pop() ?? ctm;
      else if (fn === OPS.transform) ctm = mul(ctm, Array.from(args as unknown as ArrayLike<number>) as Matrix);
      else if (fn === OPS.paintFormXObjectBegin) {
        stack.push(ctm);
        const m = args?.[0] as ArrayLike<number> | null;
        if (m && m.length === 6) ctm = mul(ctm, Array.from(m) as Matrix);
      } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm;
      else if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageXObjectRepeat || fn === OPS.paintImageMaskXObject) {
        images.push(boxOf(mul(toView, ctm), 0, 0, 1, 1));
      } else if (fn === OPS.constructPath) {
        // [painting op, path data, [minX, minY, maxX, maxY]]; paths only used to clip are skipped.
        const op = args?.[0] as number;
        const mm = args?.[2] as ArrayLike<number> | null;
        if (!mm || op === OPS.endPath) continue;
        const box = boxOf(mul(toView, ctm), mm[0]!, mm[1]!, mm[2]!, mm[3]!);
        if (!Number.isFinite(box.x) || area(box) > W * H * 0.6) continue;
        paths.push({ box, thin: box.x2 - box.x < 2.5 || box.y2 - box.y < 2.5 });
      }
    }
  }

  // The words.
  let pieces: Piece[] = [];
  for (const raw of content.items) {
    if (!("str" in raw) || !raw.str) continue;
    const text = raw.str.replace(/ /g, " ");
    if (!text.trim()) continue;
    const [a, b, c, d, e, f] = raw.transform as number[];
    // Turned text (labels up the side of a chart) isn't part of the reading.
    if (Math.abs(b!) > Math.abs(a!) * 0.3) continue;
    const size = Math.hypot(c!, d!) || Math.hypot(a!, b!) || 10;
    const [x, y] = apply(toView, e!, f!);
    const font = fontOf(raw.fontName);
    const w = Math.max(raw.width, text.trim().length * size * 0.25);
    const piece: Piece = { text, x, x2: x + w, y, size, ...font };
    const link = links.find((l) => centerIn(piece, l.box));
    if (link) piece.href = link.href;
    pieces.push(piece);
  }
  const chars = pieces.reduce((n, p) => n + p.text.length, 0);

  // Bullets drawn as shapes: small, roundish, filled.
  const dots = paths.filter((p) => !p.thin && p.box.x2 - p.box.x <= 7 && p.box.y2 - p.box.y <= 7 && p.box.x2 - p.box.x >= 1.5 && Math.abs((p.box.x2 - p.box.x) / (p.box.y2 - p.box.y) - 1) < 0.6).map((p) => p.box);

  // Ruled tables: horizontal and vertical lines that meet into a grid.
  const grids: Scan["grids"] = [];
  {
    const rules = paths.filter((p) => p.thin && (p.box.x2 - p.box.x >= 8 || p.box.y2 - p.box.y >= 6)).map((p) => p.box);
    const clusters: Box[][] = [];
    for (const r of rules) {
      const hit = clusters.filter((c) => c.some((o) => near(o, r, 2)));
      const joined = hit.flat().concat(r);
      for (const h of hit) clusters.splice(clusters.indexOf(h), 1);
      clusters.push(joined);
    }
    for (const c of clusters) {
      const vertical = c.filter((b) => b.x2 - b.x < 2.5 && b.y2 - b.y >= 6);
      const horizontal = c.filter((b) => b.y2 - b.y < 2.5 && b.x2 - b.x >= 8);
      const xs = distinct(vertical.map((b) => (b.x + b.x2) / 2), 3);
      const ys = distinct(horizontal.map((b) => (b.y + b.y2) / 2), 3);
      if (xs.length < 2 || ys.length < 2) continue;
      const box = c.reduce(union);
      if (box.x2 - box.x < 40 || box.y2 - box.y < 12) continue;
      // Grids need words inside: an empty ruled box is a frame or a form.
      if (!pieces.some((p) => centerIn(p, box))) continue;
      grids.push({ box, xs, ys });
    }
  }

  // Figures: drawings clustered together, big enough, mostly not text.
  const figures: Box[] = [];
  {
    const groups: { box: Box; n: number; solid: number }[] = [];
    for (const p of paths) {
      if (grids.some((g) => near(g.box, p.box, 1))) continue;
      const hit = groups.filter((g) => near(g.box, p.box, 6));
      const g = hit.reduce<{ box: Box; n: number; solid: number }>((acc, o) => ({ box: union(acc.box, o.box), n: acc.n + o.n, solid: acc.solid + o.solid }), { box: p.box, n: 1, solid: p.thin ? 0 : 1 });
      for (const h of hit) groups.splice(groups.indexOf(h), 1);
      groups.push(g);
    }
    for (const g of groups) {
      if (g.n < 10 || g.solid < 3 || area(g.box) < W * H * 0.02) continue;
      // Lots of ordinary text inside means a shaded box or a table, not a figure.
      const words = pieces.filter((p) => centerIn(p, g.box)).reduce((n, p) => n + p.text.length, 0);
      if (words > 350) continue;
      // Short labels just outside (axis ticks, a legend) belong to it too; code and body-size
      // lines of words don't.
      let box = g.box;
      const typical = median(
        pieces.map((p) => p.size),
        10,
      );
      const lineChars = (p: Piece) => pieces.filter((q) => Math.abs(q.y - p.y) < p.size * 0.4 && q.x2 > g.box.x - 20 && q.x < g.box.x2 + 20).reduce((n, q) => n + q.text.trim().length, 0);
      for (let grew = true; grew; ) {
        grew = false;
        for (const p of pieces) {
          if (p.mono || p.size > typical * 1.05 || centerIn(p, box) || lineChars(p) > 30) continue;
          if (near(pieceBox(p), box, p.size * 1.6)) {
            box = union(box, pieceBox(p));
            grew = true;
          }
        }
      }
      figures.push(box);
    }
  }
  // Text inside a figure belongs to its picture.
  if (figures.length) pieces = pieces.filter((p) => !figures.some((b) => centerIn(p, b)));

  const boxes = [...images.filter((b) => b.x2 - b.x > 40 && b.y2 - b.y > 40 && (area(b) < W * H * 0.85 || chars < 40)), ...figures]
    .map((b) => ({ x: Math.max(0, b.x - 3), y: Math.max(0, b.y - 3), x2: Math.min(W, b.x2 + 3), y2: Math.min(H, b.y2 + 3) }))
    // One picture inside another (a photo with a frame drawn round it) is cut once.
    .filter((b, i, all) => !all.some((o, j) => j !== i && o.x <= b.x + 1 && o.y <= b.y + 1 && o.x2 >= b.x2 - 1 && o.y2 >= b.y2 - 1 && (area(o) > area(b) || j < i)));
  // Pictures need the page drawn; only pages that have one are.
  const crops = boxes.length ? await cropPictures(page, boxes) : [];
  const pictures = boxes.flatMap((box, i) => (crops[i] ? [{ box, src: crops[i]! }] : []));
  page.cleanup();
  return { index, W, H, pieces, pictures, dots, grids };
}

/** Draws the page once and cuts the pictures out of it, as image data. */
async function cropPictures(page: PDFPageProxy, boxes: Box[]): Promise<(string | null)[]> {
  const scale = 2;
  const view = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(view.width);
  canvas.height = Math.ceil(view.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) return boxes.map(() => null);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvas, canvasContext: ctx, viewport: view } as Parameters<PDFPageProxy["render"]>[0]).promise;
  const out = boxes.map((b) => {
    const w = Math.round((b.x2 - b.x) * scale);
    const h = Math.round((b.y2 - b.y) * scale);
    if (w < 24 || h < 24) return null;
    // At most 1600 pixels on the long side.
    const fit = Math.min(1, 1600 / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.round(w * fit);
    c.height = Math.round(h * fit);
    c.getContext("2d")!.drawImage(canvas, b.x * scale, b.y * scale, w, h, 0, 0, c.width, c.height);
    // Photos as JPEG, drawings as PNG.
    return c.width * c.height > 260_000 ? c.toDataURL("image/jpeg", 0.86) : c.toDataURL("image/png");
  });
  canvas.width = canvas.height = 0;
  return out;
}

// ---- running headers and footers ---------------------------------------------------------------

/** Lines at the top and bottom of a page, keyed by their words (numbers aside) and place. */
function edgeLines(scan: Scan): { key: string; pieces: Piece[]; number: boolean }[] {
  const band = scan.pieces.filter((p) => p.y < scan.H * 0.09 || p.y - p.size > scan.H * 0.91);
  const lines: Piece[][] = [];
  for (const p of [...band].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const line = lines.find((l) => Math.abs(l[0]!.y - p.y) < p.size * 0.4);
    if (line) line.push(p);
    else lines.push([p]);
  }
  return lines.map((l) => {
    l.sort((a, b) => a.x - b.x);
    const words = l
      .map((p) => p.text.trim())
      .join(" ")
      .toLowerCase()
      .replace(/\d+/g, "#")
      .replace(/\s+/g, " ");
    const top = l[0]!.y < scan.H / 2;
    return {
      key: `${top ? "top" : "foot"}|${Math.round(l[0]!.y / 4)}|${words}`,
      pieces: l,
      number: /^(page\s*)?#(\s*(of|\/)\s*#)?$|^[-–—]\s*#\s*[-–—]$|^[ivxlc]+$/i.test(words),
    };
  });
}

// ---- laying out a page ---------------------------------------------------------------------------

function layoutPage(scan: Scan, furniture: Set<Piece>): Item[] {
  const { index, W } = scan;
  const page = index;
  let pieces = scan.pieces.filter((p) => !furniture.has(p));

  // Ruled tables take their words.
  type Entry = { y: number; x: number; x2: number; seg?: Segment; pic?: { box: Box; src: string }; table?: Piece[][][] };
  const entries: Entry[] = [];
  for (const g of scan.grids) {
    const inside = pieces.filter((p) => centerIn(p, g.box));
    if (!inside.length) continue;
    pieces = pieces.filter((p) => !inside.includes(p));
    const rows: Piece[][][] = [];
    for (let r = 0; r + 1 < g.ys.length; r++) {
      const cells: Piece[][] = [];
      for (let c = 0; c + 1 < g.xs.length; c++) {
        const cell = { x: g.xs[c]!, y: g.ys[r]!, x2: g.xs[c + 1]!, y2: g.ys[r + 1]! };
        cells.push(joinLines(toSegments(inside.filter((p) => centerIn(p, cell))).map((seg) => seg.pieces)));
      }
      if (cells.some((c) => c.length)) rows.push(cells);
    }
    if (rows.length) entries.push({ y: g.box.y, x: g.box.x, x2: g.box.x2, table: rows });
  }

  const segments = toSegments(pieces);
  // A drawn bullet just before a line makes it a list item.
  for (const s of segments)
    if (scan.dots.some((d) => d.x2 <= s.x + 2 && d.x2 >= s.x - s.size * 2.6 && (d.y + d.y2) / 2 <= s.y + 1 && (d.y + d.y2) / 2 >= s.y - s.size * 0.9)) s.bullet = true;

  for (const seg of segments) entries.push({ y: seg.y, x: seg.x, x2: seg.x2, seg });
  for (const pic of scan.pictures) entries.push({ y: pic.box.y2, x: pic.box.x, x2: pic.box.x2, pic });

  // Two columns side by side, only where both actually hold text.
  const gutter = findGutter(segments, W);
  const regions: [number, number][] = [];
  if (gutter !== null) {
    const runs = (side: Segment[]) => {
      const out: [number, number][] = [];
      for (const s of [...side].sort((a, b) => a.y - b.y)) {
        const last = out[out.length - 1];
        if (last && s.y - last[1] < s.size * 2.6) last[1] = s.y;
        else out.push([s.y - s.size, s.y]);
      }
      return out;
    };
    const left = runs(segments.filter((s) => s.x2 <= gutter + 3));
    const right = runs(segments.filter((s) => s.x >= gutter - 3));
    for (const l of left) for (const r of right) if (l[0] <= r[1] + 12 && r[0] <= l[1] + 12) regions.push([Math.min(l[0], r[0]) - 2, Math.max(l[1], r[1]) + 2]);
  }
  const columnOf = (e: Entry) => {
    if (gutter === null) return 0;
    const inRegion = regions.some(([a, b]) => e.y >= a && e.y <= b);
    if (!inRegion) return 0;
    return e.x2 <= gutter + 3 ? 1 : e.x >= gutter - 3 ? 2 : 0;
  };

  // Bands between things that span the page: the left column, then the right.
  const ordered: Entry[] = [];
  {
    let band: Entry[] = [];
    const flush = () => {
      for (const col of [1, 2]) ordered.push(...band.filter((e) => columnOf(e) === col));
      band = [];
    };
    for (const e of [...entries].sort((a, b) => a.y - b.y || a.x - b.x)) {
      if (columnOf(e) === 0) {
        flush();
        ordered.push(e);
      } else band.push(e);
    }
    flush();
  }

  // The column's edges, for telling a short last line and an indent.
  const bounds = (col: number) => {
    const segs = segments.filter((s) => columnOf({ y: s.y, x: s.x, x2: s.x2 }) === col && s.pieces.length > 1);
    if (!segs.length) return { left: 0, right: W };
    return { left: median(segs.map((s) => s.x), 0), right: Math.max(...segs.map((s) => s.x2)) };
  };
  const colBounds = [bounds(0), bounds(1), bounds(2)];
  const line = (seg: Segment): Item => {
    const b = colBounds[columnOf({ y: seg.y, x: seg.x, x2: seg.x2 })]!;
    return { kind: "line", seg, page, left: b.left, right: b.right };
  };

  const items: Item[] = [];
  let i = 0;
  while (i < ordered.length) {
    const e = ordered[i]!;
    if (e.pic) {
      items.push({ kind: "image", src: e.pic.src, page });
      i++;
      continue;
    }
    if (e.table) {
      items.push({ kind: "table", rows: e.table, page });
      i++;
      continue;
    }
    // Rows on one baseline become a table when their cells line up over two rows or more.
    const row = rowAt(ordered, i);
    if (row.length >= 2) {
      const rows: Segment[][] = [row];
      let j = i + row.length;
      while (j < ordered.length) {
        const next = rowAt(ordered, j);
        if (next.length < 2 || !aligned(rows, next) || next[0]!.y - rows[rows.length - 1]![0]!.y > next[0]!.size * 3.2) break;
        rows.push(next);
        j += next.length;
      }
      if (rows.length >= 2) {
        items.push({ kind: "table", rows: alignedRows(rows), page });
        i = j;
        continue;
      }
      // One row of cells (a label and its value, a contents line): one line.
      const merged: Segment = {
        pieces: row.flatMap((s, k) => (k ? [{ ...s.pieces[0]!, text: " " + s.pieces[0]!.text.trimStart() }, ...s.pieces.slice(1)] : s.pieces)),
        x: row[0]!.x,
        x2: row[row.length - 1]!.x2,
        y: row[0]!.y,
        size: Math.max(...row.map((s) => s.size)),
        bullet: !!row[0]!.bullet,
      };
      items.push(line(merged));
      i += row.length;
      continue;
    }
    items.push(line(e.seg!));
    i++;
  }
  return items;
}

/** The segments on the same baseline as ordered[i], in order (all consecutive in `ordered`). */
function rowAt(ordered: { seg?: Segment }[], i: number): Segment[] {
  const first = ordered[i]?.seg;
  if (!first) return [];
  const row = [first];
  for (let j = i + 1; j < ordered.length; j++) {
    const s = ordered[j]!.seg;
    if (!s || Math.abs(s.y - first.y) > first.size * 0.4 || s.x < row[row.length - 1]!.x2) break;
    row.push(s);
  }
  return row;
}

/** Whether a row's cells start where the table's columns do. */
function aligned(rows: Segment[][], next: Segment[]): boolean {
  const starts = rows.flatMap((r) => r.map((s) => s.x));
  const tol = next[0]!.size * 1.2;
  const hits = next.filter((s) => starts.some((x) => Math.abs(x - s.x) < tol)).length;
  return hits >= Math.max(2, next.length - 1);
}

/** Lines of words as one run of text (a space where each line ends). */
function joinLines(lines: Piece[][]): Piece[] {
  return lines.flatMap((line, k) => (k && line[0] ? [{ ...line[0], text: " " + line[0].text.trimStart() }, ...line.slice(1)] : line));
}

/** Rows of segments into rows of cells, by where the cells start. */
function alignedRows(rows: Segment[][]): Piece[][][] {
  const starts = distinct(
    rows.flatMap((r) => r.map((s) => s.x)),
    rows[0]![0]!.size * 1.2,
  ).slice(0, 10);
  const colOf = (x: number) => starts.reduce((best, s, k) => (Math.abs(s - x) < Math.abs(starts[best]! - x) ? k : best), 0);
  return rows.map((r) => {
    const cells: Piece[][][] = starts.map(() => []);
    for (const s of r) cells[colOf(s.x)]!.push(s.pieces);
    return cells.map(joinLines);
  });
}

/** Words into segments: same baseline, close together; small raised words join as superscript. */
function toSegments(pieces: Piece[]): Segment[] {
  const typical = median(
    pieces.map((p) => p.size),
    10,
  );
  // Small words: footnote markers and the like, which sit above (or below) a line's baseline.
  const isSmall = (p: Piece) => (p.size < typical * 0.9 && p.text.trim().length <= 4) || p.size < typical * 0.72;
  const small = pieces.filter(isSmall);
  const normal = pieces.filter((p) => !isSmall(p)).sort((a, b) => a.y - b.y || a.x - b.x);

  const lines: Piece[][] = [];
  for (const p of normal) {
    const line = lines.find((l) => Math.abs(l[0]!.y - p.y) < Math.min(l[0]!.size, p.size) * 0.35);
    if (line) line.push(p);
    else lines.push([p]);
  }
  const loose: Piece[] = [];
  for (const p of small) {
    const line = lines.find((l) => {
      const base = l[0]!.y;
      const size = l[0]!.size;
      const x = Math.min(...l.map((q) => q.x));
      const x2 = Math.max(...l.map((q) => q.x2));
      return p.y <= base + size * 0.35 && p.y >= base - size * 0.75 && p.x >= x - size && p.x <= x2 + size * 1.5;
    });
    if (!line) {
      loose.push(p);
      continue;
    }
    const base = line[0]!.y;
    if (p.text.trim().length <= 4 && p.y < base - line[0]!.size * 0.15) p.sup = true;
    else if (p.text.trim().length <= 4 && p.y > base + line[0]!.size * 0.1) p.sub = true;
    line.push(p);
  }
  for (const p of loose) {
    const line = lines.find((l) => Math.abs(l[0]!.y - p.y) < p.size * 0.4);
    if (line) line.push(p);
    else lines.push([p]);
  }

  const out: Segment[] = [];
  for (const line of lines) {
    line.sort((a, b) => a.x - b.x);
    let seg: Segment | undefined;
    for (const p of line) {
      const size = Math.max(p.size, seg?.size ?? 0);
      if (seg && p.x - seg.x2 < Math.max(size * 1.25, 10)) {
        // Words in pieces: a gap is a space unless the text already has one.
        const last = seg.pieces[seg.pieces.length - 1]!;
        const gap = p.x - last.x2;
        if (gap > Math.min(last.size, p.size) * 0.16 && !/\s$/.test(last.text) && !/^\s/.test(p.text) && !p.sup && !p.sub) p.text = " " + p.text;
        seg.pieces.push(p);
        seg.x2 = Math.max(seg.x2, p.x2);
        if (!p.sup && !p.sub) seg.size = Math.max(seg.size, p.size);
      } else {
        seg = { pieces: [p], x: p.x, x2: p.x2, y: p.y, size: p.size };
        out.push(seg);
      }
    }
  }
  // The baseline of a segment is that of its normal-size words.
  for (const s of out) {
    const main = s.pieces.filter((p) => !p.sup && !p.sub);
    if (main.length) s.y = median(main.map((p) => p.y), s.y);
  }
  return out.sort((a, b) => a.y - b.y || a.x - b.x);
}

/**
 * A gutter between two columns: an x where (almost) no segment crosses, with plenty of text on
 * both sides down a good part of the page. Null when the page is one column.
 */
function findGutter(segments: Segment[], width: number): number | null {
  const body = segments.filter((s) => s.pieces.reduce((n, p) => n + p.text.length, 0) > 3);
  if (body.length < 12) return null;
  const left = Math.min(...body.map((s) => s.x));
  const right = Math.max(...body.map((s) => s.x2));
  let best: { x: number; score: number } | null = null;
  for (let x = left + (right - left) * 0.3; x <= left + (right - left) * 0.7; x += 2) {
    let crossing = 0;
    let l = 0;
    let r = 0;
    let lTop = Infinity, lBottom = -Infinity, rTop = Infinity, rBottom = -Infinity;
    for (const s of body) {
      if (s.x < x - 3 && s.x2 > x + 3) crossing++;
      else if (s.x2 <= x + 3) {
        l++;
        lTop = Math.min(lTop, s.y);
        lBottom = Math.max(lBottom, s.y);
      } else {
        r++;
        rTop = Math.min(rTop, s.y);
        rBottom = Math.max(rBottom, s.y);
      }
    }
    const height = Math.min(lBottom - lTop, rBottom - rTop);
    // Both sides hold lines over a good stretch, and only a few things span the gap.
    if (l < 6 || r < 6 || crossing > body.length * 0.25 || height < 80) continue;
    // Prefer the middle of the empty strip.
    const score = Math.min(l, r) * 2 - crossing * 6;
    if (!best || score > best.score) best = { x, score };
  }
  return best && best.x > width * 0.2 && best.x < width * 0.8 ? best.x : null;
}

// ---- the whole document --------------------------------------------------------------------

type Styled = { type: "text"; text: string; styles: Record<string, boolean> };
type Inline = Styled | { type: "link"; href: string; content: Styled[] };

/** Words with their styles; neighbours with the same style and link merge. */
function inline(pieces: Piece[], drop: { bold?: boolean } = {}): Inline[] {
  const out: Inline[] = [];
  for (const p of pieces) {
    const styles: Record<string, boolean> = {};
    if (p.bold && !drop.bold) styles.bold = true;
    if (p.italic) styles.italic = true;
    if (p.mono) styles.code = true;
    if (p.sup) styles.superscript = true;
    if (p.sub) styles.subscript = true;
    let text = p.text;
    // A space starting a link belongs before it.
    if (p.href && /^\s/.test(text) && out.length) {
      push(out, " ", {}, undefined);
      text = text.trimStart();
    }
    push(out, text, styles, p.href);
  }
  for (const item of out) for (const r of item.type === "link" ? item.content : [item]) r.text = r.text.replace(/\s+/g, " ");
  const first = out[0];
  const r0 = first?.type === "link" ? first.content[0] : first;
  if (r0) r0.text = r0.text.trimStart();
  const last = out[out.length - 1];
  const rl = last?.type === "link" ? last.content[last.content.length - 1] : last;
  if (rl) rl.text = rl.text.trimEnd();
  return out.filter((i) => (i.type === "link" ? i.content.some((c) => c.text) : i.text));
}

function push(out: Inline[], text: string, styles: Record<string, boolean>, href: string | undefined) {
  const key = JSON.stringify(styles);
  const last = out[out.length - 1];
  const lastHref = last?.type === "link" ? last.href : undefined;
  const lastStyled = last?.type === "link" ? last.content[last.content.length - 1] : last;
  if (last && lastStyled && lastHref === href && JSON.stringify(lastStyled.styles) === key) {
    lastStyled.text += text;
    return;
  }
  const run: Styled = { type: "text", text, styles };
  if (href && last?.type === "link" && last.href === href) last.content.push(run);
  else if (href) out.push({ type: "link", href, content: [run] });
  else out.push(run);
}

const textOf = (pieces: Piece[]) => pieces.map((p) => p.text).join("").replace(/\s+/g, " ").trim();

interface Para {
  kind: "p" | "bullet" | "number" | "code";
  pieces: Piece[];
  lines: number;
  size: number;
  /** Text of each line (for code, which keeps its line breaks). */
  raw: string[];
  allBold: boolean;
  first: Item & { kind: "line" };
  last: Item & { kind: "line" };
}

/** Turns the laid-out pages into editor blocks. */
function assemble(items: Item[]): PartialBlock[] {
  const lines = items.filter((i): i is Item & { kind: "line" } => i.kind === "line");
  // Body text: the size most of the letters are set in.
  const bySize = new Map<number, number>();
  for (const l of lines)
    for (const p of l.seg.pieces) {
      if (p.sup || p.sub) continue;
      const k = Math.round(p.size * 2) / 2;
      bySize.set(k, (bySize.get(k) ?? 0) + p.text.length);
    }
  const body = [...bySize].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
  // The usual distance between two lines of body text.
  const gaps: number[] = [];
  for (let k = 1; k < lines.length; k++) {
    const a = lines[k - 1]!, b = lines[k]!;
    const d = b.seg.y - a.seg.y;
    if (a.page === b.page && Math.abs(a.seg.size - body) < 0.6 && Math.abs(b.seg.size - body) < 0.6 && d > 0 && d < body * 2.5) gaps.push(d);
  }
  const leading = median(gaps, body * 1.25);

  const blocks: PartialBlock[] = [];
  let para: Para | undefined;
  const flush = () => {
    if (!para) return;
    blocks.push(toBlock(para, body, !blocks.some((b) => b.type === "heading")));
    para = undefined;
  };

  for (const item of items) {
    if (item.kind === "image") {
      flush();
      blocks.push({ type: "image", props: { url: item.src } } as PartialBlock);
      continue;
    }
    if (item.kind === "table") {
      flush();
      blocks.push(tableBlock(item.rows));
      continue;
    }
    const seg = item.seg;
    const text = textOf(seg.pieces);
    if (!text) continue;
    const allMono = seg.pieces.every((p) => p.mono || !p.text.trim());
    const allBold = seg.pieces.every((p) => p.bold || !p.text.trim());
    const bullet = !!seg.bullet || (BULLET.test(text) && text.replace(BULLET, "").length > 0 && !/^[-–—]\s*\d/.test(text));
    const numbered = !bullet && NUMBERED.test(text) && text.replace(NUMBERED, "").trim().length > 1;
    const sizeChange = para ? Math.abs(seg.size - para.size) > Math.max(0.8, para.size * 0.12) : false;

    let joins = false;
    if (para && !bullet && !numbered && !sizeChange) {
      const prev = para.last;
      const gap = seg.y - prev.seg.y;
      const prevText = textOf(prev.seg.pieces);
      const prevShort = prev.seg.x2 < prev.right - (prev.right - prev.left) * 0.15;
      const prevEnds = /[.!?:;"”’)\]]$/.test(prevText);
      const continues = !prevEnds && /^[a-zà-ÿ(,;]/.test(text) && para.kind !== "code";
      if (para.kind === "code") joins = allMono && prev.page === item.page && gap > 0 && gap < leading * 1.6;
      else if (prev.page === item.page && gap > 0 && gap < leading * 1.45) {
        const indent = seg.x - prev.left;
        joins =
          !(prevShort && prevEnds) &&
          para.allBold === allBold &&
          // A first-line indent starts a paragraph (list items continue at their text's indent).
          !(para.kind === "p" && prevEnds && indent > body * 1.1 && seg.x > para.first.seg.x + body * 0.8);
      } else {
        // Over a page or column break: carry on when the sentence plainly does.
        joins = continues;
      }
    }

    if (joins && para) {
      const last = para.pieces[para.pieces.length - 1];
      const tail = last?.text ?? "";
      // "exam-" + "ple" → "example"; a real hyphen before a capital stays.
      if (/[A-Za-zÀ-ÿ][-­]$/.test(tail) && /^[a-zà-ÿ]/.test(text)) last!.text = tail.slice(0, -1);
      else if (last && !/\s$/.test(tail)) last.text += " ";
      para.pieces.push(...seg.pieces.map((p, k) => (k === 0 ? { ...p, text: p.text.trimStart() } : p)));
      para.raw.push(text);
      para.lines++;
      para.last = item;
      para.allBold &&= allBold;
      continue;
    }
    flush();
    para = {
      kind: allMono && text.length > 1 ? "code" : bullet ? "bullet" : numbered ? "number" : "p",
      pieces: seg.pieces.map((p) => ({ ...p })),
      lines: 1,
      size: seg.size,
      raw: [text],
      allBold,
      first: item,
      last: item,
    };
  }
  flush();
  return blocks;
}

function toBlock(p: Para, body: number, noHeadingYet: boolean): PartialBlock {
  if (p.kind === "code") return { type: "codeBlock", content: p.raw.join("\n") } as PartialBlock;
  if (p.kind === "bullet" || p.kind === "number") {
    // The marker itself goes: the list draws its own.
    const pieces = stripMarker(p.pieces, p.kind === "bullet" ? BULLET : NUMBERED);
    return { type: p.kind === "bullet" ? "bulletListItem" : "numberedListItem", content: inline(pieces) as never } as PartialBlock;
  }
  const text = textOf(p.pieces);
  const ratio = p.size / body;
  const short = text.length <= 160 && p.lines <= 3;
  let level = 0;
  if (short && ratio >= 1.55) level = 1;
  else if (short && ratio >= 1.24) level = 2;
  else if (short && p.lines <= 2 && (ratio >= 1.1 || (p.allBold && text.length <= 90 && !/[.,;:]$/.test(text) && /[A-Za-z]{2}/.test(text)))) level = 3;
  // One title at the top; later big headings are sections.
  if (level === 1 && !noHeadingYet && ratio < 1.9) level = 2;
  if (level) return { type: "heading", props: { level }, content: inline(p.pieces, { bold: true }) as never } as PartialBlock;
  return { type: "paragraph", content: inline(p.pieces) as never } as PartialBlock;
}

function stripMarker(pieces: Piece[], marker: RegExp): Piece[] {
  const out = pieces.map((p) => ({ ...p }));
  while (out.length) {
    const t = out[0]!.text.replace(/^\s+/, "");
    const m = t.match(marker);
    if (!m) break;
    const rest = t.slice(m[0].length);
    if (rest.trim()) out[0]!.text = rest;
    else out.shift();
    break;
  }
  return out;
}

function tableBlock(rows: Piece[][][]): PartialBlock {
  const cols = Math.max(...rows.map((r) => r.length));
  return {
    type: "table",
    content: {
      type: "tableContent",
      rows: rows.map((r) => ({
        cells: Array.from({ length: cols }, (_, c) => inline(r[c] ?? [])),
      })),
    },
  } as unknown as PartialBlock;
}

/**
 * The PDF as editor blocks. `onProgress` hears after each page. Throws when the PDF has no text
 * and no pictures at all.
 */
export async function pdfToBlocks(doc: PDFDocumentProxy, onProgress?: (p: ConvertProgress) => void): Promise<PartialBlock[]> {
  const { OPS } = await loadPdfJs();
  const scans: Scan[] = [];
  onProgress?.({ done: 0, pages: doc.numPages });
  for (let i = 0; i < doc.numPages; i++) {
    scans.push(await scanPage(doc, i, OPS as unknown as Record<string, number>));
    onProgress?.({ done: i + 1, pages: doc.numPages });
    // Let the loading animation breathe between pages.
    await new Promise((r) => setTimeout(r, 0));
  }

  // Running headers and footers: the same words in the same place on many pages; page numbers.
  const edges = scans.map(edgeLines);
  const seen = new Map<string, number>();
  for (const page of edges) for (const key of new Set(page.map((e) => e.key))) seen.set(key, (seen.get(key) ?? 0) + 1);
  const furniture = new Set<Piece>();
  for (const page of edges)
    for (const e of page) {
      const n = seen.get(e.key) ?? 0;
      if (e.number || (scans.length >= 2 && n >= 2 && n >= scans.length * 0.4)) for (const p of e.pieces) furniture.add(p);
    }

  const blocks = assemble(scans.flatMap((s) => layoutPage(s, furniture)));
  if (!blocks.length) throw new Error("Lumen found no text or pictures in this PDF.");
  return blocks;
}

