// Opening and converting files: a Word (.docx) or PDF file opens as a page; one-step
// conversions turn a PDF into a Word file and a Word file into a PDF.

import { useState } from "react";
import type { Space } from "@lumen/shared/schema/client";
import { lumen } from "../db/client";
import { exportPage } from "../lib/pageExport";
import { pickFile } from "../lib/files";
import { fullBlocks, openDocx, OPEN_ACCEPT } from "../lib/openFile";
import { openPdfDoc } from "../lib/pdf";
import { pdfToBlocks } from "../lib/pdfConvert";
import { openReader } from "../lib/reader";
import { OpenDocument } from "./reader/OpenDocument";
import { Icon } from "./Icon";
import { MenuItem, Popover, useToast } from "./ui";
import { DEFAULT_LAYOUT } from "@lumen/shared/compile";

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function OpenFilesButton({ space, onOpen }: { space: Space; onOpen: (id: string) => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [busy, setBusy] = useState<string>();
  const [picked, setPicked] = useState<{ name: string; bytes: Uint8Array }>();
  const toast = useToast();

  const run = async (label: string, task: () => Promise<void>) => {
    setAnchor(null);
    setBusy(label);
    try {
      await task();
    } catch (e) {
      toast(errorText(e), { tone: "error" });
    } finally {
      setBusy(undefined);
    }
  };

  // The file is picked here; how it looks and whether it's read or edited is asked next.
  const open = () =>
    run("Opening…", async () => {
      const file = await pickFile(OPEN_ACCEPT);
      if (!file) return;
      if (/\.doc$/i.test(file.name)) throw new Error("Old .doc files can't be opened. Save it as .docx in Word first.");
      setPicked(file);
    });

  // PDF → Word: the text becomes an editable page, saved as .docx (the page stays in Notes).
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
          ],
        },
      ]);
      const session = await lumen.openPage(id);
      try {
        await session.save(fullBlocks(blocks));
      } finally {
        session.close();
      }
      if (await exportPage(id, "docx")) toast("Saved as Word. It's also a page in your notes to edit.", { icon: "file-output" });
      onOpen(id);
    });

  // Word → PDF: opened as a page (so it can be checked and changed), then saved as PDF.
  const wordToPdf = () =>
    run("Converting…", async () => {
      const file = await pickFile(".docx");
      if (!file) return;
      const id = await openDocx(space, null, file);
      if (await exportPage(id, "pdf")) toast("Saved as PDF. It's also a page in your notes.", { icon: "file-output" });
      onOpen(id);
    });

  return (
    <>
      {picked && (
        <OpenDocument
          space={space}
          parentId={null}
          file={picked}
          onCancel={() => setPicked(undefined)}
          onError={(m) => toast(m, { tone: "error" })}
          onDone={(id, mode) => {
            setPicked(undefined);
            // Reading opens over everything; the page stays behind it to come back to.
            onOpen(id);
            if (mode === "read") openReader(id);
          }}
        />
      )}
      <button
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-muted transition-colors hover:bg-hover hover:text-fg"
      >
        <Icon name={busy ? "loader-circle" : "folder-open"} size={16} className={busy ? "animate-spin" : ""} />
        <span className="flex-1">{busy ?? "Open Word, PDF or ePub…"}</span>
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={260}>
          <MenuItem icon="folder-open" label="Open a Word, PDF or ePub file" onClick={() => void open()} />
          <MenuItem icon="file-output" label="Convert PDF to Word" onClick={() => void pdfToWord()} />
          <MenuItem icon="file-output" label="Convert Word to PDF" onClick={() => void wordToPdf()} />
        </Popover>
      )}
    </>
  );
}
