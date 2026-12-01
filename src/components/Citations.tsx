// Citing sources while writing: Ctrl+Alt+C (or the toolbar's quote-mark button) opens a picker of
// the project's sources; the chosen one goes in at the cursor as "(Smith 2020)", marked so
// compile writes it in the chosen style and adds it to the reference list.

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { Source } from "@lumen/shared/compile";
import { lumen } from "../db/client";
import type { LumenEditor } from "./Editor";
import { Icon } from "./Icon";
import { TextInput } from "./ui";

type Listed = Source & { id: string };

const short = (s: Source, page: string) => `(${s.authors[0]?.split(",")[0] ?? s.title.split(" ")[0] ?? "?"}${s.authors.length > 1 ? " et al." : ""} ${s.year || "n.d."}${page ? `, ${page}` : ""})`;

/** Opens the picker on Ctrl+Alt+C, or when `lumen:cite` is fired (the toolbar button). */
export function useCitations(editor: LumenEditor, pageId: string, editable: boolean) {
  const [projectId, setProjectId] = useState<string>();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let live = true;
    void lumen.writing.projectOf(pageId).then((p) => live && setProjectId(p?.id));
    return () => {
      live = false;
    };
  }, [pageId]);

  useEffect(() => {
    if (!editable || !projectId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && e.code === "KeyC" && editor.domElement?.contains(document.activeElement)) {
        e.preventDefault();
        setOpen(true);
      }
    };
    const onCite = () => editor.domElement?.contains(document.activeElement) && setOpen(true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("lumen:cite", onCite);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("lumen:cite", onCite);
    };
  }, [editor, editable, projectId]);

  const insert = (s: Listed, page: string) => {
    editor.insertInlineContent([{ type: "text", text: short(s, page), styles: { cite: page ? `${s.key}|${page}` : s.key } } as never, " "] as never);
    setOpen(false);
    editor.focus();
  };

  return {
    canCite: !!projectId,
    picker: open && projectId ? <CitePicker projectId={projectId} onPick={insert} onClose={() => (setOpen(false), editor.focus())} /> : null,
  };
}

function CitePicker({ projectId, onPick, onClose }: { projectId: string; onPick: (s: Listed, page: string) => void; onClose: () => void }) {
  const [sources, setSources] = useState<Listed[]>();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState("");
  const [index, setIndex] = useState(0);
  useEffect(() => void lumen.writing.sources(projectId).then(setSources), [projectId]);
  const shown = useMemo(() => {
    const q = query.toLowerCase();
    return (sources ?? []).filter((s) => !q || [s.key, s.title, s.year, ...s.authors].join(" ").toLowerCase().includes(q));
  }, [sources, query]);
  const pick = (s: Listed | undefined) => s && onPick(s, page.trim());

  return createPortal(
    <div className="animate-fade fixed inset-0 z-50 grid place-items-start justify-center pt-[16vh]" style={{ background: "var(--scrim)" }} onMouseDown={onClose}>
      <div className="surface animate-pop w-[min(560px,92vw)] rounded-[22px] p-3" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex gap-2">
          <TextInput
            autoFocus
            placeholder="Find a source: author, title, year"
            value={query}
            onChange={(e) => (setQuery(e.target.value), setIndex(0))}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") (e.preventDefault(), setIndex((i) => Math.min(shown.length - 1, i + 1)));
              else if (e.key === "ArrowUp") (e.preventDefault(), setIndex((i) => Math.max(0, i - 1)));
              else if (e.key === "Enter") pick(shown[index]);
              else if (e.key === "Escape") onClose();
            }}
          />
          <TextInput placeholder="Page" value={page} onChange={(e) => setPage(e.target.value)} className="!w-24" onKeyDown={(e) => e.key === "Enter" && pick(shown[index])} />
        </div>
        <div className="mt-2 max-h-[50vh] overflow-y-auto">
          {sources && !sources.length && (
            <div className="px-3 py-6 text-center text-[13px] text-muted">No sources yet. Add them in the project's overview, or import a BibTeX file there.</div>
          )}
          {shown.map((s, i) => (
            <button
              key={s.id}
              onMouseEnter={() => setIndex(i)}
              onClick={() => pick(s)}
              className={`flex w-full items-start gap-3 rounded-xl px-3 py-2 text-left ${i === index ? "bg-hover" : ""}`}
            >
              <Icon name={s.kind === "article" ? "newspaper" : s.kind === "web" ? "link" : "book-open"} size={16} className="mt-0.5 text-muted" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13.5px]">{s.title || "Untitled"}</span>
                <span className="block truncate text-[12px] text-muted">
                  {s.authors.map((a) => a.split(",")[0]).join(", ") || "No author"} · {s.year || "n.d."} · {s.key}
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}
