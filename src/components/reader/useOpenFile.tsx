// Opening a PDF, Word or ePub file from anywhere (Home, Reading, Documents, or Windows' "Open
// with"): pick it, then the questions in OpenDocument, then go where it belongs: Reading to read
// it, Documents to edit or mark it up. Several files (from Windows) are asked about one by one.

import { useState } from "react";
import { pickFile } from "../../lib/files";
import { OPEN_ACCEPT, type OpenIntent } from "../../lib/openFile";
import { useNav } from "../../shell/nav";
import { useSections } from "../../shell/Rail";
import type { ShellCtx } from "../../shell/Shell";
import { useToast } from "../ui";
import { OpenDocument } from "./OpenDocument";

export function useOpenFile(ctx: Pick<ShellCtx, "space">, intent?: OpenIntent) {
  const nav = useNav();
  const toast = useToast();
  // With only one of Reading and Documents ticked, there's nothing to ask.
  const sections = useSections();
  const only: OpenIntent | undefined = !sections.includes("documents") ? "read" : !sections.includes("reading") ? "edit" : undefined;
  const [queue, setQueue] = useState<{ name: string; bytes: Uint8Array }[]>([]);
  const picked = queue[0];
  const next = () => setQueue((q) => q.slice(1));
  /** Asks about these files (after any already waiting). */
  const offer = (files: { name: string; bytes: Uint8Array }[]) => {
    const old = files.filter((f) => /\.doc$/i.test(f.name));
    if (old.length) toast("Old .doc files can't be opened. Save it as .docx in Word first.", { tone: "error" });
    const rest = files.filter((f) => !old.includes(f));
    if (rest.length) setQueue((q) => [...q, ...rest]);
  };
  const pick = async () => {
    try {
      const file = await pickFile(OPEN_ACCEPT);
      if (file) offer([file]);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), { tone: "error" });
    }
  };
  const dialog = picked ? (
    <OpenDocument
      key={`${queue.length}:${picked.name}`}
      space={ctx.space}
      parentId={null}
      file={picked}
      intent={intent ?? only}
      onCancel={next}
      onError={(m) => toast(m, { tone: "error" })}
      onDone={(id, mode) => {
        next();
        if (mode === "read") nav.go({ section: "reading", pageId: id });
        else nav.go({ section: "documents", docId: id });
      }}
    />
  ) : null;
  return { pick, offer, dialog };
}
