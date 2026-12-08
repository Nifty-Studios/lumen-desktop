// Inside a writing project: the selected document or folder in one of four ways (document,
// scrivenings, corkboard, outliner), the inspector beside it, focus (composition) mode, and
// the project's overview with goals and stats.

import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { addDays, today as todayYmd, parseYmd } from "@lumen/shared/calendar";
import { diffWords, LABEL_COLORS, type DocDetails, type GoalProgress, type Label, type Status } from "@lumen/shared/writing";
import type { Binder, BinderNode, PageSession, Snapshot } from "@lumen/shared/client";
import { iconColor, type IconName } from "@lumen/shared/icons";
import type { Block } from "@lumen/shared/schema/client";
import { lumen } from "../../db/client";
import { useLive } from "../../data/hooks";
import { getBlock, openPage } from "../../data/workspace";
import { useAmbient } from "../../ambient/AmbientProvider";
import { ScenePage, ScenePerch } from "../../ambient/Scene";
import { Editor, type LumenEditor } from "../../components/Editor";
import { Icon } from "../../components/Icon";
import { Title } from "../../components/PageView";
import { Segmented, Select, TextInput, Toggle, useToast } from "../../components/ui";
import { DropMarker, dropAt, useDragRow } from "../../shell/dnd";
import type { View, WritingMode } from "../../shell/nav";
import type { ShellCtx } from "../../shell/Shell";
import { GoalRing } from "./GoalRing";
import { SourcesSection } from "./Sources";

type WritingViewState = Extract<View, { section: "writing" }>;

// Compile (with the Word, ePub and PDF writers) loads only when it's opened.
const CompileDialog = lazy(() => import("./Compile").then((m) => ({ default: m.CompileDialog })));

const MODES: { value: WritingMode; label: string; icon: IconName }[] = [
  { value: "document", label: "Document", icon: "file-text" },
  { value: "scrivenings", label: "Scrivenings", icon: "rows-3" },
  { value: "corkboard", label: "Corkboard", icon: "layout-grid" },
  { value: "outliner", label: "Outliner", icon: "table-2" },
];

const stored = (key: string, fallback: boolean) => {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v === "1";
  } catch {
    return fallback;
  }
};
const store = (key: string, v: boolean) => {
  try {
    localStorage.setItem(key, v ? "1" : "0");
  } catch {}
};

/** Records today's words a few seconds after the last save, and keeps the goal fresh. */
function useWordRecorder(projectId: string) {
  const [progress, setProgress] = useState<GoalProgress>();
  const timer = useRef<number>(undefined);
  useEffect(() => {
    void lumen.writing.recordWords(projectId).then(setProgress);
    return () => window.clearTimeout(timer.current);
  }, [projectId]);
  const saved = () => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void lumen.writing.recordWords(projectId).then(setProgress), 2500);
  };
  return { progress, saved };
}

/** Documents under a node, in manuscript order (folders with text of their own count too). */
function documentsUnder(node: BinderNode): BinderNode[] {
  const out: BinderNode[] = [];
  const walk = (n: BinderNode) => {
    if ((!n.folder || n.words > 0) && !n.root) out.push(n);
    n.children.forEach(walk);
  };
  walk(node);
  return out;
}

function parentOf(binder: Binder, id: string): BinderNode | undefined {
  for (const n of binder.byId.values()) if (n.children.some((c) => c.id === id)) return n;
  return undefined;
}

export function ProjectView({ binder, view, go, ctx, pane }: { binder: Binder; view: WritingViewState; go: (v: View) => void; ctx: ShellCtx; pane: 0 | 1 }) {
  const { progress, saved } = useWordRecorder(binder.project.id);
  const [inspector, setInspector] = useState(() => stored("lumen.inspector", true));
  const [focus, setFocus] = useState(false);
  const [compiling, setCompiling] = useState(false);
  const [card, setCard] = useState<string>();
  const selected = view.docId ? binder.byId.get(view.docId) : undefined;
  const editable = binder.project.editable;
  const at = (v: Partial<WritingViewState>) => go({ section: "writing", projectId: binder.project.id, docId: view.docId, mode: view.mode, ...v });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "F11" || ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "f")) {
        if (selected && !selected.folder) {
          e.preventDefault();
          setFocus((v) => !v);
        }
      } else if ((e.ctrlKey || e.metaKey) && e.altKey && e.key.toLowerCase() === "i") {
        e.preventDefault();
        setInspector((v) => (store("lumen.inspector", !v), !v));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  if (!selected)
    return (
      <>
        <ScenePage rail={false} />
        <Overview binder={binder} progress={progress} onOpen={(id) => at({ docId: id })} onCompile={() => setCompiling(true)} />
      </>
    );

  const mode: WritingMode = view.mode ?? (selected.folder ? "corkboard" : "document");
  const board = selected.children.length ? selected : (parentOf(binder, selected.id) ?? selected);
  const inspected = (mode === "corkboard" || mode === "outliner") && card ? (binder.byId.get(card) ?? selected) : selected;

  // The theme dresses the writing too: the ground along the bottom, and up the right side the
  // rail (in the document and scrivenings), behind the inspector, which turns see-through for it.
  // The text column only moves over for the part of the rail the inspector doesn't cover.
  const text = mode === "document" || mode === "scrivenings";
  return (
    <div className="relative flex h-full" style={{ "--scene-beside": inspector ? `${INSPECTOR_WIDTH}px` : "0px" } as CSSProperties}>
      <ScenePage rail={text} />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 flex-none items-center gap-2 pr-14 pl-4">
          <span className="flex-1" />
          <Segmented value={mode} options={MODES.map((m) => ({ value: m.value, label: "", icon: m.icon }))} onChange={(m) => at({ mode: m })} />
          {progress && (progress.todayTarget > 0 || progress.today > 0) && (
            <span className="flex items-center gap-2 rounded-xl bg-hover py-1 pr-2.5 pl-1 text-[12px] text-muted" title="Words written today">
              <GoalRing value={progress.todayTarget ? progress.today / progress.todayTarget : 1} size={24} stroke={3} label="" />
              {progress.today.toLocaleString()}
              {progress.todayTarget ? ` / ${progress.todayTarget.toLocaleString()}` : ""}
            </span>
          )}
          <IconButton icon="focus" label="Focus mode (F11)" disabled={selected.folder && !selected.words} onClick={() => setFocus(true)} />
          <IconButton icon="file-output" label="Compile" onClick={() => setCompiling(true)} />
          <IconButton icon="panel-right" label="Inspector (Ctrl Alt I)" active={inspector} onClick={() => setInspector((v) => (store("lumen.inspector", !v), !v))} />
        </div>
        <div className="min-h-0 flex-1">
          {mode === "document" && <DocumentPane key={selected.id} id={selected.id} editable={editable} onSaved={saved} kind={binder.project.meta.kind} />}
          {mode === "scrivenings" && <Scrivenings key={selected.id} docs={documentsUnder(selected.folder ? selected : board)} editable={editable} onSaved={saved} kind={binder.project.meta.kind} />}
          {mode === "corkboard" && (
            <Corkboard binder={binder} folder={board} selected={card} onSelect={setCard} onOpen={(id) => at({ docId: id, mode: "document" })} editable={editable} />
          )}
          {mode === "outliner" && <Outliner binder={binder} folder={board} selected={card} onSelect={setCard} onOpen={(id) => at({ docId: id, mode: "document" })} editable={editable} />}
        </div>
      </div>
      {inspector && <Inspector key={inspected.id} node={inspected} binder={binder} />}
      {focus && !selected.folder && <Composition id={selected.id} editable={editable} onSaved={saved} progress={progress} onClose={() => setFocus(false)} kind={binder.project.meta.kind} />}
      {compiling && (
        <Suspense fallback={null}>
          <CompileDialog binder={binder} onClose={() => setCompiling(false)} />
        </Suspense>
      )}
      {/* Keeps lints quiet about unused context in split panes. */}
      <span hidden data-pane={pane} data-space={ctx.space.id} />
    </div>
  );
}

function IconButton({ icon, label, onClick, active, disabled }: { icon: IconName; label: string; onClick: () => void; active?: boolean; disabled?: boolean }) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`grid h-8 w-8 flex-none place-items-center rounded-lg transition-colors disabled:opacity-30 ${active ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-fg"}`}
    >
      <Icon name={icon} size={16} />
    </button>
  );
}

// ---- document ------------------------------------------------------------------------------

/** Loads a page and an edit session for it. */
function useDoc(id: string) {
  const page = useLive(() => getBlock(id), [id]);
  const [session, setSession] = useState<PageSession>();
  useEffect(() => {
    let live = true;
    void openPage(id).then((s) => (live ? setSession(s) : s.close()));
    return () => {
      live = false;
    };
  }, [id]);
  return { page, session };
}

const placeholderFor = (kind: string) => (kind === "screenplay" ? "INT. SOMEWHERE - NIGHT" : "Start writing…");

/** An empty document in a screenplay starts as a scene heading. */
function scriptStart(editor: LumenEditor, kind: string, editable: boolean) {
  if (kind !== "screenplay" || !editable) return;
  const doc = editor.document;
  const first = doc[0];
  if (doc.length === 1 && first && first.type === "paragraph" && Array.isArray(first.content) && !first.content.length)
    editor.updateBlock(first, { type: "script", props: { element: "scene" } } as never);
}

function DocumentPane({ id, editable, onSaved, kind }: { id: string; editable: boolean; onSaved: () => void; kind: string }) {
  const { page, session } = useDoc(id);
  const [editor, setEditor] = useState<LumenEditor>();
  const [words, setWords] = useState(0);
  if (!page || !session) return null;
  return (
    <div className="h-full overflow-y-auto">
      <div className="scene-pad-writing mx-auto max-w-[740px] px-14 pt-6 pb-[40vh]" data-kind={kind}>
        <Title page={page} readOnly={!editable} onEnter={() => editor?.focus()} />
        <div className="mt-2 mb-6 text-[12.5px] text-faint">
          {words.toLocaleString()} {words === 1 ? "word" : "words"}
        </div>
        <div className="writing-doc">
          <Editor
            page={page}
            session={session}
            editable={editable}
            onReady={(e) => (setEditor(e), scriptStart(e, kind, editable))}
            onWords={setWords}
            onSaved={onSaved}
            placeholder={placeholderFor(kind)}
          />
        </div>
      </div>
    </div>
  );
}

/** Several documents as one long page; each keeps its own place in the binder. */
function Scrivenings({ docs, editable, onSaved, kind }: { docs: BinderNode[]; editable: boolean; onSaved: () => void; kind: string }) {
  if (!docs.length) return <div className="grid h-full place-items-center text-[13.5px] text-muted">No documents in here yet.</div>;
  return (
    <div className="h-full overflow-y-auto">
      <div className="scene-pad-writing mx-auto max-w-[740px] px-14 pt-6 pb-[40vh]">
        {docs.map((d, i) => (
          <section key={d.id}>
            {i > 0 && (
              <div className="my-10 flex items-center justify-center gap-2 text-faint/70" aria-hidden>
                <span className="h-1 w-1 rounded-full bg-current" />
                <Icon name="feather" size={12} />
                <span className="h-1 w-1 rounded-full bg-current" />
              </div>
            )}
            <ScriveningsDoc id={d.id} editable={editable} onSaved={onSaved} kind={kind} />
          </section>
        ))}
      </div>
    </div>
  );
}

function ScriveningsDoc({ id, editable, onSaved, kind }: { id: string; editable: boolean; onSaved: () => void; kind: string }) {
  const { page, session } = useDoc(id);
  if (!page || !session) return <div className="h-24" />;
  return (
    <div className="writing-doc">
      <div className="mb-2 font-serif text-[22px] font-semibold text-muted">{page.properties.title?.map((s) => s.text).join("") || "Untitled"}</div>
      <Editor page={page} session={session} editable={editable} onSaved={onSaved} placeholder={placeholderFor(kind)} />
    </div>
  );
}

// ---- focus mode ----------------------------------------------------------------------------

function Composition({ id, editable, onSaved, onClose, progress, kind }: { id: string; editable: boolean; onSaved: () => void; onClose: () => void; progress: GoalProgress | undefined; kind: string }) {
  const { page, session } = useDoc(id);
  const [editor, setEditor] = useState<LumenEditor>();
  const [words, setWords] = useState(0);
  const [width, setWidth] = useState(() => {
    try {
      return Number(localStorage.getItem("lumen.focus.width")) || 680;
    } catch {
      return 680;
    }
  });
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Typewriter scrolling: the line being written stays in the middle of the screen.
  useEffect(() => {
    if (!editor) return;
    editor.focus();
    const onSel = () => {
      const sel = window.getSelection();
      const el = scroller.current;
      if (!sel?.rangeCount || !el || !el.contains(sel.anchorNode)) return;
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      if (!rect.height) return;
      const target = el.clientHeight * 0.45;
      const delta = rect.top - el.getBoundingClientRect().top - target;
      if (Math.abs(delta) > 24) el.scrollBy({ top: delta, behavior: "smooth" });
    };
    document.addEventListener("selectionchange", onSel);
    return () => document.removeEventListener("selectionchange", onSel);
  }, [editor]);

  if (!page || !session) return null;
  return createPortal(
    <div className="animate-fade fixed inset-0 z-40 flex flex-col" style={{ background: "color-mix(in srgb, var(--glass) 70%, transparent)", backdropFilter: "blur(18px) saturate(1.2)" }}>
      <div className="group flex h-14 flex-none items-center gap-3 px-6 opacity-30 transition-opacity hover:opacity-100">
        <span className="font-serif text-[15px] text-muted">{page.properties.title?.map((s) => s.text).join("") || "Untitled"}</span>
        <span className="flex-1" />
        <span className="text-[12.5px] text-muted">
          {words.toLocaleString()} words
          {progress?.todayTarget ? ` · ${progress.today.toLocaleString()} / ${progress.todayTarget.toLocaleString()} today` : ""}
        </span>
        <input
          type="range"
          min={480}
          max={960}
          step={20}
          value={width}
          onChange={(e) => {
            setWidth(Number(e.target.value));
            try {
              localStorage.setItem("lumen.focus.width", e.target.value);
            } catch {}
          }}
          className="w-28 accent-[var(--accent)]"
          aria-label="Page width"
        />
        <button onClick={onClose} className="flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-[12.5px] text-muted hover:bg-hover hover:text-fg">
          <Icon name="minimize-2" size={14} /> Esc
        </button>
      </div>
      <div ref={scroller} className="min-h-0 flex-1 overflow-y-auto">
        <div className="writing-doc composition mx-auto pt-[38vh] pb-[55vh]" style={{ maxWidth: width }}>
          <Editor page={page} session={session} editable={editable} onReady={setEditor} onWords={setWords} onSaved={onSaved} placeholder={placeholderFor(kind)} />
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ---- corkboard -----------------------------------------------------------------------------

interface BoardProps {
  binder: Binder;
  folder: BinderNode;
  selected: string | undefined;
  onSelect: (id: string) => void;
  onOpen: (id: string) => void;
  editable: boolean;
}

function Corkboard({ binder, folder, selected, onSelect, onOpen, editable }: BoardProps) {
  return (
    <div className="h-full overflow-y-auto" onClick={() => onSelect("")}>
      <div className="scene-room px-8 pt-4 pb-16">
        <div className="mb-4 flex items-baseline gap-3">
          <h2 className="font-serif text-[24px] font-semibold">{folder.title}</h2>
          <span className="text-[12.5px] text-faint">
            {folder.children.length} {folder.children.length === 1 ? "card" : "cards"} · {folder.totalWords.toLocaleString()} words
          </span>
        </div>
        <div className="grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))" }}>
          {folder.children.map((c, i) => (
            <IndexCard key={c.id} node={c} folder={folder} binder={binder} index={i} selected={selected === c.id} onSelect={() => onSelect(c.id)} onOpen={() => onOpen(c.id)} editable={editable} />
          ))}
          {editable && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                void lumen.writing.addDocument(folder.id).then(onSelect);
              }}
              className="grid min-h-[170px] place-items-center rounded-[18px] text-faint transition-colors hover:text-accent"
              style={{ background: "color-mix(in srgb, var(--hover) 60%, transparent)" }}
            >
              <span className="flex flex-col items-center gap-1 text-[13px]">
                <Icon name="plus" size={20} />
                New card
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function IndexCard({ node, folder, binder, index, selected, onSelect, onOpen, editable }: { node: BinderNode; folder: BinderNode; binder: Binder; index: number; selected: boolean; onSelect: () => void; onOpen: () => void; editable: boolean }) {
  const { theme } = useAmbient();
  const label = binder.project.meta.labels.find((l) => l.id === node.details.label);
  const status = binder.project.meta.statuses.find((s) => s.id === node.details.status);
  const [synopsis, setSynopsis] = useState(node.details.synopsis);
  const timer = useRef<number>(undefined);
  useEffect(() => setSynopsis(node.details.synopsis), [node.details.synopsis]);
  const { props, over } = useDragRow({
    id: node.id,
    kind: "binder",
    axis: "x",
    draggable: editable,
    onDrop: (d, where) => void lumen.writing.moveNode(d, folder.id, dropAt(node.id, where === "inside" ? "after" : where)).catch(() => {}),
  });
  const tint = label ? iconColor(label.color, theme.dark) : undefined;
  // A slight, stable tilt per card, like cards pinned by hand.
  const tilt = ((index * 37) % 5) - 2;
  return (
    <div
      {...props}
      onClick={(e) => {
        e.stopPropagation();
        onSelect();
      }}
      onDoubleClick={onOpen}
      className={`index-card group relative flex min-h-[170px] flex-col rounded-[18px] p-4 transition-all duration-200 hover:-translate-y-0.5 ${selected ? "shadow-[0_0_0_2px_var(--accent),0_20px_40px_-20px_var(--shadow)]" : "shadow-[0_14px_30px_-20px_var(--shadow)]"}`}
      style={{ background: "var(--surface)", transform: `rotate(${tilt * 0.25}deg)` }}
    >
      <DropMarker where={over} axis="x" />
      {tint && <span className="absolute inset-x-4 top-0 h-1 rounded-b-full" style={{ background: tint }} />}
      <div className="flex items-start gap-2">
        <Icon name={node.folder ? "folder" : "file-text"} size={14} className="mt-1 flex-none text-faint" />
        <span className="flex-1 font-serif text-[16px] leading-snug font-semibold">{node.title}</span>
      </div>
      <textarea
        value={synopsis}
        readOnly={!editable}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => {
          setSynopsis(e.target.value);
          window.clearTimeout(timer.current);
          const v = e.target.value;
          timer.current = window.setTimeout(() => void lumen.writing.setDetails(node.id, { synopsis: v }), 400);
        }}
        placeholder={editable ? "What happens here?" : ""}
        className="mt-2 min-h-[70px] flex-1 resize-none bg-transparent text-[13px] leading-relaxed text-muted placeholder:text-faint/70"
      />
      <div className="mt-2 flex items-center gap-2 text-[11.5px] text-faint">
        {status && <span className="rounded-md px-1.5 py-0.5" style={{ background: "var(--hover)" }}>{status.name}</span>}
        <span className="flex-1" />
        {!node.details.include && <Icon name="eye-off" size={12} />}
        <span className="tabular-nums">{(node.folder ? node.totalWords : node.words).toLocaleString()} w</span>
      </div>
    </div>
  );
}

// ---- outliner ------------------------------------------------------------------------------

function Outliner({ binder, folder, selected, onSelect, onOpen, editable }: BoardProps) {
  const rows = useMemo(() => {
    const out: { node: BinderNode; depth: number }[] = [];
    const walk = (n: BinderNode, depth: number) => n.children.forEach((c) => (out.push({ node: c, depth }), walk(c, depth + 1)));
    walk(folder, 0);
    return out;
  }, [folder]);
  const { theme } = useAmbient();
  const labels = binder.project.meta.labels;
  const statuses = binder.project.meta.statuses;
  return (
    <div className="scene-room h-full overflow-auto px-6 pt-2 pb-16">
      <table className="w-full min-w-[820px] border-separate border-spacing-y-0.5 text-[13px]">
        <thead>
          <tr className="text-left text-[11px] font-medium tracking-[0.1em] text-faint uppercase">
            <th className="w-[26%] px-3 py-2 font-medium">Title</th>
            <th className="px-3 py-2 font-medium">Synopsis</th>
            <th className="w-[130px] px-3 py-2 font-medium">Label</th>
            <th className="w-[130px] px-3 py-2 font-medium">Status</th>
            <th className="w-[80px] px-3 py-2 text-right font-medium">Words</th>
            <th className="w-[90px] px-3 py-2 text-right font-medium">Target</th>
            <th className="w-[60px] px-3 py-2 text-center font-medium">In</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ node, depth }) => {
            const words = node.folder ? node.totalWords : node.words;
            const t = node.details.target;
            return (
              <tr key={node.id} onClick={() => onSelect(node.id)} onDoubleClick={() => onOpen(node.id)} className={`group ${selected === node.id ? "bg-active" : "hover:bg-hover"} [&>td:first-child]:rounded-l-xl [&>td:last-child]:rounded-r-xl`}>
                <td className="px-3 py-1.5">
                  <span className="flex items-center gap-1.5" style={{ paddingLeft: depth * 16 }}>
                    <Icon name={node.folder ? "folder" : "file-text"} size={14} className="flex-none text-faint" />
                    <span className={`truncate ${node.folder ? "font-medium" : ""}`}>{node.title}</span>
                  </span>
                </td>
                <td className="px-3 py-1.5">
                  <InlineText value={node.details.synopsis} placeholder="—" editable={editable} onSave={(v) => lumen.writing.setDetails(node.id, { synopsis: v })} />
                </td>
                <td className="px-3 py-1" onClick={(e) => e.stopPropagation()}>
                  {editable ? (
                    <Select
                      value={node.details.label ?? ""}
                      options={[{ value: "", label: "No label" }, ...labels.map((l) => ({ value: l.id, label: l.name }))]}
                      onChange={(v) => void lumen.writing.setDetails(node.id, { label: v || null })}
                      className="!py-1.5 !text-[12.5px]"
                    />
                  ) : (
                    labels.find((l) => l.id === node.details.label)?.name
                  )}
                </td>
                <td className="px-3 py-1" onClick={(e) => e.stopPropagation()}>
                  {editable ? (
                    <Select
                      value={node.details.status ?? ""}
                      options={[{ value: "", label: "No status" }, ...statuses.map((s) => ({ value: s.id, label: s.name }))]}
                      onChange={(v) => void lumen.writing.setDetails(node.id, { status: v || null })}
                      className="!py-1.5 !text-[12.5px]"
                    />
                  ) : (
                    statuses.find((s) => s.id === node.details.status)?.name
                  )}
                </td>
                <td className="px-3 py-1.5 text-right tabular-nums">
                  <span style={t && words >= t ? { color: iconColor("green", theme.dark) } : undefined}>{words.toLocaleString()}</span>
                </td>
                <td className="px-3 py-1.5 text-right">
                  <InlineText value={t ? String(t) : ""} placeholder="—" numeric editable={editable} onSave={(v) => lumen.writing.setDetails(node.id, { target: Number(v) || 0 })} />
                </td>
                <td className="px-3 py-1.5 text-center" onClick={(e) => e.stopPropagation()}>
                  <button
                    disabled={!editable}
                    onClick={() => void lumen.writing.setDetails(node.id, { include: !node.details.include })}
                    className={`grid h-6 w-6 place-items-center rounded-md ${node.details.include ? "text-accent" : "text-faint"}`}
                    aria-label={node.details.include ? "In the manuscript" : "Left out"}
                  >
                    <Icon name={node.details.include ? "check" : "minus"} size={14} />
                  </button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {!rows.length && <div className="py-14 text-center text-[13.5px] text-muted">Nothing in here yet.</div>}
    </div>
  );
}

function InlineText({ value, placeholder, editable, numeric, onSave }: { value: string; placeholder: string; editable: boolean; numeric?: boolean; onSave: (v: string) => unknown }) {
  const [editing, setEditing] = useState(false);
  if (!editing || !editable)
    return (
      <span onDoubleClick={(e) => (e.stopPropagation(), editable && setEditing(true))} className={`block truncate ${numeric ? "text-right tabular-nums" : ""} ${value ? "text-muted" : "text-faint/60"}`}>
        {value || placeholder}
      </span>
    );
  return (
    <input
      autoFocus
      defaultValue={value}
      inputMode={numeric ? "numeric" : undefined}
      onClick={(e) => e.stopPropagation()}
      onBlur={(e) => {
        setEditing(false);
        if (e.target.value !== value) void onSave(e.target.value);
      }}
      onKeyDown={(e) => (e.key === "Enter" || e.key === "Escape") && e.currentTarget.blur()}
      className={`w-full rounded-lg bg-active px-2 py-1 ${numeric ? "text-right" : ""}`}
    />
  );
}

// ---- inspector -----------------------------------------------------------------------------

/** The inspector's width; the text column takes it into account when the theme's rail lies under it. */
const INSPECTOR_WIDTH = 300;

function Inspector({ node, binder }: { node: BinderNode; binder: Binder }) {
  const [tab, setTab] = useState<"details" | "snapshots">("details");
  return (
    <aside className="writing-inspector animate-fade relative z-[6] flex shrink-0 flex-col overflow-y-auto px-5 pt-14 pb-6 [&>*]:shrink-0" style={{ width: INSPECTOR_WIDTH }}>
      <div className="mb-1 truncate font-serif text-[18px] font-semibold">{node.title}</div>
      <div className="mb-4 text-[12px] text-faint">
        {(node.folder ? node.totalWords : node.words).toLocaleString()} words
        {node.details.target ? ` of ${node.details.target.toLocaleString()}` : ""}
      </div>
      {node.details.target > 0 && (
        <div className="-mt-2 mb-4 h-1.5 overflow-hidden rounded-full bg-active">
          <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.min(100, ((node.folder ? node.totalWords : node.words) / node.details.target) * 100)}%` }} />
        </div>
      )}
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: "details", label: "Details", icon: "sliders-horizontal" },
          { value: "snapshots", label: "Snapshots", icon: "camera" },
        ]}
      />
      {tab === "details" ? <Details key={node.id} node={node} binder={binder} /> : <Snapshots node={node} editable={binder.project.editable} />}
    </aside>
  );
}

function Details({ node, binder }: { node: BinderNode; binder: Binder }) {
  const { theme } = useAmbient();
  const editable = binder.project.editable;
  const [synopsis, setSynopsis] = useState(node.details.synopsis);
  const [notes, setNotes] = useState(node.details.notes);
  const [keyword, setKeyword] = useState("");
  const timer = useRef<number>(undefined);
  const set = (d: Partial<DocDetails>) => void lumen.writing.setDetails(node.id, d);
  const later = (d: Partial<DocDetails>) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => set(d), 400);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const { labels, statuses } = binder.project.meta;
  return (
    <div className="mt-2">
      <Field label="Synopsis">
        <textarea
          value={synopsis}
          readOnly={!editable}
          onChange={(e) => (setSynopsis(e.target.value), later({ synopsis: e.target.value }))}
          placeholder="What happens here, in a line or two"
          className="min-h-[90px] w-full resize-y rounded-xl bg-hover px-3 py-2.5 text-[13.5px] leading-relaxed placeholder:text-faint focus:bg-active"
        />
      </Field>
      <Field label="Label">
        <div className="flex flex-wrap gap-1">
          {labels.map((l) => (
            <button
              key={l.id}
              disabled={!editable}
              onClick={() => set({ label: node.details.label === l.id ? null : l.id })}
              className={`flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] transition-colors ${node.details.label === l.id ? "bg-active text-fg" : "text-muted hover:bg-hover"}`}
            >
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: iconColor(l.color, theme.dark) }} />
              {l.name}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Status">
        <Select
          value={node.details.status ?? ""}
          options={[{ value: "", label: "No status" }, ...statuses.map((s) => ({ value: s.id, label: s.name }))]}
          onChange={(v) => editable && set({ status: v || null })}
        />
      </Field>
      <Field label="Keywords">
        <div className="flex flex-wrap items-center gap-1">
          {node.details.keywords.map((k) => (
            <button key={k} disabled={!editable} onClick={() => set({ keywords: node.details.keywords.filter((x) => x !== k) })} className="flex items-center gap-1 rounded-lg bg-accent-soft px-2 py-0.5 text-[12px] text-accent">
              {k}
              {editable && <Icon name="x" size={11} />}
            </button>
          ))}
          {editable && (
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === ",") && keyword.trim()) {
                  e.preventDefault();
                  set({ keywords: [...node.details.keywords, keyword.trim()] });
                  setKeyword("");
                }
              }}
              placeholder="Add a keyword"
              className="min-w-[90px] flex-1 bg-transparent px-1.5 py-0.5 text-[12.5px] placeholder:text-faint"
            />
          )}
        </div>
      </Field>
      <Field label="Word target">
        <TextInput
          type="number"
          min={0}
          step={100}
          disabled={!editable}
          defaultValue={node.details.target || ""}
          placeholder="None"
          onBlur={(e) => set({ target: Number(e.target.value) || 0 })}
        />
      </Field>
      <div className="mt-4 flex items-center justify-between">
        <span className="text-[13px]">Include in the manuscript</span>
        <Toggle checked={node.details.include} onChange={(v) => editable && set({ include: v })} label="Include in the manuscript" />
      </div>
      <Field label="Notes">
        <textarea
          value={notes}
          readOnly={!editable}
          onChange={(e) => (setNotes(e.target.value), later({ notes: e.target.value }))}
          placeholder="Ideas, questions, things to fix"
          className="min-h-[120px] w-full resize-y rounded-xl bg-hover px-3 py-2.5 text-[13.5px] leading-relaxed placeholder:text-faint focus:bg-active"
        />
      </Field>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="mt-4">
      <div className="mb-1.5 text-[11.5px] font-medium tracking-[0.1em] text-faint uppercase">{label}</div>
      {children}
    </div>
  );
}

function Snapshots({ node, editable }: { node: BinderNode; editable: boolean }) {
  const snaps = useLive(() => lumen.writing.snapshots(node.id), [node.id]) ?? [];
  const [name, setName] = useState("");
  const [comparing, setComparing] = useState<Snapshot>();
  const toast = useToast();
  return (
    <div className="mt-4">
      {editable && (
        <div className="flex gap-1.5">
          <TextInput
            placeholder="Name (optional)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            onKeyDown={async (e) => {
              if (e.key === "Enter") {
                await lumen.writing.takeSnapshot(node.id, name);
                setName("");
                toast("Snapshot taken", { icon: "camera" });
              }
            }}
          />
          <button
            onClick={async () => {
              await lumen.writing.takeSnapshot(node.id, name);
              setName("");
              toast("Snapshot taken", { icon: "camera" });
            }}
            className="grid w-10 flex-none place-items-center rounded-xl bg-accent text-accent-fg hover:brightness-110"
            aria-label="Take a snapshot"
          >
            <Icon name="camera" size={16} />
          </button>
        </div>
      )}
      <p className="mt-2 text-[12px] leading-snug text-faint">A snapshot keeps this document as it is now, so you can try things and go back.</p>
      <div className="mt-3 space-y-1">
        {snaps.map((s) => (
          <button key={s.id} onClick={() => setComparing(s)} className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-hover">
            <Icon name="file-clock" size={15} className="flex-none text-muted" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px]">{s.name}</span>
              <span className="block text-[11.5px] text-faint">
                {new Date(s.takenAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })} · {s.words.toLocaleString()} words
              </span>
            </span>
          </button>
        ))}
        {!snaps.length && <div className="py-4 text-center text-[12.5px] text-faint">No snapshots yet</div>}
      </div>
      {comparing && <CompareDialog snapshot={comparing} editable={editable} onClose={() => setComparing(undefined)} />}
    </div>
  );
}

function CompareDialog({ snapshot, editable, onClose }: { snapshot: Snapshot; editable: boolean; onClose: () => void }) {
  const texts = useLive(() => lumen.writing.compareSnapshot(snapshot.id), [snapshot.id]);
  const parts = useMemo(() => (texts ? diffWords(texts.before, texts.now) : []), [texts]);
  const toast = useToast();
  const changed = parts.some((p) => p.kind !== "same");
  return createPortal(
    <div className="animate-fade fixed inset-0 z-50 grid place-items-center p-6" style={{ background: "var(--scrim)" }} onMouseDown={onClose}>
      <ScenePerch />
      <div className="surface animate-pop flex max-h-[86vh] w-[min(760px,94vw)] flex-col rounded-[28px] p-7" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-1 text-[11px] font-medium tracking-[0.14em] text-faint uppercase">Snapshot</div>
        <h2 className="font-serif text-[24px] font-semibold">{snapshot.name}</h2>
        <div className="mt-1 mb-4 flex gap-3 text-[12.5px] text-muted">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-[color-mix(in_srgb,var(--danger)_70%,transparent)]" /> Only in the snapshot
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-accent" /> Written since
          </span>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto rounded-2xl bg-hover px-5 py-4 font-serif text-[15.5px] leading-[1.75] whitespace-pre-wrap">
          {!changed && <span className="font-sans text-[13.5px] text-muted">No changes since this snapshot.</span>}
          {changed &&
            parts.map((p, i) =>
              p.kind === "same" ? (
                <span key={i} className="text-muted">
                  {p.text}
                </span>
              ) : p.kind === "added" ? (
                <span key={i} className="rounded bg-accent-soft text-fg">
                  {p.text}
                </span>
              ) : (
                <span key={i} className="rounded text-fg line-through decoration-[var(--danger)]" style={{ background: "color-mix(in srgb, var(--danger) 14%, transparent)" }}>
                  {p.text}
                </span>
              ),
            )}
        </div>
        <div className="mt-5 flex items-center gap-2">
          {editable && (
            <button
              onClick={async () => {
                await lumen.writing.deleteSnapshot(snapshot.id);
                onClose();
              }}
              className="rounded-xl px-3 py-2 text-[13px] text-danger hover:bg-hover"
            >
              Delete snapshot
            </button>
          )}
          <span className="flex-1" />
          <button onClick={onClose} className="rounded-xl px-4 py-2 text-[13.5px] text-muted hover:bg-hover hover:text-fg">
            Close
          </button>
          {editable && changed && (
            <button
              onClick={async () => {
                await lumen.writing.restoreSnapshot(snapshot.id);
                toast("Restored. The version you had is kept as a snapshot too.", { icon: "rotate-ccw" });
                onClose();
              }}
              className="rounded-xl bg-accent px-4 py-2 text-[13.5px] font-medium text-accent-fg hover:brightness-110"
            >
              Restore this version
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ---- overview ------------------------------------------------------------------------------

function Overview({ binder, progress, onOpen, onCompile }: { binder: Binder; progress: GoalProgress | undefined; onOpen: (id: string) => void; onCompile: () => void }) {
  const { project } = binder;
  const history = useLive(() => lumen.writing.history(project.id), [project.id]) ?? [];
  const editable = project.editable;
  const draft = binder.roots.draft;
  return (
    <div className="h-full overflow-y-auto">
      <div className="scene-room mx-auto max-w-[880px] px-10 pt-12 pb-16">
        <ProjectTitle id={project.id} title={project.title} editable={editable} />
        <div className="mt-2 mb-8 flex flex-wrap items-center gap-2">
          {draft && (
            <button onClick={() => onOpen(draft.id)} className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-[13.5px] font-medium text-accent-fg hover:brightness-110">
              <Icon name="layout-grid" size={15} /> Open the draft
            </button>
          )}
          <button onClick={onCompile} className="flex items-center gap-2 rounded-xl bg-hover px-4 py-2 text-[13.5px] hover:bg-active">
            <Icon name="file-output" size={15} /> Compile
          </button>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <Stat label="Draft" value={`${binder.draftWords.toLocaleString()}`} sub={project.target.words ? `of ${project.target.words.toLocaleString()} words` : "words"}>
            {project.target.words > 0 && <GoalRing value={progress?.done ?? 0} size={52} />}
          </Stat>
          <Stat label="Today" value={(progress?.today ?? 0).toLocaleString()} sub={progress?.todayTarget ? `of ${progress.todayTarget.toLocaleString()} words` : "words written"}>
            {progress?.todayTarget ? <GoalRing value={(progress.today ?? 0) / progress.todayTarget} size={52} /> : null}
          </Stat>
          <Stat label="Streak" value={`${progress?.streak ?? 0}`} sub={progress?.streak === 1 ? "day" : "days in a row"}>
            <Icon name="flame" size={30} className={progress?.streak ? "text-accent" : "text-faint"} />
          </Stat>
        </div>

        <section className="mt-6 rounded-[24px] p-5" style={{ background: "var(--hover)" }}>
          <h3 className="mb-3 text-[12px] font-medium tracking-[0.14em] text-muted uppercase">Last 30 days</h3>
          <HistoryChart history={history} target={progress?.todayTarget ?? 0} />
        </section>

        <Goals binder={binder} progress={progress} />
        <SourcesSection binder={binder} />
        {editable && <LabelsAndStatuses binder={binder} />}
      </div>
    </div>
  );
}

function ProjectTitle({ id, title, editable }: { id: string; title: string; editable: boolean }) {
  const page = useLive(() => getBlock(id), [id]);
  if (!page) return <h1 className="font-serif text-[40px] font-semibold">{title}</h1>;
  return <Title page={page as Block} readOnly={!editable} onEnter={() => {}} />;
}

function Stat({ label, value, sub, children }: { label: string; value: string; sub: string; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-4 rounded-[24px] p-5" style={{ background: "var(--hover)" }}>
      <div className="min-w-0 flex-1">
        <div className="text-[11.5px] font-medium tracking-[0.12em] text-faint uppercase">{label}</div>
        <div className="mt-1 font-serif text-[30px] leading-none font-semibold tabular-nums">{value}</div>
        <div className="mt-1 text-[12.5px] text-muted">{sub}</div>
      </div>
      {children}
    </div>
  );
}

function HistoryChart({ history, target }: { history: { day: string; words: number }[]; target: number }) {
  const today = todayYmd();
  const days = Array.from({ length: 30 }, (_, i) => addDays(today, i - 29));
  const byDay = new Map(history.map((h) => [h.day, h.words]));
  const max = Math.max(target, ...days.map((d) => byDay.get(d) ?? 0), 1);
  const [hover, setHover] = useState<string>();
  return (
    <div>
      <div className="relative flex h-32 items-end gap-[3px]">
        {target > 0 && (
          <span className="pointer-events-none absolute inset-x-0 h-px" style={{ bottom: `${(target / max) * 100}%`, background: "color-mix(in srgb, var(--accent) 40%, transparent)" }} />
        )}
        {days.map((d) => {
          const w = byDay.get(d) ?? 0;
          return (
            <div key={d} className="group relative flex h-full flex-1 items-end" onMouseEnter={() => setHover(d)} onMouseLeave={() => setHover(undefined)}>
              <div
                className={`w-full rounded-t-[4px] transition-all duration-300 ${w ? (target && w >= target ? "bg-accent" : "bg-[color-mix(in_srgb,var(--accent)_55%,transparent)]") : "bg-active"}`}
                style={{ height: w ? `${Math.max(4, (w / max) * 100)}%` : 3 }}
              />
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between text-[11.5px] text-faint">
        <span>{parseYmd(days[0]!).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
        <span className="text-muted">{hover ? `${parseYmd(hover).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })} · ${(byDay.get(hover) ?? 0).toLocaleString()} words` : ""}</span>
        <span>Today</span>
      </div>
    </div>
  );
}

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 0];

function Goals({ binder, progress }: { binder: Binder; progress: GoalProgress | undefined }) {
  const { project } = binder;
  const t = project.target;
  const editable = project.editable;
  const set = (p: Parameters<typeof lumen.writing.setTarget>[1]) => void lumen.writing.setTarget(project.id, p);
  const dayName = (d: number) => new Date(2026, 10, 1 + d).toLocaleDateString(undefined, { weekday: "short" }); // 1 Nov 2026 was a Sunday
  return (
    <section className="mt-6 rounded-[24px] p-5" style={{ background: "var(--hover)" }}>
      <h3 className="mb-1 text-[12px] font-medium tracking-[0.14em] text-muted uppercase">Goals</h3>
      <p className="mb-4 text-[12.5px] text-muted">
        {t.deadline && t.words && progress?.daysLeft !== null && progress?.daysLeft !== undefined
          ? progress.daysLeft > 0
            ? `${progress.daysLeft} writing ${progress.daysLeft === 1 ? "day" : "days"} left. About ${progress.todayTarget.toLocaleString()} words a day gets you there.`
            : "The deadline has passed. Set a new one when you're ready."
          : "Set a word count and a deadline, and Lumen works out each day's share."}
      </p>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1.5 block text-[12px] text-faint">Draft target (words)</span>
          <TextInput type="number" min={0} step={1000} disabled={!editable} defaultValue={t.words || ""} placeholder="e.g. 80000" onBlur={(e) => set({ words: Number(e.target.value) || 0 })} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[12px] text-faint">Deadline</span>
          <TextInput type="date" disabled={!editable} defaultValue={t.deadline ?? ""} onChange={(e) => set({ deadline: e.target.value || null })} />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-[12px] text-faint">Daily target (0 = from the deadline)</span>
          <TextInput type="number" min={0} step={100} disabled={!editable} defaultValue={t.session || ""} placeholder="Automatic" onBlur={(e) => set({ session: Number(e.target.value) || 0 })} />
        </label>
      </div>
      <div className="mt-4">
        <span className="mb-1.5 block text-[12px] text-faint">Writing days</span>
        <div className="flex gap-1">
          {WEEKDAYS.map((d) => {
            const rest = t.restDays.includes(d);
            return (
              <button
                key={d}
                disabled={!editable}
                onClick={() => set({ restDays: rest ? t.restDays.filter((x) => x !== d) : [...t.restDays, d] })}
                className={`h-9 w-12 rounded-xl text-[12.5px] transition-colors ${rest ? "bg-transparent text-faint line-through" : "bg-accent-soft text-accent"}`}
              >
                {dayName(d)}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function LabelsAndStatuses({ binder }: { binder: Binder }) {
  const { theme } = useAmbient();
  const { project } = binder;
  const [labels, setLabels] = useState<Label[]>(project.meta.labels);
  const [statuses, setStatuses] = useState<Status[]>(project.meta.statuses);
  useEffect(() => setLabels(project.meta.labels), [project.meta.labels]);
  useEffect(() => setStatuses(project.meta.statuses), [project.meta.statuses]);
  const saveLabels = (next: Label[]) => (setLabels(next), void lumen.writing.setProjectMeta(project.id, { labels: next }));
  const saveStatuses = (next: Status[]) => (setStatuses(next), void lumen.writing.setProjectMeta(project.id, { statuses: next }));
  const newId = () => Math.random().toString(36).slice(2, 9);
  return (
    <section className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2">
      <div className="rounded-[24px] p-5" style={{ background: "var(--hover)" }}>
        <h3 className="mb-3 text-[12px] font-medium tracking-[0.14em] text-muted uppercase">Labels</h3>
        {labels.map((l, i) => (
          <div key={l.id} className="group flex items-center gap-2 py-1">
            <button
              onClick={() => saveLabels(labels.map((x, j) => (j === i ? { ...x, color: LABEL_COLORS[(LABEL_COLORS.indexOf(x.color) + 1) % LABEL_COLORS.length]! } : x)))}
              className="h-4 w-4 flex-none rounded-full transition-transform hover:scale-110"
              style={{ background: iconColor(l.color, theme.dark) }}
              title="Change color"
            />
            <input defaultValue={l.name} onBlur={(e) => e.target.value.trim() && e.target.value !== l.name && saveLabels(labels.map((x, j) => (j === i ? { ...x, name: e.target.value.trim() } : x)))} className="min-w-0 flex-1 rounded-lg bg-transparent px-1.5 py-1 text-[13.5px] focus:bg-active" />
            <button onClick={() => saveLabels(labels.filter((_, j) => j !== i))} className="grid h-7 w-7 place-items-center rounded-lg text-faint opacity-0 group-hover:opacity-100 hover:bg-active hover:text-fg" aria-label="Remove label">
              <Icon name="x" size={13} />
            </button>
          </div>
        ))}
        <button onClick={() => saveLabels([...labels, { id: newId(), name: "New label", color: LABEL_COLORS[labels.length % LABEL_COLORS.length]! }])} className="mt-1 flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[12.5px] text-accent hover:bg-active">
          <Icon name="plus" size={13} /> Add label
        </button>
      </div>
      <div className="rounded-[24px] p-5" style={{ background: "var(--hover)" }}>
        <h3 className="mb-3 text-[12px] font-medium tracking-[0.14em] text-muted uppercase">Statuses</h3>
        {statuses.map((s, i) => (
          <div key={s.id} className="group flex items-center gap-2 py-1">
            <span className="w-5 text-right text-[11.5px] text-faint tabular-nums">{i + 1}</span>
            <input defaultValue={s.name} onBlur={(e) => e.target.value.trim() && e.target.value !== s.name && saveStatuses(statuses.map((x, j) => (j === i ? { ...x, name: e.target.value.trim() } : x)))} className="min-w-0 flex-1 rounded-lg bg-transparent px-1.5 py-1 text-[13.5px] focus:bg-active" />
            <button onClick={() => saveStatuses(statuses.filter((_, j) => j !== i))} className="grid h-7 w-7 place-items-center rounded-lg text-faint opacity-0 group-hover:opacity-100 hover:bg-active hover:text-fg" aria-label="Remove status">
              <Icon name="x" size={13} />
            </button>
          </div>
        ))}
        <button onClick={() => saveStatuses([...statuses, { id: newId(), name: "New status" }])} className="mt-1 flex items-center gap-1.5 rounded-lg px-1.5 py-1 text-[12.5px] text-accent hover:bg-active">
          <Icon name="plus" size={13} /> Add status
        </button>
      </div>
    </section>
  );
}
