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

/** The list itself. `onOpen` opens the page underneath, so Back from reading lands on it. */
export function ReadingList({ limit, onOpen, empty }: { limit?: number; onOpen: (pageId: string) => void; empty?: string }) {
  const list = useReadingList();
  if (!list) return null;
  if (!list.length) return empty ? <div className="py-2 text-[13px] text-muted">{empty}</div> : null;
  return (
    <div className="flex flex-col gap-1">
      {list.slice(0, limit).map((s) => {
        const pct = Math.round(s.progress * 100);
        const done = s.pages > 1 && s.progress >= 0.999;
        return (
          <div key={s.pageId} className="group relative flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-active">
            <button
              className="absolute inset-0 rounded-2xl"
              aria-label={`Continue reading ${s.title}`}
              onClick={() => {
                onOpen(s.pageId);
                openReader(s.pageId);
              }}
            />
            <span className="pointer-events-none grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent-soft text-accent">
              <Icon name={ICONS[s.kind]} size={17} />
            </span>
            <span className="pointer-events-none min-w-0 flex-1">
              <span className="block truncate text-[13.5px] font-medium">{s.title || "Untitled"}</span>
              <span className="mt-1 flex items-center gap-2">
                <span className="h-1 flex-1 overflow-hidden rounded-full bg-hover">
                  <span className="block h-full rounded-full bg-accent" style={{ width: `${Math.max(3, pct)}%` }} />
                </span>
                <span className="shrink-0 text-[11.5px] text-muted tabular-nums">{done ? "Finished" : s.pages > 1 ? `Page ${s.page + 1} of ${s.pages}` : `${pct}%`}</span>
              </span>
              <span className="mt-0.5 block text-[11.5px] text-faint">
                {KINDS[s.kind]} · {s.look === "lumen" ? "In Lumen" : "Original"} · {when(s.at)}
              </span>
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
