// Opening and converting files, on Home: a PDF, Word or ePub file opens to read (Reading) or to
// edit (Documents) after the questions in OpenDocument; one-step conversions turn a PDF into a
// Word file and a Word file into a PDF (each also kept as a document to change).
import { useState } from "react";
import type { Space } from "@lumen/shared/schema/client";
import { DEFAULT_LAYOUT } from "@lumen/shared/compile";
import { lumen } from "../db/client";
import { exportPage } from "../lib/pageExport";
import { pickFile } from "../lib/files";
import { fullBlocks, openDocx } from "../lib/openFile";
import { openPdfDoc } from "../lib/pdf";
import { pdfToBlocks } from "../lib/pdfConvert";
import { useOpenFile } from "./reader/useOpenFile";
import { Icon } from "./Icon";
import { useToast } from "./ui";

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** The two one-step conversions; `busy` says what's running. */
export function useConverters(space: Space, onOpen: (id: string) => void) {
  const [busy, setBusy] = useState<string>();
  const toast = useToast();
  const run = async (label: string, task: () => Promise<void>) => {
    setBusy(label);
    try {
      await task();
    } catch (e) {
      toast(errorText(e), { tone: "error" });
    } finally {
      setBusy(undefined);
    }
  };
  // PDF → Word: the text becomes a document, saved as .docx.
  const pdfToWord = () =>
    run("Converting…", async () => {
      const file = await pickFile(".pdf,application/pdf");
      if (!file) return;
      setBusy("Lifting the words…");
      const blocks = await pdfToBlocks(await openPdfDoc(file.bytes), (p) => setBusy(`Converting page ${Math.min(p.done + 1, p.pages)} of ${p.pages}…`));
      if (!blocks.length) throw new Error("No text found in that PDF (it may be scanned pages).");
      const id = await lumen.createPage(space, null);
      await lumen.store.write([
        {
          table: "block",
          id,
          changes: [
            { path: ["properties"], value: { title: [{ text: file.name.replace(/\.pdf$/i, "") }] } },
            { path: ["format", "layout"], value: { ...DEFAULT_LAYOUT, showTitle: false } as never },
            { path: ["format", "document"], value: true as never },
          ],
        },
      ]);
      const session = await lumen.openPage(id);
      try {
        await session.save(fullBlocks(blocks));
      } finally {
        session.close();
      }
      if (await exportPage(id, "docx")) toast("Saved as Word. It's also in Documents to change.", { icon: "file-output" });
      onOpen(id);
    });
  // Word → PDF: opened as a document (so it can be checked and changed), then saved as PDF.
  const wordToPdf = () =>
    run("Converting…", async () => {
      const file = await pickFile(".docx");
      if (!file) return;
      const id = await openDocx(space, null, file);
      if (await exportPage(id, "pdf")) toast("Saved as PDF. It's also in Documents to change.", { icon: "file-output" });
      onOpen(id);
    });
  return { busy, pdfToWord, wordToPdf };
}

/** Home's "Open a file" card body. */
export function OpenFilePanel({ space, onOpen, editable }: { space: Space; onOpen: (id: string) => void; editable: boolean }) {
  const { pick, dialog } = useOpenFile({ space });
  const { busy, pdfToWord, wordToPdf } = useConverters(space, onOpen);
  return (
    <>
      <button onClick={() => void pick()} className="flex w-full items-center gap-4 rounded-[18px] px-4 py-4 text-left transition-colors hover:bg-active">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-accent text-accent-fg">
          <Icon name="folder-open" size={20} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[14.5px] font-semibold">Open a PDF, Word or ePub file</span>
          <span className="mt-0.5 block text-[12.5px] text-muted">Read it in Reading, or edit it in Documents. Lumen asks which.</span>
        </span>
        <Icon name="arrow-right" size={16} className="text-muted" />
      </button>
      {editable && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 px-1">
          {busy ? (
            <span className="flex items-center gap-2 px-2 py-1 text-[12.5px] text-muted">
              <Icon name="loader-circle" size={14} className="animate-spin" /> {busy}
            </span>
          ) : (
            <>
              <button onClick={() => void pdfToWord()} className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12.5px] text-muted hover:bg-hover hover:text-fg">
                <Icon name="file-output" size={14} /> PDF to Word
              </button>
              <button onClick={() => void wordToPdf()} className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12.5px] text-muted hover:bg-hover hover:text-fg">
                <Icon name="file-output" size={14} /> Word to PDF
              </button>
            </>
          )}
        </div>
      )}
      {dialog}
    </>
  );
}
