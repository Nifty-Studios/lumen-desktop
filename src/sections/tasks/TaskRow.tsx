// One task in a list: a round tick, the title, and its day, time, repeat, tags and steps.

import { useState } from "react";
import { PRIORITIES, dueLabel, type Task } from "@lumen/shared/tasks";
import { iconColor } from "@lumen/shared/icons";
import { today as todayYmd } from "@lumen/shared/calendar";
import { lumen } from "../../db/client";
import { useAmbient } from "../../ambient/AmbientProvider";
import { Icon } from "../../components/Icon";
import { tickSound } from "../../lib/tick";
import { DropMarker, useDragRow, type DropWhere } from "../../shell/dnd";

export function formatTime(hm: string) {
  const [h, m] = hm.split(":").map(Number);
  const d = new Date();
  d.setHours(h ?? 0, m ?? 0, 0, 0);
  return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** The round tick. Ticking plays a little settle animation before the row moves away. */
export function Tick({ task, onToggled, toggle }: { task: Pick<Task, "id" | "done" | "priority" | "editable">; onToggled?: () => void; toggle?: () => Promise<unknown> }) {
  const run = toggle ?? (() => lumen.tasks.toggleTask(task.id));
  const { theme } = useAmbient();
  const [popping, setPopping] = useState(false);
  const color = PRIORITIES[task.priority]?.color;
  const ring = color ? iconColor(color, theme.dark) : "var(--faint)";
  const on = task.done || popping;
  return (
    <button
      disabled={task.editable === false}
      onClick={(e) => {
        e.stopPropagation();
        if (!task.done) {
          setPopping(true);
          tickSound();
          window.setTimeout(() => {
            void run().finally(() => setPopping(false));
            onToggled?.();
          }, 260);
        } else void run();
      }}
      aria-label={task.done ? "Mark as not done" : "Mark as done"}
      className="group/tick relative grid h-[22px] w-[22px] flex-none place-items-center rounded-full transition-transform active:scale-90"
      style={{ boxShadow: on ? undefined : `inset 0 0 0 1.6px ${ring}`, background: on ? "var(--accent)" : color ? `color-mix(in srgb, ${ring} 10%, transparent)` : undefined }}
    >
      <Icon
        name="check"
        size={13}
        strokeWidth={3}
        className={`transition-all duration-200 ${on ? "scale-100 text-accent-fg opacity-100" : "scale-75 text-faint opacity-0 group-hover/tick:opacity-60"}`}
      />
    </button>
  );
}

interface RowProps {
  task: Task;
  selected: boolean;
  onSelect: () => void;
  /** Steps count (done/total), shown as a chip. */
  steps?: { done: number; total: number } | undefined;
  listName?: string | undefined;
  showDue?: boolean;
  depth?: number;
  onDrop?: ((dragId: string, where: DropWhere) => void) | undefined;
}

export function TaskRow({ task, selected, onSelect, steps, listName, showDue = true, depth = 0, onDrop }: RowProps) {
  const today = todayYmd();
  const overdue = !task.done && !!task.due && task.due < today;
  const { props, over } = useDragRow({ id: task.id, kind: "task", nest: true, draggable: task.editable !== false && !!onDrop, onDrop: (d, w) => onDrop?.(d, w) });
  return (
    <div
      {...props}
      onClick={onSelect}
      className={`group relative flex min-h-[44px] cursor-default items-start gap-3 rounded-2xl px-3 py-2.5 transition-colors ${selected ? "bg-active" : "hover:bg-hover"}`}
      style={{ marginLeft: depth * 30 }}
    >
      <DropMarker where={over} />
      <span className="relative pt-[1px]">
        <Tick task={task} />
      </span>
      <div className="relative min-w-0 flex-1">
        <div className={`text-[14.5px] leading-snug transition-colors ${task.done ? "text-faint line-through decoration-faint/60" : ""}`}>{task.title || <span className="text-faint">Untitled task</span>}</div>
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-muted empty:hidden">
          {showDue && task.due && (
            <span className={`flex items-center gap-1 ${overdue ? "text-danger" : ""}`}>
              <Icon name="calendar" size={12} />
              {dueLabel(task.due, today)}
              {task.time && ` · ${formatTime(task.time)}`}
            </span>
          )}
          {!showDue && task.time && (
            <span className="flex items-center gap-1">
              <Icon name="clock" size={12} />
              {formatTime(task.time)}
            </span>
          )}
          {task.repeat !== "none" && (
            <span className="flex items-center gap-1" title="Repeats">
              <Icon name="repeat" size={12} />
              {{ daily: "Daily", weekly: "Weekly", monthly: "Monthly", yearly: "Yearly" }[task.repeat]}
            </span>
          )}
          {task.reminders.length > 0 && <Icon name="bell" size={12} />}
          {steps && steps.total > 0 && (
            <span className="flex items-center gap-1">
              <Icon name="list-checks" size={12} />
              {steps.done}/{steps.total}
            </span>
          )}
          {task.notes && <Icon name="sticky-note" size={12} />}
          {listName && (
            <span className="flex items-center gap-1">
              <Icon name="list" size={12} />
              {listName}
            </span>
          )}
          {task.tags.map((t) => (
            <span key={t} className="text-accent">
              #{t}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
