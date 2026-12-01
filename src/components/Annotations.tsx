// Footnotes and comments in the editor: Ctrl+Alt+F puts a footnote on the selected words,
// Ctrl+Alt+M a comment. Clicking marked words opens the note to edit or remove it.

import { useEffect, useRef, useState } from "react";
import type { LumenEditor } from "./Editor";
import { Icon } from "./Icon";

type Kind = "footnote" | "comment";

interface Open {
  kind: Kind;
  note: string;
  /** Where the words are in the document. */
  from: number;
  to: number;
  /** Where to show the card (viewport). */
  x: number;
  y: number;
  fresh: boolean;
}

const TITLE: Record<Kind, string> = { footnote: "Footnote", comment: "Comment" };

/** Selects a range in the editor (through TipTap, which BlockNote is built on). */
function select(editor: LumenEditor, from: number, to: number) {
  (editor as unknown as { _tiptapEditor: { commands: { setTextSelection(r: { from: number; to: number }): void } } })._tiptapEditor.commands.setTextSelection({ from, to });
}

export function useAnnotations(editor: LumenEditor, editable: boolean) {
  const [open, setOpen] = useState<Open>();

  // Shortcuts on a selection.
  useEffect(() => {
    if (!editable) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey && e.altKey) || !editor.domElement?.contains(document.activeElement)) return;
      const kind: Kind | undefined = e.code === "KeyF" ? "footnote" : e.code === "KeyM" ? "comment" : undefined;
      if (!kind) return;
      e.preventDefault();
      const view = editor.prosemirrorView;
      if (!view) return;
      const { from, to, empty } = view.state.selection;
      if (empty) return;
      const end = view.coordsAtPos(to);
      setOpen({ kind, note: "", from, to, x: end.left, y: end.bottom + 8, fresh: true });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editor, editable]);

  // Clicking marked words.
  const onClick = (e: React.MouseEvent) => {
    const el = (e.target as HTMLElement).closest<HTMLElement>(".lumen-footnote, .lumen-comment");
    const view = editor.prosemirrorView;
    if (!el || !view) return;
    const from = view.posAtDOM(el, 0);
    const to = from + (el.textContent?.length ?? 0);
    const r = el.getBoundingClientRect();
    setOpen({ kind: el.classList.contains("lumen-footnote") ? "footnote" : "comment", note: el.dataset.note ?? "", from, to, x: r.left, y: r.bottom + 8, fresh: false });
  };

  const save = (o: Open, note: string) => {
    select(editor, o.from, o.to);
    if (note.trim()) editor.addStyles({ [o.kind]: note.trim() } as never);
    else editor.removeStyles({ [o.kind]: o.note } as never);
    setOpen(undefined);
    editor.focus();
  };
  const remove = (o: Open) => {
    select(editor, o.from, o.to);
    editor.removeStyles({ [o.kind]: o.note } as never);
    setOpen(undefined);
    editor.focus();
  };

  const card = open ? <NoteCard key={`${open.from}-${open.kind}`} open={open} editable={editable} onSave={(n) => save(open, n)} onRemove={() => remove(open)} onClose={() => setOpen(undefined)} /> : null;
  return { onClick, card };
}

function NoteCard({ open, editable, onSave, onRemove, onClose }: { open: Open; editable: boolean; onSave: (note: string) => void; onRemove: () => void; onClose: () => void }) {
  const [note, setNote] = useState(open.note);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && onClose();
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [onClose]);
  const left = Math.min(open.x, window.innerWidth - 340);
  return (
    <div ref={ref} className="surface animate-pop fixed z-50 w-[320px] rounded-2xl p-3" style={{ left, top: Math.min(open.y, window.innerHeight - 200) }}>
      <div className="mb-2 flex items-center gap-1.5 text-[11.5px] font-medium tracking-[0.1em] text-faint uppercase">
        <Icon name={open.kind === "footnote" ? "quote" : "message-square"} size={12} />
        {TITLE[open.kind]}
        {open.kind === "comment" && <span className="tracking-normal normal-case">· not in the manuscript</span>}
      </div>
      <textarea
        autoFocus
        value={note}
        readOnly={!editable}
        onChange={(e) => setNote(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            onSave(note);
          }
          if (e.key === "Escape") onClose();
        }}
        placeholder={open.kind === "footnote" ? "The note, e.g. a source" : "A note to yourself"}
        className="min-h-[70px] w-full resize-none rounded-xl bg-hover px-3 py-2 text-[13.5px] leading-relaxed placeholder:text-faint focus:bg-active"
      />
      {editable && (
        <div className="mt-2 flex items-center gap-1.5">
          {!open.fresh && (
            <button onClick={onRemove} className="rounded-lg px-2 py-1 text-[12.5px] text-danger hover:bg-hover">
              Remove
            </button>
          )}
          <span className="flex-1 text-[11.5px] text-faint">Enter to save</span>
          <button onClick={() => onSave(note)} className="rounded-lg bg-accent px-3 py-1 text-[12.5px] font-medium text-accent-fg hover:brightness-110">
            Save
          </button>
        </div>
      )}
    </div>
  );
}
