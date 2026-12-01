// A project's sources, on its overview: everything that can be cited, with a form to add or
// change one and a BibTeX import (Zotero, Mendeley and Google Scholar all export .bib).

import { useState } from "react";
import { createPortal } from "react-dom";
import { reference, type Source } from "@lumen/shared/compile";
import type { Binder } from "@lumen/shared/client";
import { lumen } from "../../db/client";
import { useLive } from "../../data/hooks";
import { ScenePerch } from "../../ambient/Scene";
import { Icon } from "../../components/Icon";
import { Select, TextInput, useToast } from "../../components/ui";
import { pickFile } from "../../lib/files";

type Listed = Source & { id: string };

const KINDS: { value: Source["kind"]; label: string }[] = [
  { value: "book", label: "Book" },
  { value: "article", label: "Journal article" },
  { value: "chapter", label: "Chapter in a book" },
  { value: "web", label: "Web page" },
  { value: "thesis", label: "Thesis" },
  { value: "report", label: "Report" },
  { value: "other", label: "Other" },
];

const blank = (): Source => ({ key: "", kind: "book", authors: [], title: "", year: "", container: "", publisher: "", volume: "", issue: "", pages: "", url: "", doi: "" });

/** Renders a reference with its *italic* parts. */
function Reference({ text }: { text: string }) {
  return (
    <>
      {text.split("*").map((t, i) => (i % 2 ? <em key={i}>{t}</em> : <span key={i}>{t}</span>))}
    </>
  );
}

export function SourcesSection({ binder }: { binder: Binder }) {
  const id = binder.project.id;
  const sources = useLive(() => lumen.writing.sources(id), [id]) ?? [];
  const [editing, setEditing] = useState<Listed | "new" | null>(null);
  const toast = useToast();
  const editable = binder.project.editable;

  return (
    <section className="mt-6 rounded-[24px] p-5" style={{ background: "var(--hover)" }}>
      <div className="mb-3 flex items-center gap-2">
        <h3 className="flex-1 text-[12px] font-medium tracking-[0.14em] text-muted uppercase">Sources · {sources.length}</h3>
        {editable && (
          <>
            <button
              onClick={async () => {
                const file = await pickFile(".bib,.bibtex,.txt");
                if (!file) return;
                const n = await lumen.writing.importBibtex(id, new TextDecoder().decode(file.bytes));
                toast(n ? `Added ${n} ${n === 1 ? "source" : "sources"}` : "Nothing new in that file", { icon: "library" });
              }}
              className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12.5px] text-muted hover:bg-active hover:text-fg"
            >
              <Icon name="import" size={14} /> Import BibTeX
            </button>
            <button onClick={() => setEditing("new")} className="flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12.5px] text-accent hover:bg-active">
              <Icon name="plus" size={14} /> Add source
            </button>
          </>
        )}
      </div>
      {sources.length ? (
        <div className="space-y-1">
          {sources.map((s) => (
            <button key={s.id} onClick={() => editable && setEditing(s)} className="block w-full rounded-xl px-3 py-2 text-left text-[13.5px] leading-snug hover:bg-active">
              <Reference text={reference(s, "apa")} />
              <span className="ml-2 text-[11.5px] text-faint">{s.key}</span>
            </button>
          ))}
        </div>
      ) : (
        <p className="text-[13px] text-muted">Add the books, articles and pages you cite. In the text, press Ctrl Alt C to cite one; Compile writes the citations and the reference list in APA, MLA or Chicago.</p>
      )}
      {editing && <SourceDialog projectId={id} source={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

function SourceDialog({ projectId, source, onClose }: { projectId: string; source: Listed | undefined; onClose: () => void }) {
  const [s, setS] = useState<Source>(source ?? blank());
  const [authors, setAuthors] = useState((source?.authors ?? []).join("; "));
  const set = (patch: Partial<Source>) => setS((x) => ({ ...x, ...patch }));
  const save = async () => {
    const list = authors
      .split(/;|\n/)
      .map((a) => a.trim())
      .filter(Boolean)
      .map((a) => (a.includes(",") ? a : a.split(" ").length > 1 ? `${a.split(" ").pop()}, ${a.split(" ").slice(0, -1).join(" ")}` : a));
    const existing = await lumen.writing.sources(projectId);
    const taken = new Set(existing.filter((x) => x.id !== source?.id).map((x) => x.key));
    const { makeKey } = await import("@lumen/shared/writing");
    const key = s.key && !taken.has(s.key) ? s.key : makeKey({ authors: list, year: s.year }, taken);
    await lumen.writing.saveSource(projectId, { ...s, key, authors: list }, source?.id);
    onClose();
  };
  const field = (label: string, key: keyof Source, placeholder = "") => (
    <label className="block">
      <span className="mb-1 block text-[11.5px] text-faint">{label}</span>
      <TextInput value={String(s[key] ?? "")} placeholder={placeholder} onChange={(e) => set({ [key]: e.target.value } as Partial<Source>)} />
    </label>
  );
  return createPortal(
    <div className="animate-fade fixed inset-0 z-50 grid place-items-center p-6" style={{ background: "var(--scrim)" }} onMouseDown={onClose}>
      <ScenePerch />
      <div className="surface animate-pop max-h-[90vh] w-[min(560px,94vw)] overflow-y-auto rounded-[28px] p-7" onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="mb-4 font-serif text-[24px] font-semibold">{source ? "Source" : "Add a source"}</h2>
        <div className="mb-3">
          <span className="mb-1 block text-[11.5px] text-faint">Kind</span>
          <Select value={s.kind} options={KINDS} onChange={(kind) => set({ kind })} />
        </div>
        <label className="mb-3 block">
          <span className="mb-1 block text-[11.5px] text-faint">Authors (separate with ;)</span>
          <TextInput value={authors} placeholder="Jane Smith; John Doe" onChange={(e) => setAuthors(e.target.value)} />
        </label>
        <div className="mb-3 grid grid-cols-[1fr_90px] gap-2">
          {field("Title", "title")}
          {field("Year", "year", "2024")}
        </div>
        <div className="mb-3 grid grid-cols-2 gap-2">
          {field(s.kind === "article" ? "Journal" : s.kind === "chapter" ? "Book" : s.kind === "web" ? "Website" : "Series or collection", "container")}
          {field(s.kind === "thesis" ? "University" : "Publisher", "publisher")}
        </div>
        <div className="mb-3 grid grid-cols-3 gap-2">
          {field("Volume", "volume")}
          {field("Issue", "issue")}
          {field("Pages", "pages", "45–67")}
        </div>
        <div className="mb-3 grid grid-cols-2 gap-2">
          {field("DOI", "doi", "10.1000/…")}
          {field("Link", "url", "https://")}
        </div>
        {field("Citation key", "key", "made for you")}
        <div className="mt-6 flex items-center gap-2">
          {source && (
            <button
              onClick={async () => {
                await lumen.setPageAlive(source.id, false);
                onClose();
              }}
              className="rounded-xl px-3 py-2 text-[13px] text-danger hover:bg-hover"
            >
              Remove
            </button>
          )}
          <span className="flex-1" />
          <button onClick={onClose} className="rounded-xl px-4 py-2 text-[13.5px] text-muted hover:bg-hover hover:text-fg">
            Cancel
          </button>
          <button onClick={() => void save()} className="rounded-xl bg-accent px-4 py-2 text-[13.5px] font-medium text-accent-fg hover:brightness-110">
            Save
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
