// The Documents ribbon, laid out like Word's and WPS's: tabs (File, Home, Insert, Layout,
// References, Review, View), each a row of labelled groups. Every command works on the open
// editor's selection, so buttons keep the caret where it was (mousedown never takes focus).

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import type { Block } from "@lumen/shared/schema/client";
import type { IconName } from "@lumen/shared/icons";
import { HIGHLIGHT, INK, PAGE_SIZES, type PageLayout } from "@lumen/shared/compile";
import { FONT_CHOICES, SIZE_CHOICES } from "@lumen/shared/editor/blocknote";
import { lumen } from "../../db/client";
import { useAmbient } from "../../ambient/AmbientProvider";
import type { LumenEditor } from "../../components/Editor";
import { Icon } from "../../components/Icon";
import { setLayout } from "../../components/PageSetup";
import { Popover } from "../../components/ui";
import { pickFile } from "../../lib/files";
import { readingOf, setReading } from "../../lib/reading";

export type RibbonTab = "file" | "home" | "insert" | "layout" | "references" | "review" | "view";

export interface DocView {
  zoom: number;
  ruler: boolean;
  /** The navigation pane (headings) on the left. */
  nav: boolean;
  /** Web layout: the text without pages. */
  web: boolean;
  collapsed: boolean;
}

export interface RibbonProps {
  editor: LumenEditor | undefined;
  page: Block;
  layout: PageLayout;
  view: DocView;
  setView: (patch: Partial<DocView>) => void;
  readOnly: boolean;
  onFind: (replace: boolean) => void;
  onSetup: () => void;
  onPrint: () => void;
  onExport: (format: "docx" | "pdf" | "md" | "html" | "txt") => void;
  onRead: () => void;
  onWordCount: () => void;
  onNew: () => void;
  onOpen: () => void;
  onClose: () => void;
}

const TABS: { id: RibbonTab; label: string }[] = [
  { id: "file", label: "File" },
  { id: "home", label: "Home" },
  { id: "insert", label: "Insert" },
  { id: "layout", label: "Layout" },
  { id: "references", label: "References" },
  { id: "review", label: "Review" },
  { id: "view", label: "View" },
];

type Styles = Record<string, unknown>;
type AnyBlock = LumenEditor["document"][number];

/** Re-renders the ribbon as the selection and the document change (so toggles show their state). */
function useEditorTick(editor: LumenEditor | undefined) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!editor) return;
    let frame = 0;
    const bump = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setTick((t) => t + 1));
    };
    const a = editor.onSelectionChange(bump);
    const b = editor.onChange(bump);
    return () => {
      cancelAnimationFrame(frame);
      a();
      b?.();
    };
  }, [editor]);
}

/** The blocks the selection covers, or the one with the caret. */
function selected(editor: LumenEditor): AnyBlock[] {
  return editor.getSelection()?.blocks ?? [editor.getTextCursorPosition().block];
}

// ---- small parts ----------------------------------------------------------------------------

const keep = (e: React.MouseEvent) => e.preventDefault();

function Btn({ icon, label, onClick, active, disabled, big, text, wide }: { icon: IconName; label: string; onClick: (el: HTMLElement) => void; active?: boolean; disabled?: boolean; big?: boolean; text?: string; wide?: boolean }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={keep}
      onClick={(e) => onClick(e.currentTarget)}
      className={`flex items-center justify-center rounded-lg transition-colors disabled:opacity-35 ${
        big ? "h-[58px] min-w-[54px] flex-col gap-1 px-2 text-[11.5px]" : `h-7 gap-1.5 text-[12.5px] ${text || wide ? "px-2" : "w-7"}`
      } ${active ? "bg-accent-soft text-accent" : "text-fg hover:bg-hover"}`}
    >
      <Icon name={icon} size={big ? 20 : 15} />
      {(big || text) && <span className="leading-tight whitespace-nowrap">{text ?? label}</span>}
    </button>
  );
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="ribbon-group flex shrink-0 flex-col items-stretch px-2">
      <div className="flex min-h-[58px] flex-1 items-center gap-1">{children}</div>
      <div className="mt-0.5 text-center text-[10.5px] tracking-wide text-faint">{label}</div>
    </div>
  );
}

function Stack({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-1">{children}</div>;
}
function Line({ children }: { children: ReactNode }) {
  return <div className="flex items-center gap-0.5">{children}</div>;
}

/** A drop-down list button (font, size, styles). */
function Drop({ label, title, width = 150, menuWidth = 200, children }: { label: ReactNode; title: string; width?: number; menuWidth?: number; children: (close: () => void) => ReactNode }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        type="button"
        title={title}
        onMouseDown={keep}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        className="flex h-7 items-center justify-between gap-1 rounded-lg bg-hover px-2 text-left text-[12.5px] hover:bg-active"
        style={{ width }}
      >
        <span className="truncate">{label}</span>
        <Icon name="chevron-down" size={12} className="shrink-0 text-faint" />
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={menuWidth}>
          <div className="max-h-80 overflow-y-auto" onMouseDown={keep}>
            {children(() => setAnchor(null))}
          </div>
        </Popover>
      )}
    </>
  );
}

function MenuRow({ label, onClick, current, style, hint }: { label: ReactNode; onClick: () => void; current?: boolean; style?: React.CSSProperties; hint?: string }) {
  return (
    <button type="button" onClick={onClick} style={style} className={`flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-1.5 text-left text-[13px] hover:bg-hover ${current ? "text-accent" : ""}`}>
      <span className="truncate">{label}</span>
      {hint ? <span className="text-[11px] text-faint">{hint}</span> : current ? <Icon name="check" size={13} /> : null}
    </button>
  );
}

/** A colour button with its swatch under the letter, and a palette beside it. */
function ColorBtn({ icon, label, colors, current, onPick, dark }: { icon: IconName; label: string; colors: Record<string, string>; current: string; onPick: (c: string) => void; dark: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [last, setLast] = useState(current !== "default" ? current : icon === "highlighter" ? "yellow" : "red");
  const swatch = (c: string) => (c === "default" ? "transparent" : (colors[c] ?? c));
  return (
    <div className="flex items-center">
      <button type="button" title={label} aria-label={label} onMouseDown={keep} onClick={() => onPick(last)} className="relative grid h-7 w-7 place-items-center rounded-l-lg hover:bg-hover">
        <Icon name={icon} size={15} />
        <span className="absolute bottom-1 left-1.5 h-[3px] w-4 rounded-full" style={{ background: swatch(last) }} />
      </button>
      <button type="button" title={`${label} colours`} onMouseDown={keep} onClick={(e) => setAnchor(anchor ? null : e.currentTarget)} className="grid h-7 w-4 place-items-center rounded-r-lg text-faint hover:bg-hover">
        <Icon name="chevron-down" size={11} />
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={212}>
          <div className="grid grid-cols-5 gap-1.5 p-1" onMouseDown={keep}>
            {Object.keys(colors).map((c) => (
              <button
                key={c}
                type="button"
                title={c}
                onClick={() => {
                  setLast(c);
                  onPick(c);
                  setAnchor(null);
                }}
                className="h-8 rounded-lg shadow-[0_2px_6px_-2px_var(--shadow)] transition-transform hover:scale-110"
                style={{ background: swatch(c), filter: dark ? "brightness(1.1)" : undefined }}
              />
            ))}
          </div>
          <button type="button" onMouseDown={keep} onClick={() => (onPick("default"), setAnchor(null))} className="mt-1 w-full rounded-xl px-2.5 py-1.5 text-left text-[13px] hover:bg-hover">
            {icon === "highlighter" ? "No highlight" : "Automatic"}
          </button>
        </Popover>
      )}
    </div>
  );
}

/** Rows × columns picked by hovering a grid, as in Word's Insert Table. */
function TablePicker({ onPick }: { onPick: (rows: number, cols: number) => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [hover, setHover] = useState<[number, number]>([0, 0]);
  return (
    <>
      <Btn big icon="table" label="Table" onClick={(el) => setAnchor(anchor ? null : el)} />
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={236}>
          <div className="p-1" onMouseDown={keep}>
            <div className="mb-2 text-[12.5px] text-muted">{hover[0] ? `${hover[1]} × ${hover[0]} table` : "Insert a table"}</div>
            <div className="grid grid-cols-8 gap-1">
              {Array.from({ length: 64 }, (_, i) => {
                const r = Math.floor(i / 8) + 1;
                const c = (i % 8) + 1;
                const on = r <= hover[0] && c <= hover[1];
                return (
                  <button
                    key={i}
                    type="button"
                    onMouseEnter={() => setHover([r, c])}
                    onClick={() => {
                      onPick(r, c);
                      setAnchor(null);
                    }}
                    className={`h-5 w-5 rounded-[4px] ${on ? "bg-accent" : "bg-hover"}`}
                    aria-label={`${c} by ${r}`}
                  />
                );
              })}
            </div>
          </div>
        </Popover>
      )}
    </>
  );
}

const SYMBOLS = ["©", "®", "™", "°", "±", "×", "÷", "≈", "≠", "≤", "≥", "∞", "√", "π", "Σ", "µ", "€", "£", "¥", "¢", "§", "¶", "†", "‡", "•", "…", "–", "—", "«", "»", "‘", "’", "“", "”", "←", "→", "↑", "↓", "½", "¼", "¾", "²", "³", "α", "β", "γ", "Δ", "λ", "Ω", "✓"];

// ---- the ribbon ------------------------------------------------------------------------------

export function Ribbon(props: RibbonProps) {
  const { editor, page, layout, view, setView, readOnly } = props;
  const [tab, setTab] = useState<RibbonTab>("home");
  const [painter, setPainter] = useState<Styles | null>(null);
  // Narrow windows fold the style gallery into a list, as Word does.
  const body = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setCompact(el.clientWidth < 1150));
    ro.observe(el);
    return () => ro.disconnect();
  }, [view.collapsed]);
  const { theme, settings } = useAmbient();
  useEditorTick(editor);

  // Format painter: the styles copied are laid on the next selection made.
  useEffect(() => {
    if (!editor || !painter) return;
    const off = editor.onSelectionChange(() => {
      if (!editor.getSelectedText()) return;
      editor.addStyles(painter as never);
      setPainter(null);
    });
    return () => off();
  }, [editor, painter]);

  const styles: Styles = editor ? (editor.getActiveStyles() as Styles) : {};
  const blocks = editor ? selected(editor) : [];
  const first = blocks[0];
  const can = !!editor && !readOnly;

  const run = (fn: (e: LumenEditor) => void) => {
    if (!editor || readOnly) return;
    fn(editor);
    editor.focus();
  };
  const toggle = (style: string) => run((e) => e.toggleStyles({ [style]: true } as never));
  const setStyle = (style: string, value: string | null) =>
    run((e) => {
      if (value === null || value === "default" || value === "") e.removeStyles({ [style]: (styles[style] as string) ?? "" } as never);
      else e.addStyles({ [style]: value } as never);
    });
  const setType = (type: string, extra: Record<string, unknown> = {}) =>
    run((e) => {
      for (const b of selected(e)) e.updateBlock(b, { type, props: extra } as never);
    });
  const toggleList = (type: string) =>
    run((e) => {
      const bs = selected(e);
      const all = bs.every((b) => b.type === type);
      for (const b of bs) e.updateBlock(b, { type: all ? "paragraph" : type } as never);
    });
  const align = (a: "left" | "center" | "right" | "justify") =>
    run((e) => {
      for (const b of selected(e)) if (b.props && "textAlignment" in b.props) e.updateBlock(b, { props: { textAlignment: a } } as never);
    });
  const insert = (blocks: unknown[]) =>
    run((e) => {
      const at = e.getTextCursorPosition().block;
      const empty = at.type === "paragraph" && Array.isArray(at.content) && at.content.length === 0;
      if (empty) e.replaceBlocks([at], blocks as never);
      else e.insertBlocks(blocks as never, at, "after");
    });
  const sizeNow = typeof styles.size === "string" && styles.size ? Number(styles.size) : layout.fontSize;
  const stepSize = (dir: 1 | -1) => {
    const list = SIZE_CHOICES as readonly number[];
    const next = dir > 0 ? list.find((s) => s > sizeNow) : [...list].reverse().find((s) => s < sizeNow);
    if (next) setStyle("size", String(next));
  };
  const clearFormatting = () =>
    run((e) => {
      const s = e.getActiveStyles() as Styles;
      if (Object.keys(s).length) e.removeStyles(s as never);
    });
  const lay = (patch: Partial<PageLayout>) => void setLayout(page.id, { ...layout, ...patch, margins: { ...layout.margins, ...patch.margins } });
  const press = (code: "KeyF" | "KeyM") => {
    editor?.focus();
    window.dispatchEvent(new KeyboardEvent("keydown", { code, key: code.slice(3).toLowerCase(), ctrlKey: true, altKey: true }));
  };
  const clip = (cmd: "cut" | "copy") => {
    editor?.focus();
    document.execCommand(cmd);
  };
  const paste = async (plain = false) => {
    if (!editor) return;
    try {
      if (!plain && navigator.clipboard.read) {
        const items = await navigator.clipboard.read();
        const html = items.find((i) => i.types.includes("text/html"));
        if (html) return editor.pasteHTML(await (await html.getType("text/html")).text());
      }
      editor.pasteText(await navigator.clipboard.readText());
    } catch {
      document.execCommand("paste");
    }
    editor.focus();
  };
  const font = typeof styles.font === "string" && styles.font ? styles.font : layout.font === "Default" ? "Default" : layout.font;
  const heading = first?.type === "heading" ? Number((first.props as { level?: number }).level ?? 1) : 0;
  const styleName = heading ? `Heading ${heading}` : first?.type === "quote" ? "Quote" : first?.type === "codeBlock" ? "Code" : "Normal";
  const alignment = (first?.props as { textAlignment?: string } | undefined)?.textAlignment ?? "left";
  const paper = readingOf(page.format as Record<string, unknown>) === "paper";
  const [speaking, setSpeaking] = useState(false);
  const readAloud = () => {
    if (speaking) {
      speechSynthesis.cancel();
      setSpeaking(false);
      return;
    }
    const text = editor?.getSelectedText() || (editor ? editor.document.map((b) => (Array.isArray(b.content) ? b.content.map((c) => ("text" in c ? c.text : "")).join("") : "")).join("\n") : "");
    if (!text.trim()) return;
    const u = new SpeechSynthesisUtterance(text);
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    speechSynthesis.speak(u);
    setSpeaking(true);
  };
  useEffect(() => () => speechSynthesis.cancel(), []);

  const insertPicture = async () => {
    const file = await pickFile("image/*");
    if (!file) return;
    const type = /\.png$/i.test(file.name) ? "image/png" : /\.gif$/i.test(file.name) ? "image/gif" : /\.webp$/i.test(file.name) ? "image/webp" : "image/jpeg";
    const url = (await editor?.uploadFile?.(new File([file.bytes as BlobPart], file.name, { type }))) as string | undefined;
    if (url) insert([{ type: "image", props: { url, name: file.name } }]);
  };
  const insertLink = (url: string, text: string) => run((e) => e.createLink(/^[a-z]+:/i.test(url) ? url : `https://${url}`, text || e.getSelectedText() || undefined));

  return (
    <div className="ribbon select-none">
      <div className="flex items-center gap-0.5 px-3">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onMouseDown={keep}
            onClick={() => {
              setTab(t.id);
              if (view.collapsed) setView({ collapsed: false });
            }}
            className={`relative rounded-t-lg px-3 py-1.5 text-[13px] transition-colors ${t.id === tab && !view.collapsed ? "font-medium text-accent" : "text-muted hover:text-fg"} ${t.id === "file" ? "text-accent" : ""}`}
          >
            {t.label}
            {t.id === tab && !view.collapsed && <span className="absolute inset-x-3 -bottom-px h-[2px] rounded-full bg-accent" />}
          </button>
        ))}
        <span className="flex-1" />
        <Btn icon="undo-2" label="Undo (Ctrl Z)" disabled={!can} onClick={() => run((e) => e.undo())} />
        <Btn icon="redo-2" label="Redo (Ctrl Y)" disabled={!can} onClick={() => run((e) => e.redo())} />
        <Btn icon={view.collapsed ? "chevron-down" : "chevron-up"} label={view.collapsed ? "Show the ribbon" : "Hide the ribbon"} onClick={() => setView({ collapsed: !view.collapsed })} />
      </div>

      {!view.collapsed && (
        <div ref={body} className="ribbon-body flex items-stretch gap-1 overflow-x-auto px-1.5 py-1.5">
          {tab === "file" && (
            <>
              <Group label="Document">
                <Btn big icon="file-plus" label="New" onClick={props.onNew} />
                <Btn big icon="folder-open" label="Open" onClick={props.onOpen} />
                <Btn big icon="book-open" label="Read" onClick={props.onRead} />
              </Group>
              <Group label="Save a copy as">
                <Btn big icon="file-output" label="Word" onClick={() => props.onExport("docx")} />
                <Btn big icon="file-text" label="PDF" onClick={() => props.onExport("pdf")} />
                <Stack>
                  <Btn icon="file-down" label="Markdown" text="Markdown" onClick={() => props.onExport("md")} />
                  <Btn icon="code-xml" label="Web page" text="Web page" onClick={() => props.onExport("html")} />
                </Stack>
                <Btn icon="type" label="Plain text" text="Text" onClick={() => props.onExport("txt")} />
              </Group>
              <Group label="Print">
                <Btn big icon="printer" label="Print" onClick={props.onPrint} />
                <Btn big icon="panel-top" label="Page setup" onClick={props.onSetup} />
              </Group>
              <Group label="Info">
                <Btn big icon="letters" label="Word count" onClick={props.onWordCount} />
                <Btn big icon="x" label="Close" onClick={props.onClose} />
              </Group>
            </>
          )}

          {tab === "home" && (
            <>
              <Group label="Clipboard">
                <Btn big icon="clipboard-paste" label="Paste" disabled={!can} onClick={() => void paste()} />
                <Stack>
                  <Line>
                    <Btn icon="scissors" label="Cut (Ctrl X)" disabled={!can} onClick={() => clip("cut")} />
                    <Btn icon="copy" label="Copy (Ctrl C)" onClick={() => clip("copy")} />
                  </Line>
                  <Line>
                    <Btn icon="paintbrush" label="Format painter: copy this formatting, then select text to lay it on" active={!!painter} disabled={!can} onClick={() => setPainter(painter ? null : { ...(editor?.getActiveStyles() as Styles) })} />
                    <Btn icon="type" label="Paste as plain text" disabled={!can} onClick={() => void paste(true)} />
                  </Line>
                </Stack>
              </Group>
              <Group label="Font">
                <Stack>
                  <Line>
                    <Drop label={<span style={font === "Default" ? undefined : { fontFamily: `"${font}"` }}>{font}</span>} title="Font" width={130}>
                      {(close) =>
                        FONT_CHOICES.map((f) => (
                          <MenuRow key={f} label={f} current={f === font} style={f === "Default" ? undefined : { fontFamily: `"${f}"` }} onClick={() => (setStyle("font", f === "Default" ? null : f), close())} />
                        ))
                      }
                    </Drop>
                    <Drop label={String(sizeNow)} title="Font size (pt)" width={58} menuWidth={90}>
                      {(close) => SIZE_CHOICES.map((sz) => <MenuRow key={sz} label={String(sz)} current={sz === sizeNow} onClick={() => (setStyle("size", sz === layout.fontSize ? null : String(sz)), close())} />)}
                    </Drop>
                    <Btn icon="a-arrow-up" label="Grow font" disabled={!can} onClick={() => stepSize(1)} />
                    <Btn icon="a-arrow-down" label="Shrink font" disabled={!can} onClick={() => stepSize(-1)} />
                    <Btn icon="remove-formatting" label="Clear formatting" disabled={!can} onClick={clearFormatting} />
                  </Line>
                  <Line>
                    <Btn icon="bold" label="Bold (Ctrl B)" active={!!styles.bold} disabled={!can} onClick={() => toggle("bold")} />
                    <Btn icon="italic" label="Italic (Ctrl I)" active={!!styles.italic} disabled={!can} onClick={() => toggle("italic")} />
                    <Btn icon="underline" label="Underline (Ctrl U)" active={!!styles.underline} disabled={!can} onClick={() => toggle("underline")} />
                    <Btn icon="strikethrough" label="Strikethrough" active={!!styles.strike} disabled={!can} onClick={() => toggle("strike")} />
                    <Btn icon="subscript" label="Subscript" active={!!styles.subscript} disabled={!can} onClick={() => (styles.superscript && setStyle("superscript", null), toggle("subscript"))} />
                    <Btn icon="superscript" label="Superscript" active={!!styles.superscript} disabled={!can} onClick={() => (styles.subscript && setStyle("subscript", null), toggle("superscript"))} />
                    <ColorBtn icon="baseline" label="Font colour" colors={INK} current={(styles.textColor as string) ?? "default"} dark={theme.dark} onPick={(c) => setStyle("textColor", c)} />
                    <ColorBtn icon="highlighter" label="Highlight" colors={HIGHLIGHT} current={(styles.backgroundColor as string) ?? "default"} dark={theme.dark} onPick={(c) => setStyle("backgroundColor", c)} />
                  </Line>
                </Stack>
              </Group>
              <Group label="Paragraph">
                <Stack>
                  <Line>
                    <Btn icon="list" label="Bullets" active={first?.type === "bulletListItem"} disabled={!can} onClick={() => toggleList("bulletListItem")} />
                    <Btn icon="list-ordered" label="Numbering" active={first?.type === "numberedListItem"} disabled={!can} onClick={() => toggleList("numberedListItem")} />
                    <Btn icon="list-checks" label="Checklist" active={first?.type === "checkListItem"} disabled={!can} onClick={() => toggleList("checkListItem")} />
                    <Btn icon="list-indent-decrease" label="Decrease indent (Shift Tab)" disabled={!can || !editor?.canUnnestBlock()} onClick={() => run((e) => e.unnestBlock())} />
                    <Btn icon="list-indent-increase" label="Increase indent (Tab)" disabled={!can || !editor?.canNestBlock()} onClick={() => run((e) => e.nestBlock())} />
                  </Line>
                  <Line>
                    <Btn icon="text-align-start" label="Align left" active={alignment === "left"} disabled={!can} onClick={() => align("left")} />
                    <Btn icon="text-align-center" label="Centre" active={alignment === "center"} disabled={!can} onClick={() => align("center")} />
                    <Btn icon="text-align-end" label="Align right" active={alignment === "right"} disabled={!can} onClick={() => align("right")} />
                    <Btn icon="text-align-justify" label="Justify" active={alignment === "justify"} disabled={!can} onClick={() => align("justify")} />
                    <Drop label={<span className="flex items-center gap-1"><Icon name="arrow-up-down" size={13} />{layout.lineHeight}</span>} title="Line spacing" width={76} menuWidth={120}>
                      {(close) => [1, 1.15, 1.5, 2, 2.5, 3].map((v) => <MenuRow key={v} label={String(v)} current={v === layout.lineHeight} onClick={() => (lay({ lineHeight: v }), close())} />)}
                    </Drop>
                  </Line>
                </Stack>
              </Group>
              <Group label="Styles">
                {compact ? (
                  <Drop label={styleName} title="Styles" width={112} menuWidth={180}>
                    {(close) =>
                      [
                        { name: "Normal", run: () => setType("paragraph") },
                        { name: "Title", run: () => setType("heading", { level: 1 }) },
                        { name: "Heading 1", run: () => setType("heading", { level: 2 }) },
                        { name: "Heading 2", run: () => setType("heading", { level: 3 }) },
                        { name: "Quote", run: () => setType("quote") },
                        { name: "Code", run: () => setType("codeBlock") },
                        { name: "Callout", run: () => setType("callout") },
                        { name: "Checklist", run: () => setType("checkListItem") },
                      ].map((o) => <MenuRow key={o.name} label={o.name} current={o.name === (heading === 1 ? "Title" : heading === 2 ? "Heading 1" : heading === 3 ? "Heading 2" : styleName)} onClick={() => (o.run(), close())} />)
                    }
                  </Drop>
                ) : (
                <div className="flex items-center gap-1">
                  {[
                    { name: "Normal", run: () => setType("paragraph"), css: "text-[13px]" },
                    { name: "Title", run: () => setType("heading", { level: 1 }), css: "font-serif text-[17px] font-semibold" },
                    { name: "Heading 1", run: () => setType("heading", { level: 2 }), css: "font-serif text-[14.5px] font-semibold text-accent" },
                    { name: "Heading 2", run: () => setType("heading", { level: 3 }), css: "font-serif text-[13.5px] font-semibold" },
                  ].map((s) => {
                    const current = (s.name === "Title" && heading === 1) || (s.name === "Heading 1" && heading === 2) || (s.name === "Heading 2" && heading === 3) || s.name === styleName;
                    return (
                      <button
                        key={s.name}
                        type="button"
                        disabled={!can}
                        onMouseDown={keep}
                        onClick={s.run}
                        className={`flex h-[52px] w-[64px] flex-col items-start justify-between rounded-lg px-2 py-1.5 text-left transition-colors disabled:opacity-40 ${current ? "bg-accent-soft" : "bg-hover hover:bg-active"}`}
                      >
                        <span className={`${s.css} leading-none`}>Aa</span>
                        <span className="text-[10.5px] text-muted">{s.name}</span>
                      </button>
                    );
                  })}
                  <Drop label="More" title="More styles" width={58} menuWidth={170}>
                    {(close) =>
                      [
                        { name: "Quote", run: () => setType("quote") },
                        { name: "Code", run: () => setType("codeBlock") },
                        { name: "Callout", run: () => setType("callout") },
                        { name: "Checklist", run: () => setType("checkListItem") },
                      ].map((o) => <MenuRow key={o.name} label={o.name} current={o.name === styleName} onClick={() => (o.run(), close())} />)
                    }
                  </Drop>
                </div>
                )}
              </Group>
              <Group label="Editing">
                <Stack>
                  <Line>
                    <Btn icon="search" label="Find (Ctrl F)" text="Find" onClick={() => props.onFind(false)} />
                    <Btn
                      icon="text-cursor"
                      label="Select all (Ctrl A)"
                      onClick={() => {
                        editor?.focus();
                        document.execCommand("selectAll");
                      }}
                    />
                  </Line>
                  <Btn icon="replace" label="Replace (Ctrl H)" text="Replace" disabled={readOnly} onClick={() => props.onFind(true)} />
                </Stack>
              </Group>
            </>
          )}

          {tab === "insert" && (
            <>
              <Group label="Pages">
                <Btn big icon="square-dashed-bottom" label="Page break" disabled={!can} onClick={() => insert([{ type: "pageBreak" }, { type: "paragraph" }])} />
                <Btn big icon="list-tree" label="Contents" disabled={!can} onClick={() => insert([{ type: "toc" }])} />
              </Group>
              <Group label="Tables">
                <TablePicker
                  onPick={(rows, cols) =>
                    insert([{ type: "table", content: { type: "tableContent", rows: Array.from({ length: rows }, () => ({ cells: Array.from({ length: cols }, () => "") })) } }, { type: "paragraph" }])
                  }
                />
              </Group>
              <Group label="Illustrations">
                <Btn big icon="image" label="Picture" disabled={!can} onClick={() => void insertPicture()} />
              </Group>
              <Group label="Links">
                <LinkPicker disabled={!can} selection={editor?.getSelectedText() ?? ""} onPick={insertLink} />
                <Btn big icon="quote" label="Footnote" disabled={!can} onClick={() => press("KeyF")} />
                <Btn big icon="message-square" label="Comment" disabled={!can} onClick={() => press("KeyM")} />
              </Group>
              <Group label="Text">
                <Stack>
                  <Btn icon="separator-horizontal" label="Horizontal line" text="Line" disabled={!can} onClick={() => insert([{ type: "divider" }, { type: "paragraph" }])} />
                  <Btn icon="text-quote" label="Quote" text="Quote" disabled={!can} onClick={() => insert([{ type: "quote" }])} />
                </Stack>
                <Stack>
                  <Btn icon="code" label="Code" text="Code" disabled={!can} onClick={() => insert([{ type: "codeBlock" }])} />
                  <Btn icon="lightbulb" label="Callout box" text="Callout" disabled={!can} onClick={() => insert([{ type: "callout" }])} />
                </Stack>
                <Stack>
                  <Btn icon="calendar-clock" label="Date" text="Date" disabled={!can} onClick={() => run((e) => e.insertInlineContent(new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })))} />
                  <Btn icon="clock" label="Time" text="Time" disabled={!can} onClick={() => run((e) => e.insertInlineContent(new Date().toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })))} />
                </Stack>
              </Group>
              <Group label="Symbols">
                <SymbolPicker disabled={!can} onPick={(s) => run((e) => e.insertInlineContent(s))} />
              </Group>
            </>
          )}

          {tab === "layout" && (
            <>
              <Group label="Page setup">
                <Stack>
                  <Drop label={<span className="flex items-center gap-1.5"><Icon name="panel-top" size={13} />Margins</span>} title="Margins" width={110} menuWidth={220}>
                    {(close) =>
                      [
                        { name: "Normal", hint: "1 in", m: { top: 1, right: 1, bottom: 1, left: 1 } },
                        { name: "Narrow", hint: "0.5 in", m: { top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 } },
                        { name: "Moderate", hint: "1 × 0.75 in", m: { top: 1, right: 0.75, bottom: 1, left: 0.75 } },
                        { name: "Wide", hint: "1 × 2 in", m: { top: 1, right: 2, bottom: 1, left: 2 } },
                      ].map((o) => <MenuRow key={o.name} label={o.name} hint={o.hint} current={JSON.stringify(o.m) === JSON.stringify(layout.margins)} onClick={() => (lay({ margins: o.m }), close())} />)
                    }
                  </Drop>
                  <Drop label={PAGE_SIZES[layout.size].name} title="Paper size" width={110} menuWidth={180}>
                    {(close) => Object.entries(PAGE_SIZES).map(([k, s]) => <MenuRow key={k} label={s.name} hint={`${s.w} × ${s.h} in`} current={k === layout.size} onClick={() => (lay({ size: k as PageLayout["size"] }), close())} />)}
                  </Drop>
                </Stack>
                <Stack>
                  <Btn icon="rectangle-vertical" label="Portrait" text="Portrait" active={!layout.landscape} onClick={() => lay({ landscape: false })} />
                  <Btn icon="rectangle-horizontal" label="Landscape" text="Landscape" active={!!layout.landscape} onClick={() => lay({ landscape: true })} />
                </Stack>
                <Btn big icon="sliders-horizontal" label="More…" onClick={props.onSetup} />
              </Group>
              <Group label="Header & footer">
                <Stack>
                  <HeadFoot label="Header" value={layout.header} onChange={(v) => lay({ header: v })} />
                  <HeadFoot label="Footer" value={layout.footer} onChange={(v) => lay({ footer: v })} />
                </Stack>
                <Btn big icon="hash" label="Page numbers" active={layout.pageNumbers} onClick={() => lay({ pageNumbers: !layout.pageNumbers })} />
              </Group>
              <Group label="Text">
                <Stack>
                  <Drop label={layout.font} title="The document's font" width={112}>
                    {(close) => FONT_CHOICES.map((f) => <MenuRow key={f} label={f} current={f === layout.font} style={f === "Default" ? undefined : { fontFamily: `"${f}"` }} onClick={() => (lay({ font: f }), close())} />)}
                  </Drop>
                  <Drop label={`${layout.fontSize} pt`} title="The document's text size" width={112} menuWidth={100}>
                    {(close) => [10, 11, 12, 13, 14, 16].map((s) => <MenuRow key={s} label={`${s} pt`} current={s === layout.fontSize} onClick={() => (lay({ fontSize: s }), close())} />)}
                  </Drop>
                </Stack>
              </Group>
              <Group label="Page colour">
                <PageColor paper={paper} onPick={(p) => void setReading(page.id, p ? "paper" : "theme")} />
              </Group>
            </>
          )}

          {tab === "references" && (
            <>
              <Group label="Table of contents">
                <Btn big icon="list-tree" label="Contents" disabled={!can} onClick={() => insert([{ type: "toc" }])} />
              </Group>
              <Group label="Footnotes">
                <Btn big icon="quote" label="Footnote" disabled={!can} onClick={() => press("KeyF")} />
              </Group>
              <Group label="Citations">
                <Btn
                  big
                  icon="book-open-text"
                  label="Cite"
                  disabled={!can}
                  onClick={() => {
                    editor?.focus();
                    window.dispatchEvent(new Event("lumen:cite"));
                  }}
                />
              </Group>
              <Group label="Title">
                <Btn big icon="heading-1" label={layout.showTitle ? "Title shown" : "Title hidden"} active={layout.showTitle} onClick={() => lay({ showTitle: !layout.showTitle })} />
              </Group>
            </>
          )}

          {tab === "review" && (
            <>
              <Group label="Proofing">
                <Btn big icon="spell-check" label="Spelling" active={settings.spellcheck} onClick={() => void lumen.updateSettings({ spellcheck: !settings.spellcheck })} />
                <Btn big icon="letters" label="Word count" onClick={props.onWordCount} />
              </Group>
              <Group label="Speech">
                <Btn big icon={speaking ? "circle-stop" : "volume-2"} label={speaking ? "Stop" : "Read aloud"} active={speaking} onClick={readAloud} />
              </Group>
              <Group label="Comments">
                <Btn big icon="message-square" label="New comment" disabled={!can} onClick={() => press("KeyM")} />
              </Group>
            </>
          )}

          {tab === "view" && (
            <>
              <Group label="Views">
                <Btn big icon="book-open" label="Read mode" onClick={props.onRead} />
                <Btn big icon="file-text" label="Print layout" active={!view.web} onClick={() => setView({ web: false })} />
                <Btn big icon="text-wrap" label="Web layout" active={view.web} onClick={() => setView({ web: true })} />
              </Group>
              <Group label="Show">
                <Stack>
                  <Btn icon="ruler" label="Ruler" text="Ruler" active={view.ruler} onClick={() => setView({ ruler: !view.ruler })} />
                  <Btn icon="list-tree" label="Navigation pane" text="Navigation" active={view.nav} onClick={() => setView({ nav: !view.nav })} />
                </Stack>
              </Group>
              <Group label="Zoom">
                <Btn icon="zoom-out" label="Zoom out" onClick={() => setView({ zoom: Math.max(50, view.zoom - 10) })} />
                <Btn big icon="search" label={`${view.zoom}%`} text="100%" onClick={() => setView({ zoom: 100 })} />
                <Btn icon="zoom-in" label="Zoom in" onClick={() => setView({ zoom: Math.min(200, view.zoom + 10) })} />
              </Group>
              <Group label="Page colour">
                <PageColor paper={paper} onPick={(p) => void setReading(page.id, p ? "paper" : "theme")} />
              </Group>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function HeadFoot({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className="flex items-center gap-1.5 text-[12px] text-muted">
      <span className="w-12">{label}</span>
      <input
        value={text}
        placeholder="{page} = number"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => text !== value && onChange(text)}
        onKeyDown={(e) => e.key === "Enter" && (e.currentTarget as HTMLInputElement).blur()}
        className="h-7 w-36 rounded-lg bg-hover px-2 text-[12.5px] text-fg outline-none placeholder:text-faint focus:bg-active"
      />
    </label>
  );
}

/** White paper, or the page on Lumen's own background (the theme). */
function PageColor({ paper, onPick }: { paper: boolean; onPick: (paper: boolean) => void }) {
  return (
    <div className="flex gap-1.5">
      {[
        { on: true, label: "White", swatch: "#ffffff" },
        { on: false, label: "Lumen", swatch: "linear-gradient(135deg, var(--accent), color-mix(in srgb, var(--solid) 60%, transparent))" },
      ].map((o) => (
        <button
          key={o.label}
          type="button"
          onMouseDown={keep}
          onClick={() => onPick(o.on)}
          className={`flex h-[58px] w-[58px] flex-col items-center justify-center gap-1 rounded-lg text-[11.5px] ${paper === o.on ? "bg-accent-soft text-accent" : "hover:bg-hover"}`}
        >
          <span className="h-6 w-6 rounded-md shadow-[0_2px_8px_-2px_var(--shadow)]" style={{ background: o.swatch }} />
          {o.label}
        </button>
      ))}
    </div>
  );
}

function SymbolPicker({ onPick, disabled }: { onPick: (s: string) => void; disabled: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <Btn big icon="omega" label="Symbol" disabled={disabled} onClick={(el) => setAnchor(anchor ? null : el)} />
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={292}>
          <div className="grid grid-cols-10 gap-0.5" onMouseDown={keep}>
            {SYMBOLS.map((s) => (
              <button key={s} type="button" onClick={() => onPick(s)} className="grid h-7 place-items-center rounded-md font-serif text-[15px] hover:bg-hover">
                {s}
              </button>
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}

function LinkPicker({ onPick, disabled, selection }: { onPick: (url: string, text: string) => void; disabled: boolean; selection: string }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [url, setUrl] = useState("");
  const [text, setText] = useState("");
  const done = () => {
    if (url.trim()) onPick(url.trim(), selection ? "" : text.trim());
    setAnchor(null);
    setUrl("");
    setText("");
  };
  const field = "h-8 w-full rounded-lg bg-hover px-2.5 text-[13px] outline-none placeholder:text-faint focus:bg-active";
  return (
    <>
      <Btn big icon="link" label="Link" disabled={disabled} onClick={(el) => setAnchor(anchor ? null : el)} />
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={280}>
          <form
            className="flex flex-col gap-2 p-1"
            onSubmit={(e) => {
              e.preventDefault();
              done();
            }}
          >
            <input autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Address, like lumen.niftystudio.co" className={field} />
            {!selection && <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Text to show (optional)" className={field} />}
            <button type="submit" className="h-8 rounded-lg bg-accent text-[13px] font-medium text-accent-fg">
              Add link
            </button>
          </form>
        </Popover>
      )}
    </>
  );
}
