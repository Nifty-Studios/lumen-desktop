// Find & replace in the open page (Ctrl+F, Ctrl+H). Matches are drawn with the CSS Custom
// Highlight API, like spellcheck squiggles, so the document itself is never touched until a
// replace. Replacing goes through TipTap so it's one undoable edit that saves like typing.

import { useEffect, useRef, useState } from "react";
import type { LumenEditor } from "./Editor";
import { Icon } from "./Icon";

interface Match {
  range: Range;
  node: Text;
  start: number;
  end: number;
}

type Tiptap = { commands: { setTextSelection(r: { from: number; to: number }): void }; chain(): { focus(): { insertContentAt(r: { from: number; to: number }, text: string): { run(): void } } } };
const tiptap = (e: LumenEditor) => (e as unknown as { _tiptapEditor: Tiptap })._tiptapEditor;

const highlights = () => (typeof CSS !== "undefined" ? CSS.highlights : undefined);

function findAll(root: HTMLElement, query: string, caseSensitive: boolean): Match[] {
  if (!query) return [];
  const out: Match[] = [];
  const q = caseSensitive ? query : query.toLowerCase();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    const text = caseSensitive ? n.data : n.data.toLowerCase();
    for (let i = text.indexOf(q); i >= 0; i = text.indexOf(q, i + q.length)) {
      const range = document.createRange();
      range.setStart(n, i);
      range.setEnd(n, i + q.length);
      out.push({ range, node: n, start: i, end: i + q.length });
    }
  }
  return out;
}

export function FindReplace({ editor, replace: startReplace, editable, onClose }: { editor: LumenEditor; replace: boolean; editable: boolean; onClose: () => void }) {
  const [query, setQuery] = useState(() => window.getSelection()?.toString().slice(0, 100) ?? "");
  const [replacement, setReplacement] = useState("");
  const [showReplace, setShowReplace] = useState(startReplace && editable);
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [matches, setMatches] = useState<Match[]>([]);
  const [current, setCurrent] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => setShowReplace((v) => v || (startReplace && editable)), [startReplace, editable]);
  useEffect(() => input.current?.select(), []);

  // Search again as the query or the document changes.
  useEffect(() => {
    const run = () => {
      const root = editor.domElement;
      const found = root ? findAll(root, query, caseSensitive) : [];
      setMatches(found);
      setCurrent((c) => Math.min(c, Math.max(0, found.length - 1)));
    };
    run();
    const off = editor.onChange(run);
    return () => off?.();
  }, [editor, query, caseSensitive]);

  // Draw them.
  useEffect(() => {
    const h = highlights();
    if (!h) return;
    h.set("lumen-find", new Highlight(...matches.map((m) => m.range)));
    const cur = matches[current];
    if (cur) h.set("lumen-find-current", new Highlight(cur.range));
    else h.delete("lumen-find-current");
    cur?.range.startContainer.parentElement?.scrollIntoView({ block: "center", behavior: "smooth" });
    return () => {
      h.delete("lumen-find");
      h.delete("lumen-find-current");
    };
  }, [matches, current]);

  const go = (step: number) => matches.length && setCurrent((c) => (c + step + matches.length) % matches.length);
  const pos = (m: Match) => {
    const view = editor.prosemirrorView!;
    const from = view.posAtDOM(m.node, m.start);
    return { from, to: from + (m.end - m.start) };
  };
  const replaceOne = () => {
    const m = matches[current];
    if (!m) return;
    tiptap(editor).chain().focus().insertContentAt(pos(m), replacement).run();
  };
  const replaceAll = () => {
    // From the end, so earlier positions stay right.
    for (const m of [...matches].reverse()) tiptap(editor).chain().focus().insertContentAt(pos(m), replacement).run();
  };

  return (
    <div className="surface animate-pop fixed top-16 right-8 z-40 w-[360px] rounded-2xl p-2.5" onKeyDown={(e) => e.key === "Escape" && onClose()}>
      <div className="flex items-center gap-1.5">
        {editable && (
          <button onClick={() => setShowReplace((v) => !v)} className="grid h-8 w-6 place-items-center rounded-lg text-faint hover:bg-hover" aria-label="Show replace">
            <Icon name="chevron-right" size={14} style={{ transform: showReplace ? "rotate(90deg)" : undefined, transition: "transform 150ms" }} />
          </button>
        )}
        <input
          ref={input}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && go(e.shiftKey ? -1 : 1)}
          placeholder="Find"
          className="min-w-0 flex-1 rounded-xl bg-hover px-3 py-1.5 text-[13.5px] placeholder:text-faint focus:bg-active"
        />
        <span className="w-14 text-center text-[12px] text-faint tabular-nums">{query ? `${matches.length ? current + 1 : 0}/${matches.length}` : ""}</span>
        <button onClick={() => setCaseSensitive((v) => !v)} title="Match case" className={`grid h-8 w-8 place-items-center rounded-lg text-[12px] font-semibold ${caseSensitive ? "bg-accent-soft text-accent" : "text-faint hover:bg-hover"}`}>
          Aa
        </button>
        <button onClick={() => go(-1)} className="grid h-8 w-7 place-items-center rounded-lg text-muted hover:bg-hover" aria-label="Previous">
          <Icon name="arrow-up" size={14} />
        </button>
        <button onClick={() => go(1)} className="grid h-8 w-7 place-items-center rounded-lg text-muted hover:bg-hover" aria-label="Next">
          <Icon name="arrow-up" size={14} className="rotate-180" />
        </button>
        <button onClick={onClose} className="grid h-8 w-7 place-items-center rounded-lg text-muted hover:bg-hover" aria-label="Close">
          <Icon name="x" size={14} />
        </button>
      </div>
      {showReplace && (
        <div className="mt-1.5 flex items-center gap-1.5 pl-[30px]">
          <input
            value={replacement}
            onChange={(e) => setReplacement(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && replaceOne()}
            placeholder="Replace with"
            className="min-w-0 flex-1 rounded-xl bg-hover px-3 py-1.5 text-[13.5px] placeholder:text-faint focus:bg-active"
          />
          <button disabled={!matches.length} onClick={replaceOne} className="rounded-lg px-2 py-1.5 text-[12.5px] text-fg hover:bg-hover disabled:opacity-40">
            Replace
          </button>
          <button disabled={!matches.length} onClick={replaceAll} className="rounded-lg px-2 py-1.5 text-[12.5px] text-fg hover:bg-hover disabled:opacity-40">
            All
          </button>
        </div>
      )}
    </div>
  );
}
