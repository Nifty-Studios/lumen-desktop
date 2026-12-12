// Documents: a Word / WPS-style place for writing documents. The start screen offers templates
// and the documents worked on lately; a document opens with the ribbon (Ribbon.tsx), a ruler,
// the page as white paper or on Lumen's own background, a navigation pane and a status bar.
// Documents are pages (lib/documents.ts), so they sync, share and export like any page.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PageSession } from "@lumen/shared/client";
import { readLayout, sheetOf, DEFAULT_LAYOUT, type PageLayout } from "@lumen/shared/compile";
import type { Block } from "@lumen/shared/schema/client";
import { lumen } from "../../db/client";
import { useLive } from "../../data/hooks";
import { getBlock, openPage, pageTitle, renamePage, roleOf, setPageAlive } from "../../data/workspace";
import { ScenePerch } from "../../ambient/Scene";
import { Editor, type LumenEditor } from "../../components/Editor";
import { FindReplace } from "../../components/FindReplace";
import { Icon } from "../../components/Icon";
import { PageSetup, setLayout } from "../../components/PageSetup";
import { ShareDialog } from "../../components/Share";
import { footerText, paperStyle } from "../../components/PageView";
import { useOpenFile } from "../../components/reader/useOpenFile";
import { PdfView } from "../pdf/PdfView";
import { useToast } from "../../components/ui";
import { createDocument, DOC_TEMPLATES, listDocuments, type DocTemplate } from "../../lib/documents";
import { exportPage } from "../../lib/pageExport";
import { openReader } from "../../lib/reader";
import { readingOf } from "../../lib/reading";
import type { View } from "../../shell/nav";
import { useNav } from "../../shell/nav";
import type { ShellCtx } from "../../shell/Shell";
import { Ribbon, type DocView } from "./Ribbon";
import "./documents.css";

type DocsView = Extract<View, { section: "documents" }>;

const PX = 96;
const VIEW_KEY = "lumen.docView";

function when(t: number) {
  const d = new Date(t);
  const today = new Date();
  return d.toDateString() === today.toDateString() ? d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

// ---- the side panel ---------------------------------------------------------------------------

export function DocumentsPanel({ view, ctx }: { view: DocsView; ctx: ShellCtx }) {
  const nav = useNav();
  const docs = useLive(() => listDocuments(ctx.space), [ctx.space]) ?? [];
  const { pick, dialog } = useOpenFile(ctx, "edit");
  const editable = ctx.role !== "viewer";
  return (
    <div className="flex min-h-0 flex-1 flex-col px-3 pb-2">
      {editable && (
        <div className="mt-1 flex flex-col">
          <button
            onClick={() => void createDocument(ctx.space).then((id) => nav.go({ section: "documents", docId: id }))}
            className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-muted transition-colors hover:bg-hover hover:text-fg"
          >
            <Icon name="file-plus" size={16} /> New document
          </button>
          <button onClick={() => void pick()} className="flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-muted transition-colors hover:bg-hover hover:text-fg">
            <Icon name="folder-open" size={16} /> Open a file…
          </button>
          <button onClick={() => nav.go({ section: "documents" })} className={`flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-hover hover:text-fg ${!view.docId ? "bg-active text-fg" : "text-muted"}`}>
            <Icon name="layout-grid" size={16} /> Start
          </button>
        </div>
      )}
      <div className="mt-4 mb-1 px-2 text-[11px] font-medium tracking-[0.14em] text-faint uppercase">Documents</div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {docs.length === 0 && <div className="px-2 py-1 text-[12.5px] text-faint">None yet</div>}
        {docs.map((d) => (
          <div key={d.id} className={`group relative flex h-8 items-center gap-2 rounded-xl pr-1 pl-2 transition-colors ${d.id === view.docId ? "bg-active text-fg" : "text-muted hover:bg-hover hover:text-fg"}`}>
            <button className="absolute inset-0 rounded-xl" aria-label={`Open ${pageTitle(d)}`} onClick={() => nav.go({ section: "documents", docId: d.id })} />
            <Icon name="file-text" size={15} className="pointer-events-none relative" />
            <span className="pointer-events-none relative flex-1 truncate">{pageTitle(d)}</span>
            {editable && (
              <button className="relative hidden h-6 w-6 place-items-center rounded-md text-faint group-hover:grid hover:bg-hover hover:text-fg" title="Move to trash" onClick={() => void setPageAlive(d.id, false)}>
                <Icon name="trash" size={13} />
              </button>
            )}
          </div>
        ))}
      </div>
      {dialog}
    </div>
  );
}

// ---- the main area ---------------------------------------------------------------------------

export function DocumentsView({ view, ctx }: { view: DocsView; ctx: ShellCtx }) {
  // The document takes the whole pane: the theme dresses the sidebar, not the page (user's call),
  // so there is no art on the right or along the bottom here.
  return view.docId ? <DocOpen key={view.docId} pageId={view.docId} ctx={ctx} /> : <Start ctx={ctx} />;
}

/** A document, or a PDF kept as its own pages (opened to mark up): that one shows the PDF's tools. */
function DocOpen({ pageId, ctx }: { pageId: string; ctx: ShellCtx }) {
  const page = useLive(() => getBlock(pageId), [pageId]);
  const readOnly = useLive(() => roleOf(pageId), [pageId]) === "viewer";
  const [sharing, setSharing] = useState(false);
  if (page === undefined) return null;
  if (page?.format.pdf && !page.format.converted)
    return (
      <div className="doc flex h-full flex-col">
        <TitleRow page={page} readOnly={readOnly} saved={0} onRead={() => openReader(page.id)} onShare={() => setSharing(true)} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <PdfView page={page} readOnly={readOnly} onOpen={(id) => ctx.openPage(id)} />
        </div>
        {sharing && <ShareDialog page={page} onClose={() => setSharing(false)} onSignIn={ctx.signIn} />}
      </div>
    );
  return <DocWindow pageId={pageId} ctx={ctx} />;
}

/** The start screen: new from a template, and the documents worked on lately. */
function Start({ ctx }: { ctx: ShellCtx }) {
  const nav = useNav();
  const docs = useLive(() => listDocuments(ctx.space), [ctx.space]) ?? [];
  const { pick, dialog } = useOpenFile(ctx, "edit");
  const [busy, setBusy] = useState(false);
  const editable = ctx.role !== "viewer";
  const make = async (t: DocTemplate) => {
    if (busy) return;
    setBusy(true);
    try {
      nav.go({ section: "documents", docId: await createDocument(ctx.space, t) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[1040px] px-10 pt-12 pb-16">
        <div className="mb-6 flex items-end justify-between gap-4">
          <div>
            <div className="text-[13px] text-muted">Documents</div>
            <h1 className="font-serif text-[34px] leading-tight font-semibold tracking-tight">Start something</h1>
          </div>
          <button onClick={() => void pick()} className="flex items-center gap-2 rounded-xl bg-hover px-3.5 py-2 text-[13.5px] hover:bg-active">
            <Icon name="folder-open" size={16} /> Open a file
          </button>
        </div>
        {editable && (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-4">
            {DOC_TEMPLATES.map((t) => (
              <button key={t.id} onClick={() => void make(t)} disabled={busy} className="group flex flex-col text-left">
                <TemplateSheet id={t.id} />
                <span className="mt-2 text-[13.5px] font-medium">{t.name}</span>
                <span className="text-[12px] text-muted">{t.hint}</span>
              </button>
            ))}
          </div>
        )}

        <h2 className="mt-10 mb-3 text-[12px] font-medium tracking-[0.14em] text-muted uppercase">Recent documents</h2>
        {docs.length === 0 ? (
          <div className="rounded-2xl bg-hover px-4 py-5 text-[13.5px] text-muted">Documents you make or open from Word show up here.</div>
        ) : (
          <div className="flex flex-col gap-1">
            {docs.slice(0, 12).map((d) => (
              <button key={d.id} onClick={() => nav.go({ section: "documents", docId: d.id })} className="flex items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-hover">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-accent-soft text-accent">
                  <Icon name="file-text" size={17} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[14px]">{pageTitle(d)}</span>
                <span className="text-[12px] text-muted">{when(d.last_edited_time)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {dialog}
    </div>
  );
}

/** A small drawing of each template's first page. */
function TemplateSheet({ id }: { id: string }) {
  const line = (x: number, y: number, w: number, h = 3, c = "#c8ccd4") => <rect x={x} y={y} width={w} height={h} rx={h / 2} fill={c} />;
  const lines = (y0: number, n: number, gap = 7, x = 16, w = 88) => Array.from({ length: n }, (_, i) => line(x, y0 + i * gap, i % 4 === 3 ? w * 0.6 : w));
  const art: Record<string, React.ReactNode> = {
    blank: null,
    letter: (
      <>
        {line(74, 14, 30)}
        {line(80, 20, 24)}
        {line(16, 36, 32)}
        {lines(52, 7)}
        {line(16, 112, 28)}
      </>
    ),
    report: (
      <>
        {line(16, 16, 64, 6, "#3a3d46")}
        {line(16, 27, 40, 3, "#9aa0aa")}
        {line(16, 40, 34, 4, "#5f6cc4")}
        {lines(50, 4)}
        {line(16, 84, 34, 4, "#5f6cc4")}
        {lines(94, 4)}
      </>
    ),
    essay: (
      <>
        {lines(14, 4, 6, 16, 30)}
        {line(42, 44, 36, 3, "#3a3d46")}
        {lines(56, 9, 8)}
      </>
    ),
    resume: (
      <>
        {line(16, 14, 56, 7, "#3a3d46")}
        {line(16, 26, 80, 3, "#9aa0aa")}
        {line(16, 38, 30, 4, "#5f6cc4")}
        {lines(47, 2)}
        {line(16, 66, 30, 4, "#5f6cc4")}
        {lines(75, 3)}
        {line(16, 100, 30, 4, "#5f6cc4")}
        {lines(109, 2)}
      </>
    ),
    memo: (
      <>
        {line(16, 14, 40, 7, "#3a3d46")}
        {lines(30, 4, 7, 16, 50)}
        {line(16, 60, 88, 1.5, "#9aa0aa")}
        {lines(68, 6)}
      </>
    ),
    minutes: (
      <>
        {line(16, 14, 60, 6, "#3a3d46")}
        {line(16, 26, 30, 3, "#9aa0aa")}
        {line(16, 38, 28, 4, "#5f6cc4")}
        {lines(47, 2)}
        {line(16, 66, 28, 4, "#5f6cc4")}
        {lines(75, 3)}
        {line(16, 100, 28, 4, "#5f6cc4")}
        {lines(109, 2)}
      </>
    ),
  };
  return (
    <div className="doc-template overflow-hidden rounded-xl transition-transform duration-200 group-hover:-translate-y-1">
      <svg viewBox="0 0 120 150" className="block w-full" aria-hidden>
        <rect width="120" height="150" fill="#fff" />
        {id === "blank" ? <path d="M60 64v22M49 75h22" stroke="#c8ccd4" strokeWidth="3" strokeLinecap="round" /> : art[id]}
      </svg>
    </div>
  );
}

// ---- a document ------------------------------------------------------------------------------

function readView(): DocView {
  try {
    return { zoom: 100, ruler: true, nav: false, web: false, collapsed: false, ...(JSON.parse(localStorage.getItem(VIEW_KEY) ?? "{}") as Partial<DocView>) };
  } catch {
    return { zoom: 100, ruler: true, nav: false, web: false, collapsed: false };
  }
}

function DocWindow({ pageId, ctx }: { pageId: string; ctx: ShellCtx }) {
  const nav = useNav();
  const toast = useToast();
  const page = useLive(() => getBlock(pageId), [pageId]);
  const readOnly = useLive(() => roleOf(pageId), [pageId]) === "viewer";
  const [session, setSession] = useState<PageSession>();
  const [editor, setEditor] = useState<LumenEditor>();
  const [words, setWords] = useState(0);
  const [saved, setSaved] = useState<number>(0);
  const [view, setViewState] = useState<DocView>(readView);
  const [finding, setFinding] = useState<{ replace: boolean } | null>(null);
  const [setup, setSetup] = useState(false);
  const [counting, setCounting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const { pick, dialog } = useOpenFile(ctx, "edit");
  const scroller = useRef<HTMLDivElement>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState({ at: 1, of: 1 });

  useEffect(() => {
    openPage(pageId).then(setSession, console.error);
  }, [pageId]);

  const setView = useCallback((patch: Partial<DocView>) => {
    setViewState((v) => {
      const next = { ...v, ...patch };
      localStorage.setItem(VIEW_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  // Ctrl F finds, Ctrl H replaces, Ctrl P prints, Ctrl S saves (it already has: say so), Ctrl +/- zoom.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "f" && !e.shiftKey) setFinding({ replace: false });
      else if (k === "h") setFinding({ replace: true });
      else if (k === "s") toast("Lumen saves as you type. Use File › Save a copy as for Word or PDF.", { icon: "check" });
      else if (k === "=" || k === "+") setView({ zoom: Math.min(200, view.zoom + 10) });
      else if (k === "-") setView({ zoom: Math.max(50, view.zoom - 10) });
      else if (k === "0") setView({ zoom: 100 });
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [setView, toast, view.zoom]);

  const layout: PageLayout = useMemo(() => (page ? (readLayout(page.format) ?? { ...DEFAULT_LAYOUT, showTitle: false }) : DEFAULT_LAYOUT), [page]);
  const sheet = sheetOf(layout.size, layout.landscape);
  const pageH = Math.round(sheet.h * PX);
  // A pane narrower than the paper shrinks the page to fit, as Word's "page width" does; a zoom
  // above 100% is the reader's own and stays.
  const [deskW, setDeskW] = useState(0);
  useLayoutEffect(() => {
    const sc = scroller.current;
    if (!sc) return;
    const ro = new ResizeObserver(() => setDeskW(sc.clientWidth));
    ro.observe(sc);
    return () => ro.disconnect();
  }, [session]);
  const fit = deskW ? Math.max(50, Math.floor(((deskW - 40) / (sheet.w * PX)) * 100)) : 100;
  const zoom = view.web || view.zoom > 100 ? view.zoom : Math.min(view.zoom, fit);

  // Pages: how many the text fills, and which one is in view.
  useEffect(() => {
    const el = paperRef.current;
    const sc = scroller.current;
    if (!el || !sc || view.web) return;
    const measure = () => {
      const scale = zoom / 100;
      const of = Math.max(1, Math.ceil(el.scrollHeight / (pageH + 22)));
      const top = (sc.scrollTop - (el.offsetTop * scale - 0)) / scale + sc.clientHeight / (3 * scale);
      const at = Math.min(of, Math.max(1, Math.floor(top / (pageH + 22)) + 1));
      setPages((p) => (p.at === at && p.of === of ? p : { at, of }));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    sc.addEventListener("scroll", measure, { passive: true });
    return () => {
      ro.disconnect();
      sc.removeEventListener("scroll", measure);
    };
  }, [pageH, view.web, zoom, session]);

  if (!page || !session) return null;
  if (!page.alive)
    return (
      <div className="grid h-full place-items-center text-muted">
        <div className="text-center">
          <div>This document is in the trash.</div>
          <button className="mt-3 rounded-xl bg-hover px-3 py-1.5 text-fg" onClick={() => void setPageAlive(page.id, true)}>
            Restore it
          </button>
        </div>
      </div>
    );

  const paper = readingOf(page.format as Record<string, unknown>) === "paper";
  const doExport = async (format: "docx" | "pdf" | "md" | "html" | "txt") => {
    try {
      const path = await exportPage(page.id, format);
      if (path) toast(`Saved ${path.split(/[\\/]/).pop()}`, { icon: "file-output" });
    } catch (e) {
      toast(`Couldn't save it: ${e instanceof Error ? e.message : String(e)}`, { tone: "error" });
    }
  };

  return (
    <div className="doc flex h-full flex-col" data-paper={paper ? "white" : "lumen"}>
      <TitleRow page={page} readOnly={readOnly} saved={saved} onRead={() => openReader(page.id)} onShare={() => setSharing(true)} />
      <Ribbon
        editor={editor}
        page={page}
        layout={layout}
        view={view}
        setView={setView}
        readOnly={readOnly}
        onFind={(replace) => setFinding({ replace })}
        onSetup={() => setSetup(true)}
        onPrint={() => window.setTimeout(() => window.print(), 50)}
        onExport={(f) => void doExport(f)}
        onRead={() => openReader(page.id)}
        onWordCount={() => setCounting(true)}
        onNew={() => void createDocument(ctx.space).then((id) => nav.go({ section: "documents", docId: id }))}
        onOpen={() => void pick()}
        onClose={() => nav.go({ section: "documents" })}
      />
      <div className="flex min-h-0 flex-1">
        {view.nav && editor && <NavPane editor={editor} onClose={() => setView({ nav: false })} />}
        <div ref={scroller} className="doc-desk min-w-0 flex-1 overflow-auto">
          {view.ruler && !view.web && <Ruler layout={layout} zoom={zoom} readOnly={readOnly} onMargins={(m) => void setLayout(page.id, { ...layout, margins: m })} />}
          <div style={{ zoom: zoom / 100 }}>
            <div
              ref={paperRef}
              className={view.web ? "doc-web print-area mx-auto max-w-[860px] px-12 pt-8 pb-24" : `paper print-area mx-auto my-6${paper ? "" : " paper-theme"}`}
              style={view.web ? undefined : { ...paperStyle(layout), maxWidth: "none" }}
              data-header={!view.web && layout.header ? layout.header.replaceAll("{page}", "1") : undefined}
              data-footer={!view.web ? footerText(layout) : undefined}
              onMouseDown={(e) => {
                if (e.target === e.currentTarget && editor && !readOnly) {
                  e.preventDefault();
                  editor.focus();
                }
              }}
            >
              {layout.showTitle && <DocTitleHeading page={page} readOnly={readOnly} />}
              <Editor page={page} session={session} editable={!readOnly} onReady={setEditor} onWords={setWords} onSaved={() => setSaved(Date.now())} placeholder="Start typing your document" toolbar={false} />
            </div>
            {!view.web && <div className="h-16" />}
          </div>
        </div>
      </div>
      <StatusBar words={words} pages={pages} web={view.web} zoom={zoom} paper={paper} onZoom={(z) => setView({ zoom: z })} onWeb={(web) => setView({ web })} onRead={() => openReader(page.id)} onCount={() => setCounting(true)} />
      {finding && editor && <FindReplace editor={editor} replace={finding.replace} editable={!readOnly} onClose={() => setFinding(null)} />}
      {setup && <PageSetup page={page} onClose={() => setSetup(false)} />}
      {sharing && <ShareDialog page={page} onClose={() => setSharing(false)} onSignIn={ctx.signIn} />}
      {counting && editor && <WordCount editor={editor} pages={pages.of} onClose={() => setCounting(false)} />}
      {dialog}
    </div>
  );
}

/** The document's name (renamed in place), whether it's saved, and Read / Share. */
function TitleRow({ page, readOnly, saved, onRead, onShare }: { page: Block; readOnly: boolean; saved: number; onRead: () => void; onShare: () => void }) {
  const [name, setName] = useState(pageTitle(page));
  useEffect(() => setName(pageTitle(page)), [page]);
  const [justSaved, setJustSaved] = useState(false);
  useEffect(() => {
    if (!saved) return;
    setJustSaved(true);
    const t = window.setTimeout(() => setJustSaved(false), 1600);
    return () => window.clearTimeout(t);
  }, [saved]);
  return (
    <div className="flex h-12 shrink-0 items-center gap-2 px-4">
      <Icon name="file-text" size={17} className="text-accent" />
      <input
        value={name}
        readOnly={readOnly}
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() && name !== pageTitle(page) && void renamePage(page.id, name.trim())}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        className="min-w-0 flex-1 rounded-lg bg-transparent px-1.5 py-1 font-serif text-[16px] font-semibold outline-none hover:bg-hover focus:bg-hover"
        aria-label="Document name"
      />
      <span className="flex items-center gap-1.5 text-[12px] text-muted">
        <Icon name={justSaved ? "loader-circle" : "check"} size={13} className={justSaved ? "animate-spin" : ""} />
        {justSaved ? "Saving" : "Saved"}
      </span>
      <button onClick={onRead} className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-muted hover:bg-hover hover:text-fg">
        <Icon name="book-open" size={15} /> Read
      </button>
      {lumen.account.available && (
        <button onClick={onShare} className="flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-muted hover:bg-hover hover:text-fg">
          <Icon name="share-2" size={15} /> Share
        </button>
      )}
    </div>
  );
}

/** The title as the first heading on the page (Layout › Title shown). */
function DocTitleHeading({ page }: { page: Block; readOnly: boolean }) {
  return <h1 className="mb-4 font-serif text-[2em] leading-tight font-semibold">{pageTitle(page)}</h1>;
}

/** Inches along the top, with the left and right margins as handles to drag. */
function Ruler({ layout, zoom, readOnly, onMargins }: { layout: PageLayout; zoom: number; readOnly: boolean; onMargins: (m: PageLayout["margins"]) => void }) {
  const sheet = sheetOf(layout.size, layout.landscape);
  const scale = zoom / 100;
  const w = sheet.w * PX * scale;
  const [drag, setDrag] = useState<{ side: "left" | "right"; value: number } | null>(null);
  const left = drag?.side === "left" ? drag.value : layout.margins.left;
  const right = drag?.side === "right" ? drag.value : layout.margins.right;
  const start = (side: "left" | "right") => (e: React.PointerEvent) => {
    if (readOnly) return;
    e.preventDefault();
    const bar = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    const move = (ev: PointerEvent) => {
      const inch = (ev.clientX - bar.left) / (PX * scale);
      const v = side === "left" ? inch : sheet.w - inch;
      const other = side === "left" ? layout.margins.right : layout.margins.left;
      setDrag({ side, value: Math.round(Math.max(0.2, Math.min(sheet.w - other - 1, v)) * 20) / 20 });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setDrag((d) => {
        if (d) onMargins({ ...layout.margins, [d.side]: d.value });
        return null;
      });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const ticks = [];
  for (let i = 0; i <= sheet.w * 4; i++) {
    const x = (i / 4) * PX * scale;
    const whole = i % 4 === 0;
    ticks.push(
      <span key={i} className="absolute bottom-0 bg-faint" style={{ left: x, width: 1, height: whole ? 7 : i % 2 === 0 ? 5 : 3, opacity: 0.6 }}>
        {whole && i > 0 && i < sheet.w * 4 && <span className="absolute -top-3.5 -translate-x-1/2 text-[9.5px] text-faint">{i / 4}</span>}
      </span>,
    );
  }
  return (
    <div className="doc-ruler sticky top-0 z-[5] flex justify-center py-1.5">
      <div className="relative h-5 rounded-[5px]" style={{ width: w }}>
        <div className="absolute inset-y-0 rounded-[5px] bg-hover" style={{ left: 0, right: 0 }} />
        <div className="absolute inset-y-0 bg-surface" style={{ left: left * PX * scale, right: right * PX * scale }} />
        {ticks}
        {(["left", "right"] as const).map((side) => (
          <span
            key={side}
            role="slider"
            aria-label={`${side} margin`}
            aria-valuenow={side === "left" ? left : right}
            title={`${side === "left" ? "Left" : "Right"} margin ${(side === "left" ? left : right).toFixed(2)} in`}
            onPointerDown={start(side)}
            className={`absolute -bottom-1 h-3 w-3 -translate-x-1/2 rounded-sm bg-accent ${readOnly ? "" : "cursor-ew-resize"}`}
            style={{ left: side === "left" ? left * PX * scale : w - right * PX * scale, clipPath: "polygon(0 0, 100% 0, 50% 100%)" }}
          />
        ))}
      </div>
    </div>
  );
}

/** The headings, as Word's navigation pane: click one to go there. */
function NavPane({ editor, onClose }: { editor: LumenEditor; onClose: () => void }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    let t = 0;
    const off = editor.onChange(() => {
      window.clearTimeout(t);
      t = window.setTimeout(() => setTick((x) => x + 1), 300);
    });
    return () => {
      window.clearTimeout(t);
      off?.();
    };
  }, [editor]);
  const heads: { id: string; level: number; text: string }[] = [];
  const walk = (blocks: LumenEditor["document"]) => {
    for (const b of blocks) {
      if (b.type === "heading" && Array.isArray(b.content)) {
        const text = b.content.map((c) => ("text" in c ? c.text : "")).join("").trim();
        if (text) heads.push({ id: b.id, level: Number((b.props as { level?: number }).level ?? 1), text });
      }
      walk(b.children);
    }
  };
  walk(editor.document);
  return (
    <aside className="doc-nav flex w-[230px] shrink-0 flex-col overflow-hidden">
      <div className="flex items-center gap-2 px-3 py-2">
        <span className="flex-1 text-[11.5px] font-medium tracking-[0.12em] text-faint uppercase">Navigation</span>
        <button className="grid h-6 w-6 place-items-center rounded-md text-faint hover:bg-hover hover:text-fg" onClick={onClose} aria-label="Close navigation">
          <Icon name="x" size={13} />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {heads.length === 0 && <div className="px-2 text-[12.5px] leading-relaxed text-muted">Headings you add show here, to jump between them. Use the styles on Home.</div>}
        {heads.map((h) => (
          <button
            key={h.id}
            onClick={() => {
              editor.setTextCursorPosition(h.id, "start");
              editor.focus();
              document.querySelector(`[data-id="${h.id}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" });
            }}
            className="block w-full truncate rounded-lg px-2 py-1 text-left text-[13px] text-muted hover:bg-hover hover:text-fg"
            style={{ paddingLeft: 8 + (h.level - 1) * 12 }}
          >
            {h.text}
          </button>
        ))}
      </div>
    </aside>
  );
}

function StatusBar({ words, pages, web, zoom, paper, onZoom, onWeb, onRead, onCount }: { words: number; pages: { at: number; of: number }; web: boolean; zoom: number; paper: boolean; onZoom: (z: number) => void; onWeb: (web: boolean) => void; onRead: () => void; onCount: () => void }) {
  return (
    <div className="doc-status flex h-8 shrink-0 items-center gap-3 px-4 text-[12px] text-muted">
      {!web && (
        <span>
          Page {pages.at} of {pages.of}
        </span>
      )}
      <button onClick={onCount} className="rounded-md px-1.5 py-0.5 hover:bg-hover hover:text-fg">
        {words.toLocaleString()} {words === 1 ? "word" : "words"}
      </button>
      <span className="text-faint">{paper ? "White page" : "Lumen background"}</span>
      <span className="flex-1" />
      <button title="Read mode" onClick={onRead} className="grid h-6 w-6 place-items-center rounded-md hover:bg-hover hover:text-fg">
        <Icon name="book-open" size={14} />
      </button>
      <button title="Print layout" onClick={() => onWeb(false)} className={`grid h-6 w-6 place-items-center rounded-md hover:bg-hover ${!web ? "text-accent" : ""}`}>
        <Icon name="file-text" size={14} />
      </button>
      <button title="Web layout" onClick={() => onWeb(true)} className={`grid h-6 w-6 place-items-center rounded-md hover:bg-hover ${web ? "text-accent" : ""}`}>
        <Icon name="text-wrap" size={14} />
      </button>
      <button title="Zoom out" onClick={() => onZoom(Math.max(50, zoom - 10))} className="grid h-6 w-6 place-items-center rounded-md hover:bg-hover hover:text-fg">
        <Icon name="minus" size={13} />
      </button>
      <input type="range" min={50} max={200} step={10} value={zoom} onChange={(e) => onZoom(Number(e.target.value))} className="doc-zoom w-24" aria-label="Zoom" />
      <button title="Zoom in" onClick={() => onZoom(Math.min(200, zoom + 10))} className="grid h-6 w-6 place-items-center rounded-md hover:bg-hover hover:text-fg">
        <Icon name="plus" size={13} />
      </button>
      <button title="Back to 100%" onClick={() => onZoom(100)} className="w-10 rounded-md py-0.5 text-right tabular-nums hover:text-fg">
        {zoom}%
      </button>
    </div>
  );
}

function WordCount({ editor, pages, onClose }: { editor: LumenEditor; pages: number; onClose: () => void }) {
  const text = useMemo(() => {
    const parts: string[] = [];
    let paragraphs = 0;
    const walk = (blocks: LumenEditor["document"]) => {
      for (const b of blocks) {
        if (Array.isArray(b.content)) {
          const t = b.content.map((c) => ("text" in c ? c.text : "")).join("");
          if (t.trim()) paragraphs++;
          parts.push(t);
        }
        walk(b.children);
      }
    };
    walk(editor.document);
    return { all: parts.join("\n"), paragraphs };
  }, [editor]);
  const sel = editor.getSelectedText();
  const src = sel.trim() ? sel : text.all;
  const words = src.trim() ? src.trim().split(/\s+/).length : 0;
  const rows: [string, string | number][] = [
    ["Pages", pages],
    ["Words", words],
    ["Characters (no spaces)", src.replace(/\s/g, "").length],
    ["Characters (with spaces)", src.replace(/\n/g, "").length],
    ["Paragraphs", sel.trim() ? sel.split(/\n+/).filter((l) => l.trim()).length : text.paragraphs],
    ["Reading time", `${Math.max(1, Math.round(words / 230))} min`],
  ];
  return createPortal(
    <div className="animate-fade fixed inset-0 z-50 grid place-items-center p-6" style={{ background: "var(--scrim)" }} onMouseDown={onClose}>
      <ScenePerch />
      <div className="surface animate-pop w-[min(380px,92vw)] rounded-[26px] p-6" onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="font-serif text-[22px] font-semibold tracking-tight">Word count</h2>
        <p className="mt-0.5 mb-4 text-[12.5px] text-muted">{sel.trim() ? "For the selected text" : "For the whole document"}</p>
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center justify-between rounded-xl px-2 py-1.5 text-[13.5px] odd:bg-hover">
            <span className="text-muted">{k}</span>
            <span className="tabular-nums">{typeof v === "number" ? v.toLocaleString() : v}</span>
          </div>
        ))}
        <div className="mt-4 flex justify-end">
          <button onClick={onClose} className="rounded-xl bg-accent px-4 py-2 text-[13.5px] font-medium text-accent-fg">
            Close
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
