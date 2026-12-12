// What was read lately, newest first (kept on this device by `lumen.reading`): each one opens
// again in reading mode where it was left, and can be taken off the list (the document stays).

import { useEffect, useState } from "react";
import type { ReadingSpot } from "@lumen/shared/client";
import type { IconName } from "@lumen/shared/icons";
import { lumen } from "../../db/client";
import { openReader } from "../../lib/reader";
import { Icon } from "../Icon";

/** The recent list, live; documents since deleted or trashed are left out. */
export function useReadingList(): ReadingSpot[] | undefined {
  const [list, setList] = useState<ReadingSpot[]>();
  useEffect(() => {
    let live = true;
    const load = async (spots: ReadingSpot[]) => {
      const alive = await Promise.all(spots.map(async (s) => (await lumen.getBlock(s.pageId))?.alive === true));
      if (live) setList(spots.filter((_, i) => alive[i]));
    };
    void lumen.reading.list().then(load);
    const offList = lumen.reading.onChange((l) => void load(l));
    // A document trashed or restored somewhere else.
    const offData = lumen.onChange(() => void lumen.reading.list().then(load));
    return () => {
      live = false;
      offList();
      offData();
    };
  }, []);
  return list;
}

const ICONS: Record<ReadingSpot["kind"], IconName> = { pdf: "file-text", docx: "file-text", epub: "book-open", page: "notebook-pen" };
const KINDS: Record<ReadingSpot["kind"], string> = { pdf: "PDF", docx: "Word", epub: "Book", page: "Page" };

function when(at: number) {
  const mins = Math.round((Date.now() - at) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return days === 1 ? "Yesterday" : `${days} days ago`;
  return new Date(at).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** The list itself. A click reads the document in the Reading section; `compact` is the side panel's. */
export function ReadingList({ limit, empty, compact, current }: { limit?: number; empty?: string; compact?: boolean; current?: string | undefined }) {
  const list = useReadingList();
  if (!list) return null;
  if (!list.length) return empty ? <div className={compact ? "px-2 py-1 text-[12.5px] leading-relaxed text-faint" : "py-2 text-[13px] text-muted"}>{empty}</div> : null;
  return (
    <div className={`flex flex-col ${compact ? "gap-0.5" : "gap-1"}`}>
      {list.slice(0, limit).map((s) => {
        const pct = Math.round(s.progress * 100);
        const done = s.pages > 1 && s.progress >= 0.999;
        return (
          <div key={s.pageId} className={`group relative flex items-center rounded-2xl transition-colors hover:bg-active ${compact ? "gap-2.5 px-2 py-1.5" : "gap-3 px-3 py-2.5"} ${s.pageId === current ? "bg-active" : ""}`}>
            <button
              className="absolute inset-0 rounded-2xl"
              aria-label={`Continue reading ${s.title}`}
              onClick={() => openReader(s.pageId)}
            />
            <span className={`pointer-events-none grid shrink-0 place-items-center rounded-xl bg-accent-soft text-accent ${compact ? "h-7 w-7" : "h-9 w-9"}`}>
              <Icon name={ICONS[s.kind]} size={compact ? 15 : 17} />
            </span>
            <span className="pointer-events-none min-w-0 flex-1">
              <span className={`block truncate font-medium ${compact ? "text-[13px]" : "text-[13.5px]"}`}>{s.title || "Untitled"}</span>
              <span className="mt-1 flex items-center gap-2">
                <span className="h-1 flex-1 overflow-hidden rounded-full bg-hover">
                  <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(3, pct)}%` }} />
                </span>
                <span className="shrink-0 text-[11.5px] text-muted tabular-nums">{done ? "Finished" : s.pages > 1 ? `Page ${s.page + 1} of ${s.pages}` : `${pct}%`}</span>
              </span>
              {!compact && (
                <span className="mt-0.5 block text-[11.5px] text-faint">
                  {KINDS[s.kind]} · {s.look === "lumen" ? "In Lumen" : "Original"} · {when(s.at)}
                </span>
              )}
            </span>
            <button
              className="relative grid h-7 w-7 shrink-0 place-items-center rounded-lg text-faint opacity-0 transition-opacity group-hover:opacity-100 hover:bg-hover hover:text-fg focus-visible:opacity-100"
              title="Remove from recent reading (the document stays)"
              aria-label={`Remove ${s.title} from recent reading`}
              onClick={() => void lumen.reading.forget(s.pageId)}
            >
              <Icon name="x" size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
