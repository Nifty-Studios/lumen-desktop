// A PDF page in Lumen. Three ways to work with it, switchable at any time:
// - Mark up: highlight, add notes and text boxes, draw (or sign), fill forms, rotate, reorder and
//   remove pages. The original stays as it was; "Save as PDF" draws everything into a new file.
// - Edit text: change the PDF's own words in place (they're covered and rewritten in a standard
//   font). Best on simple documents; switch back if a page doesn't take it well.
// - Convert: turn the text into an editable Lumen page, or straight into a Word file.

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type { Block } from "@lumen/shared/schema/client";
import { DEFAULT_LAYOUT } from "@lumen/shared/compile";
import { uuidv7 } from "@lumen/shared";
import type { IconName } from "@lumen/shared/icons";
import { lumen } from "../../db/client";
import { getSpace } from "../../data/workspace";
import { Icon } from "../../components/Icon";
import { Segmented, Select, useToast } from "../../components/ui";
import { saveBytes } from "../../lib/files";
import { exportPage } from "../../lib/pageExport";
import { buildPdf, formFields, HIGHLIGHTS, openPdfDoc, pageText, pdfToMarkdown, type FormField, type Mark, type PageOps, type PdfMode, type TextItem } from "../../lib/pdf";
import { fileName } from "../../lib/render";
import { PICTURE_NOTE, pagePictures, readingOf, recolor, useInk, type PictureKind } from "../../lib/reading";

type Tool = "select" | "highlight" | "note" | "text" | "draw";
type PdfRef = { id: string; name: string; type: string; size: number; mode?: PdfMode };

const INKS = ["#1d1d1f", "#2752c9", "#c7342b"];

const TOOLS: { id: Tool; icon: IconName; label: string }[] = [
  { id: "select", icon: "move", label: "Select" },
  { id: "highlight", icon: "highlighter", label: "Highlight" },
  { id: "note", icon: "sticky-note", label: "Note" },
  { id: "text", icon: "type", label: "Text" },
  { id: "draw", icon: "pencil", label: "Draw or sign" },
];

const write = (pageId: string, path: string[], value: unknown) =>
  lumen.store.write([{ table: "block", id: pageId, changes: [{ path, value: value as never }, { path: ["last_edited_time"], value: Date.now() }] }]);

export function PdfView({ page, readOnly, onOpen }: { page: Block; readOnly: boolean; onOpen: (id: string) => void }) {
  const ref = page.format.pdf as unknown as PdfRef;
  const toast = useToast();
  const [bytes, setBytes] = useState<Uint8Array | null>();
  const [doc, setDoc] = useState<PDFDocumentProxy>();
  const [mode, setModeState] = useState<PdfMode>(ref.mode ?? "view");
  const [tool, setTool] = useState<Tool>("select");
  const [color, setColor] = useState(HIGHLIGHTS[0]!);
  const [panel, setPanel] = useState<"pages" | "form" | null>(null);
  const [selected, setSelected] = useState<string>();
  const [zoom, setZoom] = useState(1);
  const [saving, setSaving] = useState(false);
  const stored = (page.properties.pdf_marks as unknown as Mark[] | undefined) ?? [];
  const [marks, setMarks] = useState<Mark[]>(stored);
  const ops = (page.properties.pdf_pages as unknown as PageOps | undefined) ?? undefined;
  const fields = (page.properties.pdf_fields as unknown as Record<string, string | boolean> | undefined) ?? {};
  const timer = useRef<number>(undefined);
  // On the theme, pages are recolored in "Mark up" only: "Edit text" covers words with paper.
  const themed = readingOf(page.format as Record<string, unknown>) === "theme" && mode === "view";
  const ink = useInk();

  // Another device's marks arrive with the page.
  useEffect(() => setMarks((page.properties.pdf_marks as unknown as Mark[] | undefined) ?? []), [page.properties.pdf_marks]);

  useEffect(() => {
    let live = true;
    void lumen.files.get(ref.id).then(async (b) => {
      if (!live) return;
      setBytes(b ?? null);
      if (b) setDoc(await openPdfDoc(b));
    });
    return () => {
      live = false;
    };
  }, [ref.id]);

  const saveMarks = (next: Mark[]) => {
    setMarks(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void write(page.id, ["properties", "pdf_marks"], next), 300);
  };
  const addMark = (m: Mark) => saveMarks([...marks, m]);
  const updateMark = (id: string, patch: Partial<Mark>) => saveMarks(marks.map((m) => (m.id === id ? ({ ...m, ...patch } as Mark) : m)));
  const removeMark = (id: string) => saveMarks(marks.filter((m) => m.id !== id));
  const setMode = (m: PdfMode) => {
    setModeState(m);
    void write(page.id, ["format", "pdf", "mode"], m);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "Delete" || e.key === "Backspace") && selected && !(e.target as HTMLElement).closest("input,textarea,[contenteditable=true]")) {
        removeMark(selected);
        setSelected(undefined);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const order = ops?.order ?? (doc ? Array.from({ length: doc.numPages }, (_, i) => i) : []);

  const savePdf = async () => {
    if (!bytes) return;
    setSaving(true);
    try {
      const out = await buildPdf(bytes, marks, ops, fields);
      const path = await saveBytes(`${fileName(page.properties.title?.map((t) => t.text).join("") || ref.name.replace(/\.pdf$/i, ""))}.pdf`, out, { name: "PDF", extensions: ["pdf"] });
      if (path) toast("Saved the PDF with your changes", { icon: "file-output" });
    } catch (e) {
      toast(`Couldn't save: ${e instanceof Error ? e.message : String(e)}`, { tone: "error" });
    } finally {
      setSaving(false);
    }
  };

  if (bytes === null)
    return (
      <div className="grid h-[60vh] place-items-center text-center text-[14px] text-muted">
        <div>
          <Icon name="cloud-off" size={30} className="mx-auto mb-2 text-faint" />
          This PDF isn't on this device yet.
          <div className="text-[12.5px] text-faint">It downloads when you're online and signed in.</div>
        </div>
      </div>
    );
  if (!doc) return <div className="grid h-[60vh] place-items-center text-muted">Opening the PDF…</div>;

  return (
    <div className="flex min-h-full flex-col">
      {/* Toolbar */}
      <div className="sticky top-12 z-10 mx-4 mb-2 flex flex-wrap items-center gap-2 rounded-2xl bg-glass px-2 py-1.5 shadow-[0_10px_30px_-18px_var(--shadow)] backdrop-blur-xl">
        <Segmented
          value={mode}
          onChange={setMode}
          options={[
            { value: "view", label: "Mark up", icon: "highlighter" },
            { value: "edit", label: "Edit text", icon: "type" },
            { value: "convert", label: "Convert", icon: "file-output" },
          ]}
        />
        {mode === "view" && !readOnly && (
          <>
            <span className="mx-1 h-5 w-px" />
            {TOOLS.map((t) => (
              <button
                key={t.id}
                title={t.label}
                onClick={() => {
                  setTool(t.id);
                  // Each tool has its own colors: highlighter pens, or ink for writing and drawing.
                  const palette = t.id === "highlight" ? HIGHLIGHTS : INKS;
                  if (!palette.includes(color)) setColor(palette[0]!);
                }}
                className={`grid h-8 w-8 place-items-center rounded-lg transition-colors ${tool === t.id ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover hover:text-fg"}`}
              >
                <Icon name={t.icon} size={16} />
              </button>
            ))}
            {(tool === "highlight" || tool === "draw" || tool === "text") && (
              <span className="flex gap-1 px-1">
                {(tool === "highlight" ? HIGHLIGHTS : INKS).map((c) => (
                  <button key={c} onClick={() => setColor(c)} className="h-5 w-5 rounded-full transition-transform hover:scale-110" style={{ background: c, boxShadow: color === c ? "0 0 0 2px var(--surface), 0 0 0 4px var(--accent)" : undefined }} aria-label="Color" />
                ))}
              </span>
            )}
          </>
        )}
        <span className="flex-1" />
        <button onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-hover" aria-label="Zoom out">
          <Icon name="minus" size={15} />
        </button>
        <span className="w-10 text-center text-[12px] text-faint tabular-nums">{Math.round(zoom * 100)}%</span>
        <button onClick={() => setZoom((z) => Math.min(2.5, z + 0.15))} className="grid h-8 w-8 place-items-center rounded-lg text-muted hover:bg-hover" aria-label="Zoom in">
          <Icon name="plus" size={15} />
        </button>
        {mode === "view" && (
          <>
            <button onClick={() => setPanel(panel === "pages" ? null : "pages")} className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] ${panel === "pages" ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover"}`}>
              <Icon name="layers" size={15} /> Pages
            </button>
            <FormButton bytes={bytes} active={panel === "form"} onClick={() => setPanel(panel === "form" ? null : "form")} />
          </>
        )}
        <button disabled={saving} onClick={() => void savePdf()} className="flex h-8 items-center gap-1.5 rounded-lg bg-accent px-3 text-[13px] font-medium text-accent-fg hover:brightness-110 disabled:opacity-50">
          <Icon name="download" size={15} /> Save as PDF
        </button>
      </div>

      <div className="flex min-h-0 flex-1">
        <div className="min-w-0 flex-1 pb-24" onPointerDown={() => setSelected(undefined)}>
          {mode === "convert" ? (
            <Convert doc={doc} page={page} marks={marks} onOpen={onOpen} />
          ) : (
            order.map((index, pos) => (
              <PdfPage
                key={`${index}-${ops?.rotate[index] ?? 0}`}
                doc={doc}
                index={index}
                position={pos}
                rotation={ops?.rotate[index] ?? 0}
                zoom={zoom}
                marks={marks.filter((m) => m.page === index)}
                mode={mode}
                tool={readOnly ? "select" : tool}
                color={color}
                themed={themed}
                inkColor={ink}
                readOnly={readOnly}
                selected={selected}
                onSelect={setSelected}
                onAdd={addMark}
                onUpdate={updateMark}
                onRemove={removeMark}
              />
            ))
          )}
        </div>
        {panel === "pages" && <PagesPanel doc={doc} pageId={page.id} ops={ops} readOnly={readOnly} />}
        {panel === "form" && bytes && <FormPanel bytes={bytes} pageId={page.id} values={fields} readOnly={readOnly} />}
      </div>
    </div>
  );
}

// ---- one page ------------------------------------------------------------------------------

interface PageProps {
  doc: PDFDocumentProxy;
  index: number;
  position: number;
  rotation: number;
  zoom: number;
  marks: Mark[];
  mode: PdfMode;
  tool: Tool;
  color: string;
  /** Show the page on the theme instead of paper (pages with pictures still ask first). */
  themed: boolean;
  inkColor: [number, number, number];
  readOnly: boolean;
  selected: string | undefined;
  onSelect: (id: string | undefined) => void;
  onAdd: (m: Mark) => void;
  onUpdate: (id: string, patch: Partial<Mark>) => void;
  onRemove: (id: string) => void;
}

function PdfPage({ doc, index, position, rotation, zoom, marks, mode, tool, color, themed, inkColor, readOnly, selected, onSelect, onAdd, onUpdate, onRemove }: PageProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ w: number; h: number }>();
  const [text, setText] = useState<TextItem[]>([]);
  const [drag, setDrag] = useState<{ x: number; y: number; x2: number; y2: number } | null>(null);
  const [ink, setInk] = useState<[number, number][] | null>(null);
  const visible = useVisible(box);
  // What on this page won't recolor well (undefined = not checked yet), and the reader's
  // "show it on the theme anyway" for this page.
  const [pictures, setPictures] = useState<PictureKind | null>();
  const [anyway, setAnyway] = useState(false);
  useEffect(() => {
    if (!themed || !visible || pictures !== undefined) return;
    let live = true;
    void pagePictures(doc, index).then((k) => live && setPictures(k));
    return () => {
      live = false;
    };
  }, [themed, visible, doc, index, pictures]);
  const paint = themed && pictures !== undefined && (pictures === null || anyway);
  const holes = rotation === 0 ? marks.filter((m): m is Extract<Mark, { kind: "edit" }> => m.kind === "edit").map(({ x, y, w, h }) => ({ x, y, w, h })) : [];
  const holeKey = holes.map((h) => `${h.x},${h.y},${h.w},${h.h}`).join(";");
  const inkKey = paint ? inkColor.join() : "";

  // Draw the page (only once it's near the screen).
  useEffect(() => {
    if (!visible) return;
    let task: { cancel(): void; promise: Promise<unknown> } | undefined;
    let live = true;
    void (async () => {
      const p = await doc.getPage(index + 1);
      const base = p.getViewport({ scale: 1, rotation: (p.rotate + rotation) % 360 });
      const width = Math.min(860, (box.current?.parentElement?.clientWidth ?? 860) - 48) * zoom;
      const scale = width / base.width;
      const view = p.getViewport({ scale: scale * devicePixelRatio, rotation: (p.rotate + rotation) % 360 });
      const c = canvas.current;
      if (!c || !live) return;
      c.width = view.width;
      c.height = view.height;
      setSize({ w: view.width / devicePixelRatio, h: view.height / devicePixelRatio });
      task = p.render({ canvas: c, canvasContext: c.getContext("2d", { willReadFrequently: paint })!, viewport: view }) as unknown as typeof task;
      const done = await task!.promise.then(
        () => true,
        () => false,
      );
      if (done && live && paint) recolor(c, inkColor, holes);
    })();
    return () => {
      live = false;
      task?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- ink and holes are covered by their keys
  }, [doc, index, rotation, zoom, visible, paint, inkKey, holeKey]);

  useEffect(() => {
    if (!visible || (mode !== "edit" && tool !== "highlight")) return;
    void pageText(doc, index).then((t) => setText(t.items));
  }, [doc, index, mode, tool, visible]);

  // Marks are stored unrotated; a rotated page shows them only after saving.
  const showMarks = rotation === 0;
  const frac = (e: ReactPointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] as [number, number];
  };

  const down = (e: ReactPointerEvent) => {
    if (mode !== "view" || readOnly || tool === "select" || !showMarks) return;
    e.stopPropagation();
    const [x, y] = frac(e);
    if (tool === "highlight") setDrag({ x, y, x2: x, y2: y });
    else if (tool === "draw") {
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      setInk([[x, y]]);
    } else if (tool === "note") {
      const id = uuidv7();
      onAdd({ id, kind: "note", page: index, x, y, text: "" });
      onSelect(id);
    } else if (tool === "text") {
      const id = uuidv7();
      onAdd({ id, kind: "text", page: index, x, y, text: "", size: 12, color });
      onSelect(id);
    }
  };
  const move = (e: ReactPointerEvent) => {
    if (drag) {
      const [x2, y2] = frac(e);
      setDrag({ ...drag, x2, y2 });
    } else if (ink) setInk([...ink, frac(e)]);
  };
  const up = () => {
    if (drag) {
      const [x1, x2] = [Math.min(drag.x, drag.x2), Math.max(drag.x, drag.x2)];
      const [y1, y2] = [Math.min(drag.y, drag.y2), Math.max(drag.y, drag.y2)];
      // Snap to the words under the drag; with no words there, highlight the box itself.
      const hit = text.filter((t) => t.x < x2 && t.x + t.w > x1 && t.y < y2 && t.y + t.h > y1);
      const rects: [number, number, number, number][] = hit.length ? hit.map((t) => [t.x, t.y, t.w, t.h]) : [[x1, y1, x2 - x1, y2 - y1]];
      if (hit.length || (x2 - x1 > 0.01 && y2 - y1 > 0.005)) onAdd({ id: uuidv7(), kind: "highlight", page: index, rects, color });
      setDrag(null);
    }
    if (ink) {
      if (ink.length > 1) onAdd({ id: uuidv7(), kind: "ink", page: index, paths: [ink], color, width: 2 });
      setInk(null);
    }
  };

  const edits = new Map(marks.filter((m): m is Extract<Mark, { kind: "edit" }> => m.kind === "edit").map((m) => [`${m.x.toFixed(4)}:${m.y.toFixed(4)}`, m]));

  return (
    <div className="mx-auto mb-5 w-fit">
      <div className="mb-1 flex items-center justify-center gap-2 text-[11px] text-faint">
        Page {position + 1}
        {themed && pictures && (
          <span className="flex items-center gap-1.5 rounded-full bg-hover px-2 py-0.5 text-muted">
            <Icon name="image" size={12} />
            {PICTURE_NOTE[pictures]}
            {anyway ? "" : ", so it stays on paper"}
            <button onClick={() => setAnyway(!anyway)} className="ml-1 rounded-full px-1.5 text-accent hover:bg-hover">
              {anyway ? "Back to paper" : "Show on theme"}
            </button>
          </span>
        )}
      </div>
      <div
        ref={box}
        className={`relative overflow-hidden rounded-[4px] ${paint ? "bg-[color-mix(in_srgb,var(--surface)_28%,transparent)]" : "bg-white shadow-[0_20px_50px_-24px_var(--shadow),0_2px_8px_-2px_var(--shadow)]"}`}
        style={{ width: size?.w ?? 600, height: size?.h ?? 800, cursor: mode === "view" && tool !== "select" ? "crosshair" : undefined }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
      >
        <canvas ref={canvas} style={{ width: size?.w, height: size?.h }} className="block" />
        {showMarks && (
          <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1 1" preserveAspectRatio="none">
            {marks.map((m) =>
              m.kind === "highlight"
                ? m.rects.map(([x, y, w, h], i) => <rect key={m.id + i} x={x} y={y} width={w} height={h} fill={m.color} opacity={paint ? 0.3 : 0.38} style={{ mixBlendMode: paint ? "normal" : "multiply" }} />)
                : m.kind === "ink"
                  ? m.paths.map((p, i) => (
                      <polyline key={m.id + i} points={p.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke={m.color} strokeWidth={m.width / (size?.w ?? 600)} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" style={{ strokeWidth: m.width }} />
                    ))
                  : null,
            )}
            {drag && <rect x={Math.min(drag.x, drag.x2)} y={Math.min(drag.y, drag.y2)} width={Math.abs(drag.x2 - drag.x)} height={Math.abs(drag.y2 - drag.y)} fill={color} opacity={0.3} />}
            {ink && <polyline points={ink.map(([x, y]) => `${x},${y}`).join(" ")} fill="none" stroke={color} vectorEffect="non-scaling-stroke" style={{ strokeWidth: 2 }} strokeLinecap="round" />}
          </svg>
        )}
        {/* Highlights and drawings can be picked to remove. */}
        {showMarks && mode === "view" && tool === "select" &&
          marks
            .filter((m) => m.kind === "highlight" || m.kind === "ink")
            .map((m) => {
              const pts = m.kind === "highlight" ? m.rects.flatMap(([x, y, w, h]) => [[x, y], [x + w, y + h]]) : m.paths.flat();
              const xs = pts.map((p) => p[0]!);
              const ys = pts.map((p) => p[1]!);
              const [x, y, x2, y2] = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
              return (
                <button
                  key={m.id}
                  onPointerDown={(e) => (e.stopPropagation(), onSelect(m.id))}
                  className="absolute rounded-sm"
                  style={{ left: `${x * 100}%`, top: `${y * 100}%`, width: `${(x2 - x) * 100}%`, height: `${Math.max(0.01, y2 - y) * 100}%`, boxShadow: selected === m.id ? "0 0 0 2px var(--accent)" : undefined }}
                  aria-label="Select"
                >
                  {selected === m.id && !readOnly && (
                    <span onPointerDown={(e) => (e.stopPropagation(), onRemove(m.id))} className="absolute -top-7 right-0 grid h-6 w-6 place-items-center rounded-full bg-surface text-danger shadow">
                      <Icon name="trash" size={12} />
                    </span>
                  )}
                </button>
              );
            })}
        {/* Notes and text boxes. */}
        {showMarks &&
          marks.map((m) =>
            m.kind === "note" ? (
              <Sticky key={m.id} mark={m} open={selected === m.id} readOnly={readOnly} onOpen={() => onSelect(m.id)} onChange={(t) => onUpdate(m.id, { text: t })} onRemove={() => onRemove(m.id)} />
            ) : m.kind === "text" ? (
              <textarea
                key={m.id}
                autoFocus={selected === m.id && !m.text}
                readOnly={readOnly}
                value={m.text}
                onPointerDown={(e) => (e.stopPropagation(), onSelect(m.id))}
                onChange={(e) => onUpdate(m.id, { text: e.target.value })}
                onBlur={(e) => !e.target.value.trim() && onRemove(m.id)}
                placeholder="Type here"
                rows={Math.max(1, m.text.split("\n").length)}
                className="absolute resize-none bg-transparent p-0 leading-[1.2] placeholder:text-black/30"
                style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, color: m.color, fontFamily: "Helvetica, Arial, sans-serif", fontSize: (m.size * (size?.w ?? 600)) / 612, minWidth: 80, boxShadow: selected === m.id ? "0 0 0 1px var(--accent)" : undefined }}
              />
            ) : null,
          )}
        {/* Edit text: every run of words is editable where it sits. */}
        {mode === "edit" &&
          showMarks &&
          text.map((t, i) => {
            const key = `${t.x.toFixed(4)}:${t.y.toFixed(4)}`;
            const edit = edits.get(key);
            return (
              <EditableRun
                key={i}
                item={t}
                edit={edit}
                pageWidth={size?.w ?? 600}
                pageHeight={size?.h ?? 800}
                readOnly={readOnly}
                onChange={(value) => {
                  if (edit) value === t.text ? onRemove(edit.id) : onUpdate(edit.id, { text: value });
                  else if (value !== t.text) onAdd({ id: uuidv7(), kind: "edit", page: index, x: t.x, y: t.y, w: t.w, h: t.h, text: value, size: t.size, original: t.text, font: t.font });
                }}
              />
            );
          })}
        {/* Saved edits show in view mode too. */}
        {mode === "view" &&
          showMarks &&
          [...edits.values()].map((m) => (
            <span key={m.id} className={`pointer-events-none absolute whitespace-pre ${paint ? "text-fg" : "bg-white text-black"}`} style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%`, minWidth: `${m.w * 100}%`, height: `${m.h * 100}%`, fontSize: (m.size * (size?.h ?? 800)) / 792, lineHeight: 1.1, fontFamily: m.font === "serif" ? "Times New Roman, serif" : m.font === "mono" ? "Courier New, monospace" : "Helvetica, Arial, sans-serif" }}>
              {m.text}
            </span>
          ))}
        {rotation !== 0 && (
          <div className="absolute top-2 left-2 rounded-lg bg-black/60 px-2 py-1 text-[11px] text-white">Rotated · marks show again when it's upright</div>
        )}
      </div>
    </div>
  );
}

function EditableRun({ item, edit, pageWidth, pageHeight, readOnly, onChange }: { item: TextItem; edit: Mark | undefined; pageWidth: number; pageHeight: number; readOnly: boolean; onChange: (v: string) => void }) {
  const value = edit && edit.kind === "edit" ? edit.text : item.text;
  return (
    <span
      contentEditable={!readOnly}
      suppressContentEditableWarning
      onPointerDown={(e) => e.stopPropagation()}
      onBlur={(e) => onChange(e.currentTarget.textContent ?? "")}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      className={`absolute rounded-[2px] whitespace-pre outline-none transition-colors hover:bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] focus:bg-white focus:text-black focus:shadow-[0_0_0_1px_var(--accent)] ${edit ? "bg-white text-black" : "text-transparent"}`}
      style={{
        left: `${item.x * 100}%`,
        top: `${item.y * 100}%`,
        minWidth: `${item.w * 100}%`,
        height: `${item.h * 100}%`,
        fontSize: (item.size * pageHeight) / 792,
        lineHeight: 1.1,
        fontWeight: item.bold ? 700 : 400,
        fontFamily: item.font === "serif" ? "Times New Roman, serif" : item.font === "mono" ? "Courier New, monospace" : "Helvetica, Arial, sans-serif",
        caretColor: "black",
      }}
      data-width={pageWidth}
    >
      {value}
    </span>
  );
}

function Sticky({ mark, open, readOnly, onOpen, onChange, onRemove }: { mark: Extract<Mark, { kind: "note" }>; open: boolean; readOnly: boolean; onOpen: () => void; onChange: (t: string) => void; onRemove: () => void }) {
  return (
    <div className="absolute" style={{ left: `${mark.x * 100}%`, top: `${mark.y * 100}%` }} onPointerDown={(e) => (e.stopPropagation(), onOpen())}>
      <span className="grid h-7 w-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-lg bg-[#ffe680] text-[#5a4a00] shadow-[0_4px_10px_-4px_rgba(0,0,0,0.5)]">
        <Icon name="sticky-note" size={15} />
      </span>
      {open && (
        <div className="surface absolute top-4 left-0 z-10 w-60 rounded-xl p-2">
          <textarea
            autoFocus
            readOnly={readOnly}
            value={mark.text}
            onChange={(e) => onChange(e.target.value)}
            placeholder="Write a note"
            className="min-h-[80px] w-full resize-none rounded-lg bg-hover px-2.5 py-2 text-[13px] placeholder:text-faint focus:bg-active"
          />
          {!readOnly && (
            <button onClick={onRemove} className="mt-1 flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] text-danger hover:bg-hover">
              <Icon name="trash" size={12} /> Remove note
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Whether an element is near the screen (pages are drawn only when they'll be seen). */
function useVisible(ref: React.RefObject<HTMLElement | null>) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && setVisible(true), { rootMargin: "800px" });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return visible;
}

// ---- pages and forms --------------------------------------------------------------------------

function PagesPanel({ doc, pageId, ops, readOnly }: { doc: PDFDocumentProxy; pageId: string; ops: PageOps | undefined; readOnly: boolean }) {
  const order = ops?.order ?? Array.from({ length: doc.numPages }, (_, i) => i);
  const rotate = ops?.rotate ?? {};
  const save = (next: PageOps) => void write(pageId, ["properties", "pdf_pages"], next);
  const move = (i: number, d: number) => {
    const next = [...order];
    const [p] = next.splice(i, 1);
    next.splice(Math.max(0, Math.min(next.length, i + d)), 0, p!);
    save({ order: next, rotate });
  };
  return (
    <aside className="sticky top-28 mr-4 max-h-[calc(100vh-180px)] w-[240px] shrink-0 overflow-y-auto rounded-2xl p-3" style={{ background: "var(--hover)" }}>
      <div className="mb-2 text-[11.5px] font-medium tracking-[0.12em] text-faint uppercase">Pages · {order.length}</div>
      {order.map((p, i) => (
        <div key={`${p}-${i}`} className="group mb-1 flex items-center gap-2 rounded-xl px-2 py-1.5 hover:bg-hover">
          <span className="w-12 text-[12.5px]">Page {i + 1}</span>
          <span className="flex-1 text-[11px] text-faint">{p !== i ? `was ${p + 1}` : ""}{rotate[p] ? ` · ${rotate[p]}°` : ""}</span>
          {!readOnly && (
            <span className="flex gap-0.5 opacity-0 group-hover:opacity-100">
              <Mini icon="arrow-up" label="Move up" onClick={() => move(i, -1)} />
              <Mini icon="arrow-up" label="Move down" flip onClick={() => move(i, 1)} />
              <Mini icon="rotate-ccw" label="Rotate" onClick={() => save({ order, rotate: { ...rotate, [p]: ((rotate[p] ?? 0) + 90) % 360 } })} />
              <Mini icon="trash" label="Remove page" onClick={() => order.length > 1 && save({ order: order.filter((_, j) => j !== i), rotate })} />
            </span>
          )}
        </div>
      ))}
      {ops && !readOnly && (
        <button onClick={() => void write(pageId, ["properties", "pdf_pages"], null)} className="mt-2 rounded-lg px-2 py-1 text-[12px] text-muted hover:bg-hover hover:text-fg">
          Put pages back as they were
        </button>
      )}
      <p className="mt-2 text-[11.5px] leading-snug text-faint">Changes to pages are made when you save the PDF.</p>
    </aside>
  );
}

function Mini({ icon, label, onClick, flip }: { icon: IconName; label: string; onClick: () => void; flip?: boolean }) {
  return (
    <button title={label} aria-label={label} onClick={onClick} className="grid h-6 w-6 place-items-center rounded-md text-faint hover:bg-active hover:text-fg">
      <Icon name={icon} size={12} className={flip ? "rotate-180" : ""} />
    </button>
  );
}

function FormButton({ bytes, active, onClick }: { bytes: Uint8Array | undefined; active: boolean; onClick: () => void }) {
  const [count, setCount] = useState(0);
  useEffect(() => void (bytes && formFields(bytes).then((f) => setCount(f.length))), [bytes]);
  if (!count) return null;
  return (
    <button onClick={onClick} className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] ${active ? "bg-accent-soft text-accent" : "text-muted hover:bg-hover"}`}>
      <Icon name="list-checks" size={15} /> Form · {count}
    </button>
  );
}

function FormPanel({ bytes, pageId, values, readOnly }: { bytes: Uint8Array; pageId: string; values: Record<string, string | boolean>; readOnly: boolean }) {
  const [fields, setFields] = useState<FormField[]>([]);
  const [local, setLocal] = useState(values);
  const timer = useRef<number>(undefined);
  useEffect(() => void formFields(bytes).then(setFields), [bytes]);
  const set = (name: string, v: string | boolean) => {
    const next = { ...local, [name]: v };
    setLocal(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void write(pageId, ["properties", "pdf_fields"], next), 400);
  };
  return (
    <aside className="sticky top-28 mr-4 max-h-[calc(100vh-180px)] w-[280px] shrink-0 overflow-y-auto rounded-2xl p-3" style={{ background: "var(--hover)" }}>
      <div className="mb-2 text-[11.5px] font-medium tracking-[0.12em] text-faint uppercase">Form</div>
      {fields.map((f) => {
        const v = local[f.name] ?? f.value;
        return (
          <label key={f.name} className="mb-2.5 block">
            <span className="mb-1 block truncate text-[12px] text-muted">{f.name}</span>
            {f.kind === "check" ? (
              <input type="checkbox" disabled={readOnly} checked={!!v} onChange={(e) => set(f.name, e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
            ) : f.kind === "choice" && f.options.length ? (
              <Select value={String(v)} options={f.options.map((o) => ({ value: o, label: o }))} onChange={(o) => !readOnly && set(f.name, o)} />
            ) : (
              <input readOnly={readOnly} value={String(v)} onChange={(e) => set(f.name, e.target.value)} className="w-full rounded-lg bg-hover px-2.5 py-1.5 text-[13px] focus:bg-active" />
            )}
          </label>
        );
      })}
      <p className="mt-2 text-[11.5px] leading-snug text-faint">Your answers are filled in when you save the PDF.</p>
    </aside>
  );
}

// ---- convert ---------------------------------------------------------------------------------

function Convert({ doc, page, marks, onOpen }: { doc: PDFDocumentProxy; page: Block; marks: Mark[]; onOpen: (id: string) => void }) {
  const [md, setMd] = useState<string>();
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => void pdfToMarkdown(doc, marks).then(setMd), [doc, marks]);
  const title = page.properties.title?.map((t) => t.text).join("") || "Converted PDF";
  const preview = useMemo(() => (md ?? "").split("\n").slice(0, 400), [md]);

  /** A new editable page with the text, next to this one. */
  const makePage = async () => {
    const space = await getSpace();
    if (!space || !md) throw new Error("No workspace here.");
    const parent = page.parent_table === "block" ? page.parent_id : null;
    const id = await lumen.createPage(space, parent);
    await lumen.store.write([
      {
        table: "block",
        id,
        changes: [
          { path: ["properties"], value: { title: [{ text: `${title} (editable)` }] } },
          { path: ["format", "layout"], value: { ...DEFAULT_LAYOUT, showTitle: false } as never },
          { path: ["format", "icon"], value: { type: "icon", name: "file-text", color: "blue" } },
        ],
      },
    ]);
    await lumen.writeMarkdown(id, md, "replace");
    return id;
  };

  return (
    <div className="mx-auto max-w-[760px] px-8">
      <div className="mb-5 rounded-2xl p-5" style={{ background: "var(--hover)" }}>
        <div className="font-serif text-[20px] font-semibold">Turn this PDF into something you can edit</div>
        <p className="mt-1 text-[13.5px] text-muted">
          Lumen reads the text, headings and lists. Ordinary documents convert well; columns, tables drawn as pictures and scanned pages don't. Check the preview below. Switch back to Mark up or Edit text any time.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            disabled={!md || busy}
            onClick={async () => {
              setBusy(true);
              try {
                onOpen(await makePage());
              } catch (e) {
                toast(String(e instanceof Error ? e.message : e), { tone: "error" });
              } finally {
                setBusy(false);
              }
            }}
            className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-[13.5px] font-medium text-accent-fg hover:brightness-110 disabled:opacity-50"
          >
            <Icon name="file-plus" size={15} /> Make an editable page
          </button>
          <button
            disabled={!md || busy}
            onClick={async () => {
              setBusy(true);
              try {
                const id = await makePage();
                const path = await exportPage(id, "docx");
                if (path) toast("Saved as Word. The editable page is in your notes too.", { icon: "file-output" });
              } catch (e) {
                toast(String(e instanceof Error ? e.message : e), { tone: "error" });
              } finally {
                setBusy(false);
              }
            }}
            className="flex items-center gap-2 rounded-xl bg-hover px-4 py-2 text-[13.5px] hover:bg-active disabled:opacity-50"
          >
            <Icon name="file-down" size={15} /> Save as Word
          </button>
        </div>
      </div>
      <div className="rounded-[6px] bg-white px-12 py-10 font-serif text-[15px] leading-relaxed text-[#1d1d1f] shadow-[0_20px_50px_-24px_var(--shadow)]">
        {!md && <div className="text-center font-sans text-[13px] text-[#888]">Reading the text…</div>}
        {md && !md.trim() && <div className="text-center font-sans text-[13px] text-[#888]">No text found. This PDF may be scanned pictures of pages; those can be marked up but not converted.</div>}
        {preview.map((l, i) =>
          l.startsWith("# ") ? (
            <h1 key={i} className="mt-4 mb-2 text-[26px] font-semibold">{l.slice(2)}</h1>
          ) : l.startsWith("## ") ? (
            <h2 key={i} className="mt-4 mb-2 text-[21px] font-semibold">{l.slice(3)}</h2>
          ) : l.startsWith("### ") ? (
            <h3 key={i} className="mt-3 mb-1 text-[17px] font-semibold">{l.slice(4)}</h3>
          ) : l.startsWith("- ") ? (
            <div key={i} className="pl-5">• {l.slice(2)}</div>
          ) : l ? (
            <p key={i} className="mb-3">{l}</p>
          ) : null,
        )}
      </div>
    </div>
  );
}
