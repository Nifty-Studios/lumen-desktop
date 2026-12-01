// Turning a manuscript (a project's draft, or one page) into file bytes. The writers live in
// @lumen/shared/compile; pdfmake and its font metrics load only when a PDF is made.

import type { Format, Manuscript, PdfMakeLike } from "@lumen/shared/compile";

let pdfMakeReady: Promise<PdfMakeLike> | undefined;

/** pdfmake with the Times, Helvetica and Courier metrics, loaded once. */
export function loadPdfMake(): Promise<PdfMakeLike> {
  pdfMakeReady ??= (async () => {
    const mod = (await import("pdfmake/build/pdfmake")) as unknown as { default: PdfMakeLike & { addFontContainer(c: unknown): void } };
    const pdfMake = mod.default;
    const fonts = await Promise.all([import("pdfmake/build/standard-fonts/Times"), import("pdfmake/build/standard-fonts/Courier"), import("pdfmake/build/standard-fonts/Helvetica")]);
    for (const f of fonts) pdfMake.addFontContainer((f as { default: unknown }).default);
    return pdfMake;
  })();
  return pdfMakeReady;
}

export async function render(m: Manuscript, format: Format): Promise<Uint8Array> {
  const c = await import("@lumen/shared/compile");
  const text = (s: string) => new TextEncoder().encode(s);
  switch (format) {
    case "md":
      return text(c.toMarkdown(m));
    case "txt":
      return text(c.toText(m));
    case "html":
      return text(c.toHtml(m));
    case "fountain":
      return text(c.toFountain(m));
    case "fdx":
      return text(c.toFdx(m));
    case "epub":
      return c.toEpub(m);
    case "docx":
      return c.toDocx(m);
    case "pdf":
      return c.toPdf(m, await loadPdfMake());
  }
}

/** A file name from a title (no characters Windows or Linux refuse). */
export const fileName = (title: string) => title.replace(/[\/:*?"<>|]+/g, "").trim() || "Untitled";
