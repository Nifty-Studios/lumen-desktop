// Drag to reorder and nest, for the page tree, the binder, task lists and the corkboard.
// Native HTML5 drag events (WebView2 handles them well); one thing is dragged at a time, so
// the dragged id lives in a module variable. Drop markers are soft accent fills, never lines.

import { useState, type DragEvent, type HTMLAttributes } from "react";

export type DropWhere = "before" | "after" | "inside";

let dragging: { id: string; kind: string } | null = null;

/** What's being dragged right now (for rows that only accept some kinds). */
export const currentDrag = () => dragging;

interface Options {
  id: string;
  /** Only drops of the same kind are taken (e.g. "page", "task", "binder"). */
  kind: string;
  /** Can things go inside this row? */
  nest?: boolean;
  /** Can it be dragged at all? */
  draggable?: boolean;
  /** Layout direction: rows ("y") or cards in a grid ("x"). */
  axis?: "x" | "y";
  /** Refuse a drop (e.g. onto its own child). */
  accept?: (dragId: string, where: DropWhere) => boolean;
  onDrop: (dragId: string, where: DropWhere) => void;
}

/** Props to spread on a row, and where a drop would land (for the marker). */
export function useDragRow({ id, kind, nest = false, draggable = true, axis = "y", accept, onDrop }: Options) {
  const [over, setOver] = useState<DropWhere | null>(null);
  const whereAt = (e: DragEvent<HTMLElement>): DropWhere => {
    const r = e.currentTarget.getBoundingClientRect();
    const f = axis === "y" ? (e.clientY - r.top) / r.height : (e.clientX - r.left) / r.width;
    if (!nest) return f < 0.5 ? "before" : "after";
    return f < 0.28 ? "before" : f > 0.72 ? "after" : "inside";
  };
  const ok = (where: DropWhere) => !!dragging && dragging.kind === kind && dragging.id !== id && (!accept || accept(dragging.id, where));
  const props: HTMLAttributes<HTMLElement> & { draggable?: boolean } = {
    draggable,
    onDragStart: (e) => {
      if (!draggable) return;
      e.stopPropagation();
      dragging = { id, kind };
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", id);
    },
    onDragEnd: () => {
      dragging = null;
      setOver(null);
    },
    onDragOver: (e) => {
      const where = whereAt(e);
      if (!ok(where)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
      if (where !== over) setOver(where);
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null);
    },
    onDrop: (e) => {
      const where = whereAt(e);
      setOver(null);
      if (!ok(where)) return;
      e.preventDefault();
      e.stopPropagation();
      const d = dragging!.id;
      dragging = null;
      onDrop(d, where);
    },
  };
  return { props, over };
}

/** The marker for a row: a soft bar above or below, or a fill when dropping inside. */
export function DropMarker({ where, axis = "y", indent = 0 }: { where: DropWhere | null; axis?: "x" | "y"; indent?: number }) {
  if (!where) return null;
  if (where === "inside") return <span className="pointer-events-none absolute inset-0 rounded-xl bg-accent-soft" />;
  if (axis === "x")
    return (
      <span
        className="pointer-events-none absolute top-1 bottom-1 w-[3px] rounded-full bg-accent shadow-[0_0_10px_var(--accent)]"
        style={where === "before" ? { left: -6 } : { right: -6 }}
      />
    );
  return (
    <span
      className="pointer-events-none absolute right-1 h-[3px] rounded-full bg-accent shadow-[0_0_10px_var(--accent)]"
      style={{ left: indent + 4, ...(where === "before" ? { top: -2 } : { bottom: -2 }) }}
    />
  );
}

/** A drop before/after a sibling, as the move functions take it. */
export const dropAt = (targetId: string, where: "before" | "after") => (where === "before" ? { before: targetId } : { after: targetId });
