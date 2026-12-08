// Reading a document (PDF, Word, ePub) on white paper or on the theme.
//
// The choice is a page setting, `format.reading` ("paper" | "theme"; paper by default), so it
// follows the document to every device. On the theme, Word and ePub pages simply drop the white
// sheet (CSS `.paper-theme`). A PDF is a picture of a page, so each page is recolored after
// pdf.js draws it: neutral (black/grey) ink becomes the theme's text color, white becomes
// see-through, colored ink keeps its color with the white taken out.
//
// That only works for text and line art. Photos, smooth shadings and colorful diagrams turn
// into a muddy negative, so `pagePictures` looks through the page's drawing instructions first,
// and such pages are flagged and stay on paper unless the reader asks for them one by one.

import { useEffect, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { lumen } from "../db/client";
import { loadPdfJs } from "./pdf";

export type Reading = "paper" | "theme";

export const readingOf = (format: Record<string, unknown> | undefined): Reading => (format?.reading === "theme" ? "theme" : "paper");

export const setReading = (pageId: string, reading: Reading) =>
  lumen.store.write([{ table: "block", id: pageId, changes: [{ path: ["format", "reading"], value: reading }] }]);

/** The theme's text color as [r, g, b]; follows the sky (the provider rewrites `--text`). */
export function useInk(): [number, number, number] {
  const read = () => toRgb(getComputedStyle(document.documentElement).getPropertyValue("--text").trim() || "#e8e8ea");
  const [ink, setInk] = useState(read);
  useEffect(() => {
    const obs = new MutationObserver(() => {
      const next = read();
      setInk((prev) => (prev.join() === next.join() ? prev : next));
    });
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class", "data-scene"] });
    return () => obs.disconnect();
  }, []);
  return ink;
}

let probe: CanvasRenderingContext2D | null = null;
function toRgb(color: string): [number, number, number] {
  probe ??= document.createElement("canvas").getContext("2d");
  if (!probe) return [232, 232, 234];
  probe.fillStyle = "#000";
  probe.fillStyle = color; // normalizes any CSS color to #rrggbb or rgba()
  const c = probe.fillStyle;
  if (c.startsWith("#")) return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)) as [number, number, number];
  const m = c.match(/[\d.]+/g)?.map(Number) ?? [232, 232, 234];
  return [m[0]!, m[1]!, m[2]!];
}

/**
 * Turns a page pdf.js drew on white into ink on glass, in place. `holes` (fractions of the page)
 * are cleared: text replaced in "Edit text" sits there, drawn by the app over the gap.
 */
export function recolor(canvas: HTMLCanvasElement, ink: [number, number, number], holes: { x: number; y: number; w: number; h: number }[] = []) {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  const { width, height } = canvas;
  const img = ctx.getImageData(0, 0, width, height);
  const d = img.data;
  const [ir, ig, ib] = ink;
  // Colored ink is lifted toward the theme's ink when it sits too close to the background
  // (dark blue links on a dark theme), keeping its hue.
  const lum = (r: number, g: number, b: number) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  const background = lum(ir, ig, ib) > 0.5 ? 0.12 : 0.92;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    // How far from white this pixel is (0 = paper, 1 = full ink).
    const cover = (255 - min) / 255;
    if (cover < 0.02) {
      d[i + 3] = 0;
      continue;
    }
    if (max - min < 48) {
      // Black or grey: the theme's ink, as strong as the original was dark.
      d[i] = ir;
      d[i + 1] = ig;
      d[i + 2] = ib;
      d[i + 3] = Math.min(255, Math.round(cover * 1.1 * 255));
    } else {
      // Colored (links, headings, highlights): keep the color, take the white out of it.
      let cr = 255 - (255 - r) / cover;
      let cg = 255 - (255 - g) / cover;
      let cb = 255 - (255 - b) / cover;
      const lift = Math.min(0.7, Math.max(0, (0.5 - Math.abs(lum(cr, cg, cb) - background)) / 0.5));
      cr += (ir - cr) * lift;
      cg += (ig - cg) * lift;
      cb += (ib - cb) * lift;
      d[i] = Math.round(cr);
      d[i + 1] = Math.round(cg);
      d[i + 2] = Math.round(cb);
      d[i + 3] = Math.round(cover * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  for (const h of holes) ctx.clearRect(h.x * width, h.y * height, h.w * width, h.h * height);
}

export type PictureKind = "photo" | "shading" | "diagram";

const pictureCache = new WeakMap<PDFDocumentProxy, Map<number, Promise<PictureKind | null>>>();

/**
 * Whether a page holds something that won't survive recoloring, read from its drawing
 * instructions (no pixels): a sizeable image, a smooth shading, or a drawing in several colors.
 * Small images (logos, bullets, signatures) and one or two accent colors don't count.
 */
export function pagePictures(doc: PDFDocumentProxy, index: number): Promise<PictureKind | null> {
  let pages = pictureCache.get(doc);
  if (!pages) pictureCache.set(doc, (pages = new Map()));
  let found = pages.get(index);
  if (!found) {
    found = (async () => {
      const { OPS } = await loadPdfJs();
      const page = await doc.getPage(index + 1);
      const view = page.getViewport({ scale: 1 });
      const area = view.width * view.height;
      const list = await page.getOperatorList();
      const colors = new Set<string>();
      let paths = 0;
      for (let i = 0; i < list.fnArray.length; i++) {
        const fn = list.fnArray[i];
        const args = list.argsArray[i] as unknown[] | null;
        if (fn === OPS.paintImageXObject || fn === OPS.paintInlineImageXObject || fn === OPS.paintImageXObjectRepeat) {
          // The image's own pixel size is a fair stand-in for how much of the page it covers.
          const w = Number(args?.[1]) || 0;
          const h = Number(args?.[2]) || 0;
          if (w * h > Math.max(40_000, area * 0.04)) return "photo";
        } else if (fn === OPS.shadingFill) {
          return "shading";
        } else if (fn === OPS.setFillRGBColor || fn === OPS.setStrokeRGBColor) {
          const c = colorKey(args);
          if (c) colors.add(c);
        } else if (fn === OPS.constructPath) {
          paths++;
        }
      }
      return colors.size >= 4 && paths >= 30 ? "diagram" : null;
    })().catch(() => null);
    pages.set(index, found);
  }
  return found;
}

/** A non-grey color from a setFill/StrokeRGBColor op (pdf.js passes "#rrggbb" or 0-255 numbers). */
function colorKey(args: unknown[] | null): string | null {
  if (!args) return null;
  let rgb: number[];
  if (typeof args[0] === "string") {
    const h = args[0];
    rgb = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  } else rgb = args.slice(0, 3).map(Number);
  if (rgb.some((v) => Number.isNaN(v))) return null;
  if (Math.max(...rgb) - Math.min(...rgb) < 40) return null; // grey
  return rgb.map((v) => Math.round(v / 32)).join(",");
}

export const PICTURE_NOTE: Record<PictureKind, string> = {
  photo: "This page has a photo or picture",
  shading: "This page has shaded artwork",
  diagram: "This page has a colorful diagram",
};
