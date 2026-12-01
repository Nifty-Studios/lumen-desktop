// Compile: pick a preset and a format, adjust the few things that matter, see the opening of
// the result, and save it. Lumen snapshots nothing here; compiling never changes the project.

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { buildManuscript, FORMAT_INFO, htmlItems, manuscriptCss, PRESETS, presetFor, type CompileOptions, type Format, type Manuscript, type PdfMakeLike, type PresetId } from "@lumen/shared/compile";
import type { Binder } from "@lumen/shared/client";
import type { CompileSource } from "@lumen/shared/compile";
import { lumen } from "../../db/client";
import { useAccount } from "../../data/hooks";
import { ScenePerch } from "../../ambient/Scene";
import { Icon } from "../../components/Icon";
import { Segmented, TextInput, Toggle, useToast } from "../../components/ui";
import { saveBytes } from "../../lib/files";

let pdfMakeReady: Promise<PdfMakeLike> | undefined;
/** pdfmake (and its Times and Courier metrics) load only when a PDF is made. */
function loadPdfMake(): Promise<PdfMakeLike> {
  pdfMakeReady ??= (async () => {
    const mod = (await import("pdfmake/build/pdfmake")) as unknown as { default: PdfMakeLike & { addFontContainer(c: unknown): void; setFonts(f: unknown): void } };
    const pdfMake = mod.default;
    const [times, courier] = await Promise.all([import("pdfmake/build/standard-fonts/Times"), import("pdfmake/build/standard-fonts/Courier")]);
    pdfMake.addFontContainer((times as { default: unknown }).default);
    pdfMake.addFontContainer((courier as { default: unknown }).default);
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

const fileName = (title: string) => title.replace(/[\\/:*?"<>|]+/g, "").trim() || "Manuscript";

export function CompileDialog({ binder, onClose }: { binder: Binder; onClose: () => void }) {
  const { user } = useAccount();
  const toast = useToast();
  const [source, setSource] = useState<CompileSource>();
  const [presetId, setPresetId] = useState<PresetId>(() => presetFor(binder.project.meta.kind));
  const preset = PRESETS.find((p) => p.id === presetId)!;
  const [format, setFormat] = useState<Format>(preset.formats[0]!);
  const [opts, setOpts] = useState<CompileOptions>(() => ({ ...preset.options, title: binder.project.title, author: user?.name ?? "" }));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void lumen.writing.compileSource(binder.project.id).then(setSource);
  }, [binder.project.id]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const pick = (id: PresetId) => {
    const p = PRESETS.find((x) => x.id === id)!;
    setPresetId(id);
    setFormat(p.formats[0]!);
    setOpts((o) => ({ ...p.options, title: o.title, author: o.author }));
  };
  const set = (patch: Partial<CompileOptions>) => setOpts((o) => ({ ...o, ...patch }));
  const manuscript = useMemo(() => (source ? buildManuscript(source, opts) : undefined), [source, opts]);

  const go = async () => {
    if (!manuscript) return;
    setBusy(true);
    try {
      const info = FORMAT_INFO[format];
      const bytes = await render(manuscript, format);
      const path = await saveBytes(`${fileName(opts.title)}.${info.ext}`, bytes, { name: info.name, extensions: [info.ext] });
      if (path) {
        toast(`Saved ${info.name} · ${manuscript.words.toLocaleString()} words`, { icon: "file-output" });
        onClose();
      }
    } catch (e) {
      console.error(e);
      toast(`Couldn't compile: ${e instanceof Error ? e.message : String(e)}`, { tone: "error" });
    } finally {
      setBusy(false);
    }
  };

  return createPortal(
    <div className="animate-fade fixed inset-0 z-50 grid place-items-center p-6" style={{ background: "var(--scrim)" }} onMouseDown={onClose}>
      <ScenePerch />
      <div className="surface animate-pop flex h-[min(680px,90vh)] w-[min(1040px,96vw)] overflow-hidden rounded-[28px]" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex w-[380px] flex-none flex-col overflow-y-auto p-6" style={{ background: "var(--hover)" }}>
          <h2 className="font-serif text-[26px] font-semibold tracking-tight">Compile</h2>
          <p className="mt-1 mb-5 text-[13px] text-muted">Turns the Draft into one finished file. Your project doesn't change.</p>

          <div className="mb-1.5 text-[11.5px] font-medium tracking-[0.1em] text-faint uppercase">For</div>
          <div className="space-y-1">
            {PRESETS.map((p) => (
              <button
                key={p.id}
                onClick={() => pick(p.id)}
                className={`flex w-full flex-col rounded-xl px-3 py-2 text-left transition-colors ${presetId === p.id ? "bg-surface shadow-[0_2px_10px_-4px_var(--shadow)]" : "hover:bg-hover"}`}
              >
                <span className="text-[13.5px] font-medium">{p.name}</span>
                <span className="text-[12px] text-muted">{p.blurb}</span>
              </button>
            ))}
          </div>

          <div className="mt-5 mb-1.5 text-[11.5px] font-medium tracking-[0.1em] text-faint uppercase">As</div>
          <Segmented value={format} options={preset.formats.map((f) => ({ value: f, label: FORMAT_INFO[f].name }))} onChange={setFormat} />

          <div className="mt-5 space-y-3">
            <label className="block">
              <span className="mb-1 block text-[12px] text-faint">Title</span>
              <TextInput value={opts.title} onChange={(e) => set({ title: e.target.value })} />
            </label>
            <label className="block">
              <span className="mb-1 block text-[12px] text-faint">Author</span>
              <TextInput value={opts.author} placeholder="Your name or pen name" onChange={(e) => set({ author: e.target.value })} />
            </label>
            <Line label="Title page" checked={opts.titlePage} onChange={(v) => set({ titlePage: v })} />
            <Line label="Document titles as headings" checked={opts.docTitles} onChange={(v) => set({ docTitles: v })} />
            <Line label="Chapters on a new page" checked={opts.chapterBreak} onChange={(v) => set({ chapterBreak: v })} />
            <Line label="Indent paragraphs" checked={opts.indent} onChange={(v) => set({ indent: v })} />
            <Line label="Only what's included" checked={opts.onlyIncluded} onChange={(v) => set({ onlyIncluded: v })} />
            {!opts.docTitles && (
              <label className="flex items-center justify-between gap-3">
                <span className="text-[13px]">Between scenes</span>
                <input value={opts.separator} onChange={(e) => set({ separator: e.target.value })} className="w-24 rounded-lg bg-hover px-2 py-1 text-center text-[13px] focus:bg-active" />
              </label>
            )}
            <label className="flex items-center justify-between gap-3">
              <span className="text-[13px]">Chapter numbers</span>
              <Segmented
                value={opts.numbering}
                onChange={(v) => set({ numbering: v })}
                options={[
                  { value: "words", label: "One" },
                  { value: "digits", label: "1" },
                  { value: "none", label: "Off" },
                ]}
              />
            </label>
            <label className="flex items-center justify-between gap-3">
              <span className="text-[13px]">Spacing</span>
              <Segmented
                value={String(opts.lineHeight)}
                onChange={(v) => set({ lineHeight: Number(v) })}
                options={[
                  { value: "1", label: "1" },
                  { value: "1.5", label: "1.5" },
                  { value: "2", label: "2" },
                  ...(["1", "1.5", "2"].includes(String(opts.lineHeight)) ? [] : [{ value: String(opts.lineHeight), label: String(opts.lineHeight) }]),
                ]}
              />
            </label>
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-14 flex-none items-center gap-3 px-6">
            <span className="text-[12.5px] text-muted">{manuscript ? `${manuscript.words.toLocaleString()} words · ${manuscript.items.filter((i) => i.kind === "heading").length} headings` : "Gathering the draft…"}</span>
            <span className="flex-1" />
            <button onClick={onClose} className="rounded-xl px-4 py-2 text-[13.5px] text-muted hover:bg-hover hover:text-fg">
              Cancel
            </button>
            <button disabled={!manuscript || busy} onClick={() => void go()} className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-[13.5px] font-medium text-accent-fg hover:brightness-110 disabled:opacity-50">
              <Icon name={busy ? "loader-circle" : "download"} size={15} className={busy ? "animate-spin" : ""} />
              Save {FORMAT_INFO[format].name}
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-8 pb-8">{manuscript && <Preview m={manuscript} />}</div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Line({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[13px]">{label}</span>
      <Toggle checked={checked} onChange={onChange} label={label} />
    </div>
  );
}

/** The first pages, drawn as paper: the same HTML the HTML writer makes, in a sandboxed frame. */
function Preview({ m }: { m: Manuscript }) {
  const first = m.items.slice(0, 80);
  const title = m.options.titlePage ? `<section class="title-page"><h1>${escapeHtml(m.title)}</h1>${m.author ? `<p class="first">${escapeHtml(m.author)}</p>` : ""}</section>` : "";
  const doc = `<!doctype html><html><head><meta charset="utf-8"><style>${manuscriptCss(m)}
html{background:#fff}body{margin:0 auto;padding:56px 64px;max-width:none;font-size:14px}.title-page{margin:120px 0 160px}h1.page,h2.page{margin-top:120px}</style></head><body>${title}${htmlItems(first)}${m.items.length > first.length ? '<p class="break">…</p>' : ""}</body></html>`;
  return (
    <div className="mx-auto max-w-[620px] overflow-hidden rounded-[6px] shadow-[0_24px_60px_-24px_var(--shadow),0_2px_8px_-2px_var(--shadow)]">
      <iframe title="Preview" sandbox="" srcDoc={doc} className="block h-[720px] w-full bg-white" />
    </div>
  );
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
