// The Tasks section: smart lists (Today, Upcoming, Inbox, From your notes, Completed), the
// person's own lists, a quick-add bar that reads dates as you type, and the task inspector.

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { addDays, parseYmd, today as todayYmd } from "@lumen/shared/calendar";
import { bucketOf, compareTasks, inboxId, parseQuickAdd, BUCKET_LABEL, PRIORITIES, dueLabel, type Bucket, type Task, type TaskList } from "@lumen/shared/tasks";
import type { NoteTodo } from "@lumen/shared/client";
import type { IconName } from "@lumen/shared/icons";
import { lumen } from "../../db/client";
import { useLive } from "../../data/hooks";
import { Icon } from "../../components/Icon";
import { PanelHeading, Row, SmallButton, SpaceSwitcher } from "../../components/Panels";
import { MenuItem, Popover, Select, TextInput, useToast } from "../../components/ui";
import type { DropWhere } from "../../shell/dnd";
import type { TaskFilter, View } from "../../shell/nav";
import { useNav } from "../../shell/nav";
import type { ShellCtx } from "../../shell/Shell";
import { formatTime, Tick, TaskRow } from "./TaskRow";

type TasksViewState = Extract<View, { section: "tasks" }>;

const SMART: { id: TaskFilter; label: string; icon: IconName }[] = [
  { id: "today", label: "Today", icon: "sun-medium" },
  { id: "upcoming", label: "Upcoming", icon: "calendar-range" },
  { id: "inbox", label: "Inbox", icon: "inbox" },
  { id: "notes", label: "From your notes", icon: "notebook-pen" },
  { id: "done", label: "Completed", icon: "circle-check-big" },
];

export function useTasks() {
  return useLive(() => lumen.tasks.load(), []) ?? { lists: [] as TaskList[], tasks: [] as Task[] };
}

const isSmart = (id: string): id is TaskFilter => SMART.some((s) => s.id === id) || id === "all";

// ---- panel ---------------------------------------------------------------------------------

export function TasksPanel({ view, ctx }: { view: TasksViewState; ctx: ShellCtx }) {
  const nav = useNav();
  const { lists, tasks } = useTasks();
  const today = todayYmd();
  const counts = useMemo(() => {
    const undone = tasks.filter((t) => !t.done && !t.parentId);
    return {
      today: undone.filter((t) => t.due && t.due <= today).length,
      upcoming: undone.filter((t) => t.due && t.due > today).length,
      inbox: undone.filter((t) => t.listId === inboxId(ctx.space.id)).length,
      byList: new Map(lists.map((l) => [l.id, undone.filter((t) => t.listId === l.id).length])),
    };
  }, [tasks, lists, today, ctx.space.id]);
  const tags = useMemo(() => [...new Set(tasks.filter((t) => !t.done).flatMap((t) => t.tags))].sort(), [tasks]);
  const [naming, setNaming] = useState(false);
  const go = (list: string, tag?: string) => nav.go({ section: "tasks", list, tag });
  const own = lists.filter((l) => !l.inbox && l.spaceId === ctx.space.id);
  const elsewhere = lists.filter((l) => l.spaceId !== ctx.space.id);

  return (
    <>
      <div className="px-2.5 pb-1">
        <SpaceSwitcher space={ctx.space} role={ctx.role} onSwitch={ctx.switchSpace} />
      </div>
      <nav className="flex-1 overflow-y-auto px-2.5 pb-3">
        {SMART.map((s) => (
          <CountRow
            key={s.id}
            icon={s.icon}
            label={s.label}
            active={view.list === s.id && !view.tag}
            count={s.id === "today" ? counts.today : s.id === "upcoming" ? counts.upcoming : s.id === "inbox" ? counts.inbox : undefined}
            onClick={() => go(s.id)}
          />
        ))}
        <PanelHeading actions={ctx.role !== "viewer" && <SmallButton label="New list" icon="plus" onClick={() => setNaming(true)} />}>Lists</PanelHeading>
        {own.map((l) => (
          <CountRow key={l.id} icon={(l.icon as IconName) || "list-checks"} label={l.name} active={view.list === l.id} count={counts.byList.get(l.id)} onClick={() => go(l.id)} />
        ))}
        {naming && (
          <input
            autoFocus
            placeholder="List name"
            className="mt-1 w-full rounded-xl bg-hover px-3 py-1.5 text-[13.5px] placeholder:text-faint focus:bg-active"
            onBlur={async (e) => {
              const name = e.target.value.trim();
              setNaming(false);
              if (name) go(await lumen.tasks.createList(ctx.space.id, name));
            }}
            onKeyDown={(e) => (e.key === "Enter" ? e.currentTarget.blur() : e.key === "Escape" && ((e.currentTarget.value = ""), e.currentTarget.blur()))}
          />
        )}
        {!own.length && !naming && <div className="px-2 py-1 text-[12.5px] text-faint">Groceries, work, a trip…</div>}
        {elsewhere.length > 0 && (
          <>
            <PanelHeading>Other workspaces</PanelHeading>
            {elsewhere.map((l) => (
              <CountRow key={l.id} icon={(l.icon as IconName) || "list-checks"} label={l.name} active={view.list === l.id} count={counts.byList.get(l.id)} onClick={() => go(l.id)} />
            ))}
          </>
        )}
        {tags.length > 0 && (
          <>
            <PanelHeading>Tags</PanelHeading>
            <div className="flex flex-wrap gap-1 px-1.5">
              {tags.map((t) => (
                <button
                  key={t}
                  onClick={() => go("all", t)}
                  className={`rounded-lg px-2 py-0.5 text-[12.5px] transition-colors ${view.tag === t ? "bg-accent-soft text-accent" : "bg-hover text-muted hover:text-fg"}`}
                >
                  #{t}
                </button>
              ))}
            </div>
          </>
        )}
      </nav>
    </>
  );
}

function CountRow({ icon, label, active, count, onClick }: { icon: IconName; label: string; active: boolean; count?: number | undefined; onClick: () => void }) {
  return (
    <Row
      icon={icon}
      label={label}
      active={active}
      onClick={onClick}
      hint={count ? <span className="min-w-5 rounded-full px-1.5 text-center text-[11.5px] text-faint">{count}</span> : undefined}
    />
  );
}

// ---- view ----------------------------------------------------------------------------------

interface Group {
  key: string;
  label: string;
  tone?: "danger" | undefined;
  tasks: Task[];
  /** Where a quick-added task in this group goes. */
  due?: string | null | undefined;
}

export function TasksView({ view, ctx, go }: { view: TasksViewState; ctx: ShellCtx; go: (v: View) => void }) {
  const { lists, tasks } = useTasks();
  const notes = useLive(() => (view.list === "notes" ? lumen.tasks.fromNotes() : Promise.resolve([] as NoteTodo[])), [view.list]) ?? [];
  const [selected, setSelected] = useState<string | null>(null);
  const [showDone, setShowDone] = useState(false);
  const today = todayYmd();
  const list = lists.find((l) => l.id === view.list);
  const listName = new Map(lists.map((l) => [l.id, l.name]));
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const stepsOf = (t: Task) => {
    const s = t.steps.map((id) => byId.get(id)).filter((x): x is Task => !!x);
    return { done: s.filter((x) => x.done).length, total: s.length };
  };
  const top = tasks.filter((t) => !t.parentId);
  const tagged = (ts: Task[]) => (view.tag ? ts.filter((t) => t.tags.includes(view.tag!)) : ts);

  // Groups for the view.
  const groups: Group[] = useMemo(() => {
    const sort = (ts: Task[]) => [...ts].sort((a, b) => compareTasks(a, b));
    if (view.list === "today") {
      const overdue = sort(top.filter((t) => bucketOf(t, today) === "overdue"));
      const due = sort(top.filter((t) => bucketOf(t, today) === "today"));
      const doneToday = top.filter((t) => t.done && t.doneAt && todayYmd(t.doneAt) === today);
      return [
        ...(overdue.length ? [{ key: "overdue", label: "Overdue", tone: "danger" as const, tasks: overdue }] : []),
        { key: "today", label: "Today", tasks: due, due: today },
        ...(doneToday.length ? [{ key: "done", label: "Done today", tasks: doneToday }] : []),
      ];
    }
    if (view.list === "upcoming") {
      const out: Group[] = [];
      const undone = top.filter((t) => !t.done);
      for (let i = 0; i < 14; i++) {
        const d = addDays(today, i);
        const ts = sort(undone.filter((t) => t.due === d));
        if (ts.length || i < 7)
          out.push({
            key: d,
            label: i === 0 ? "Today" : i === 1 ? "Tomorrow" : parseYmd(d).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }),
            tasks: ts,
            due: d,
          });
      }
      const later = sort(undone.filter((t) => t.due && t.due > addDays(today, 13)));
      if (later.length) out.push({ key: "later", label: "Later", tasks: later });
      const overdue = sort(undone.filter((t) => t.due && t.due < today));
      if (overdue.length) out.unshift({ key: "overdue", label: "Overdue", tone: "danger", tasks: overdue });
      return out;
    }
    if (view.list === "done") {
      const done = top.filter((t) => t.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0));
      const byDay = new Map<string, Task[]>();
      for (const t of done) {
        const d = t.doneAt ? todayYmd(t.doneAt) : "earlier";
        byDay.set(d, [...(byDay.get(d) ?? []), t]);
      }
      return [...byDay].map(([d, ts]) => ({ key: d, label: d === "earlier" ? "Earlier" : dueLabel(d, today), tasks: ts }));
    }
    if (view.list === "all") {
      const undone = tagged(top.filter((t) => !t.done));
      const order: Bucket[] = ["overdue", "today", "tomorrow", "week", "later", "someday"];
      return order.map((b) => ({ key: b, label: BUCKET_LABEL[b], tone: b === "overdue" ? ("danger" as const) : undefined, tasks: undone.filter((t) => bucketOf(t, today) === b).sort((a, c) => compareTasks(a, c)) })).filter((g) => g.tasks.length);
    }
    // A list (or the Inbox): the list's own order.
    const id = view.list === "inbox" ? inboxId(ctx.space.id) : view.list;
    const own = top.filter((t) => t.listId === id);
    const l = lists.find((x) => x.id === id);
    const order = new Map((l?.taskIds ?? []).map((x, i) => [x, i]));
    const byOrder = (a: Task, b: Task) => (order.get(a.id) ?? 1e9) - (order.get(b.id) ?? 1e9);
    return [
      { key: "open", label: "", tasks: own.filter((t) => !t.done).sort(byOrder) },
      { key: "done", label: "Completed", tasks: own.filter((t) => t.done).sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0)) },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, lists, view.list, view.tag, today, ctx.space.id]);

  const inList = !isSmart(view.list) || view.list === "inbox";
  const targetList = inList ? (view.list === "inbox" ? undefined : view.list) : undefined;
  const title = view.tag ? `#${view.tag}` : (SMART.find((s) => s.id === view.list)?.label ?? list?.name ?? "Tasks");
  const icon: IconName = view.tag ? "hash" : (SMART.find((s) => s.id === view.list)?.icon ?? ((list?.icon as IconName) || "list-checks"));
  const selectedTask = selected ? byId.get(selected) : undefined;
  const editable = list ? list.editable !== false : ctx.role !== "viewer";
  const openCount = groups.filter((g) => g.key !== "done").reduce((n, g) => n + g.tasks.length, 0);

  // Steps follow their task, indented.
  const withSteps = (ts: Task[]) => ts.flatMap((t) => [{ t, depth: 0 }, ...t.steps.map((id) => byId.get(id)).filter((s): s is Task => !!s).map((s) => ({ t: s, depth: 1 }))]);

  const onDrop = (target: Task) => (dragId: string, where: DropWhere) => {
    if (where === "inside") return void lumen.tasks.moveTask(dragId, target.id).catch(() => {});
    const parent = target.parentId ?? target.listId;
    const siblings = target.parentId ? (byId.get(target.parentId)?.steps ?? []) : (lists.find((l) => l.id === target.listId)?.taskIds ?? []);
    const rest = siblings.filter((s) => s !== dragId);
    const at = rest.indexOf(target.id);
    const i = at < 0 ? -1 : where === "before" ? at : at + 1;
    void lumen.tasks.moveTask(dragId, parent, i < 0 ? undefined : i).catch(() => {});
  };

  return (
    <div className="flex h-full">
      <div className="min-w-0 flex-1 overflow-y-auto" onClick={() => setSelected(null)}>
        <div className="mx-auto max-w-[720px] px-10 pt-10 pb-24">
          <div className="mb-5 flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-2xl bg-accent-soft text-accent">
              <Icon name={icon} size={22} />
            </span>
            <div className="min-w-0 flex-1">
              <h1 className="truncate font-serif text-[30px] leading-tight font-semibold tracking-tight">{title}</h1>
              <div className="text-[13px] text-muted">
                {view.list === "today" ? parseYmd(today).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }) + " · " : ""}
                {view.list === "notes" ? `${notes.length} open to-dos in your pages` : `${openCount} to do`}
              </div>
            </div>
            {list && !list.inbox && list.editable !== false && <ListMenu list={list} onDeleted={() => go({ section: "tasks", list: "inbox" })} />}
          </div>

          {view.list !== "notes" && view.list !== "done" && editable && (
            <QuickAdd spaceId={ctx.space.id} listId={targetList} defaultDue={view.list === "today" ? today : null} onAdded={() => {}} />
          )}

          {view.list === "notes" ? (
            <NoteTodos todos={notes} onOpen={(id) => ctx.openPage(id)} />
          ) : (
            groups.map((g) => {
              if (g.key === "done" && inList) {
                if (!g.tasks.length) return null;
                return (
                  <section key={g.key} className="mt-6">
                    <button onClick={(e) => (e.stopPropagation(), setShowDone((v) => !v))} className="mb-1 flex items-center gap-1.5 px-3 text-[12px] font-medium tracking-[0.12em] text-faint uppercase hover:text-muted">
                      <Icon name="chevron-right" size={13} style={{ transform: showDone ? "rotate(90deg)" : undefined, transition: "transform 150ms" }} />
                      Completed · {g.tasks.length}
                    </button>
                    {showDone && g.tasks.map((t) => <TaskRow key={t.id} task={t} selected={selected === t.id} onSelect={() => setSelected(t.id)} steps={stepsOf(t)} />)}
                  </section>
                );
              }
              return (
                <section key={g.key} className="mt-5 first:mt-0" onClick={(e) => e.stopPropagation()}>
                  {g.label && (
                    <div className={`mb-1 flex items-baseline gap-2 px-3 text-[12px] font-medium tracking-[0.12em] uppercase ${g.tone === "danger" ? "text-danger" : "text-faint"}`}>
                      {g.label}
                      {g.tasks.length > 0 && <span className="tracking-normal normal-case opacity-70">{g.tasks.length}</span>}
                    </div>
                  )}
                  {(inList ? withSteps(g.tasks) : g.tasks.map((t) => ({ t, depth: 0 }))).map(({ t, depth }) => (
                    <TaskRow
                      key={t.id}
                      task={t}
                      depth={depth}
                      selected={selected === t.id}
                      onSelect={() => setSelected(t.id)}
                      steps={depth ? undefined : stepsOf(t)}
                      listName={inList ? undefined : listName.get(t.listId)}
                      showDue={(view.list !== "upcoming" && view.list !== "today") || g.key === "later" || g.key === "overdue"}
                      onDrop={inList ? onDrop(t) : undefined}
                    />
                  ))}
                  {!g.tasks.length && g.key !== "done" && <EmptyHint list={view.list} group={g.key} />}
                </section>
              );
            })
          )}
        </div>
      </div>
      {selectedTask && <TaskInspector key={selectedTask.id} task={selectedTask} lists={lists} byId={byId} onClose={() => setSelected(null)} onSelect={setSelected} />}
    </div>
  );
}

function EmptyHint({ list, group }: { list: string; group: string }) {
  if (list === "upcoming") return <div className="px-3 py-1 text-[12.5px] text-faint/70">Nothing planned</div>;
  if (list === "today" && group === "today")
    return (
      <div className="flex flex-col items-center gap-2 py-14 text-center text-muted">
        <Icon name="sun-medium" size={34} strokeWidth={1.4} className="text-accent opacity-80" />
        <div className="font-serif text-[18px] text-fg">A clear day</div>
        <div className="text-[13px]">Add something above, or enjoy the sky.</div>
      </div>
    );
  return <div className="px-3 py-6 text-center text-[13px] text-faint">Nothing here yet. Add a task above.</div>;
}

// ---- quick add -------------------------------------------------------------------------------

function QuickAdd({ spaceId, listId, defaultDue, onAdded }: { spaceId: string; listId?: string | undefined; defaultDue: string | null; onAdded: (id: string) => void }) {
  const [text, setText] = useState("");
  const toast = useToast();
  const ref = useRef<HTMLInputElement>(null);
  const parsed = text.trim() ? parseQuickAdd(text) : undefined;
  const chips: { icon: IconName; text: string }[] = [];
  if (parsed?.due) chips.push({ icon: "calendar", text: dueLabel(parsed.due) + (parsed.time ? ` · ${formatTime(parsed.time)}` : "") });
  else if (defaultDue && parsed) chips.push({ icon: "calendar", text: "Today" });
  if (parsed && parsed.repeat !== "none") chips.push({ icon: "repeat", text: { daily: "Every day", weekly: "Every week", monthly: "Every month", yearly: "Every year" }[parsed.repeat] });
  if (parsed?.priority) chips.push({ icon: "flag", text: PRIORITIES[parsed.priority]!.label });
  for (const t of parsed?.tags ?? []) chips.push({ icon: "hash", text: t });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "n" && !e.shiftKey) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const add = async () => {
    if (!text.trim()) return;
    try {
      const id = await lumen.tasks.quickAdd(spaceId, text, listId);
      if (defaultDue && !parsed?.due) await lumen.tasks.updateTask(id, { due: defaultDue });
      setText("");
      onAdded(id);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), { tone: "error" });
    }
  };

  return (
    <div className="mb-6" onClick={(e) => e.stopPropagation()}>
      <div className="flex items-center gap-3 rounded-2xl bg-hover px-3.5 py-2.5 transition-colors focus-within:bg-active">
        <Icon name="plus" size={18} className="text-accent" />
        <input
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") void add();
            if (e.key === "Escape") setText("");
          }}
          placeholder="Add a task · try “call mum fri 5pm !2 #home”"
          className="min-w-0 flex-1 bg-transparent text-[14.5px] placeholder:text-faint"
        />
        <span className="hidden text-[11.5px] text-faint sm:inline">Ctrl N</span>
      </div>
      {chips.length > 0 && (
        <div className="animate-fade mt-2 flex flex-wrap gap-1.5 px-1">
          {chips.map((c) => (
            <span key={c.icon + c.text} className="flex items-center gap-1 rounded-lg bg-accent-soft px-2 py-0.5 text-[12px] text-accent">
              <Icon name={c.icon} size={12} />
              {c.text}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

// ---- to-dos in pages -----------------------------------------------------------------------

function NoteTodos({ todos, onOpen }: { todos: NoteTodo[]; onOpen: (pageId: string) => void }) {
  const byPage = new Map<string, NoteTodo[]>();
  for (const t of todos) byPage.set(t.pageId, [...(byPage.get(t.pageId) ?? []), t]);
  if (!todos.length) return <div className="py-14 text-center text-[13.5px] text-muted">No open to-dos in your pages. Type [] in a page to add one.</div>;
  return (
    <>
      {[...byPage].map(([pageId, ts]) => (
        <section key={pageId} className="mt-5 first:mt-0">
          <button onClick={() => onOpen(pageId)} className="mb-1 flex items-center gap-1.5 rounded-lg px-3 py-0.5 text-[12px] font-medium tracking-[0.12em] text-faint uppercase hover:text-accent">
            <Icon name="file-text" size={12} />
            {ts[0]!.pageTitle}
          </button>
          {ts.map((t) => (
            <div key={t.id} className="flex items-center gap-3 rounded-2xl px-3 py-2.5 hover:bg-hover">
              <Tick task={{ id: t.id, done: false, priority: 0 }} toggle={() => lumen.tasks.checkNoteTodo(t.id)} />
              <span className="flex-1 text-[14.5px]">{t.title}</span>
            </div>
          ))}
        </section>
      ))}
    </>
  );
}

// ---- list menu -------------------------------------------------------------------------------

const LIST_ICONS: IconName[] = ["list-checks", "shopping-cart", "briefcase", "house", "plane", "graduation-cap", "dumbbell", "heart", "star", "gift", "wallet", "book-open"];

function ListMenu({ list, onDeleted }: { list: TaskList; onDeleted: () => void }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [renaming, setRenaming] = useState(false);
  return (
    <>
      <button onClick={(e) => setAnchor(anchor ? null : e.currentTarget)} className="grid h-9 w-9 place-items-center rounded-xl text-muted hover:bg-hover hover:text-fg" aria-label="List actions">
        <Icon name="ellipsis" size={18} />
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => (setAnchor(null), setRenaming(false))} align="end" width={250}>
          {renaming ? (
            <div className="p-1.5">
              <TextInput
                autoFocus
                defaultValue={list.name}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    void lumen.tasks.updateList(list.id, { name: e.currentTarget.value });
                    setAnchor(null);
                    setRenaming(false);
                  }
                }}
              />
            </div>
          ) : (
            <>
              <MenuItem icon="pencil" label="Rename" onClick={() => setRenaming(true)} />
              <div className="grid grid-cols-6 gap-1 p-1.5">
                {LIST_ICONS.map((i) => (
                  <button key={i} onClick={() => void lumen.tasks.updateList(list.id, { icon: i })} className={`grid h-8 w-8 place-items-center rounded-lg hover:bg-hover ${list.icon === i ? "bg-accent-soft text-accent" : "text-muted"}`}>
                    <Icon name={i} size={16} />
                  </button>
                ))}
              </div>
              <MenuItem
                icon="trash"
                label="Delete list and its tasks"
                danger
                onClick={() => {
                  setAnchor(null);
                  void lumen.tasks.deleteList(list.id).then(onDeleted);
                }}
              />
            </>
          )}
        </Popover>
      )}
    </>
  );
}

// ---- inspector -------------------------------------------------------------------------------

const REMINDERS = [
  { value: 0, label: "At the time" },
  { value: 10, label: "10 minutes before" },
  { value: 30, label: "30 minutes before" },
  { value: 60, label: "1 hour before" },
  { value: 1440, label: "1 day before" },
];

function TaskInspector({ task, lists, byId, onClose, onSelect }: { task: Task; lists: TaskList[]; byId: Map<string, Task>; onClose: () => void; onSelect: (id: string) => void }) {
  const [title, setTitle] = useState(task.title);
  const [notes, setNotes] = useState(task.notes);
  const [tag, setTag] = useState("");
  const [step, setStep] = useState("");
  const timer = useRef<number>(undefined);
  const editable = task.editable !== false;
  const save = (input: Parameters<typeof lumen.tasks.updateTask>[1]) => void lumen.tasks.updateTask(task.id, input);
  const debounced = (input: Parameters<typeof lumen.tasks.updateTask>[1]) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => save(input), 350);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const steps = task.steps.map((id) => byId.get(id)).filter((s): s is Task => !!s);
  const sameSpace = lists.filter((l) => l.spaceId === task.spaceId && l.editable !== false);
  const parent = task.parentId ? byId.get(task.parentId) : undefined;

  return (
    <aside className="animate-fade flex w-[340px] shrink-0 flex-col overflow-y-auto px-5 pt-14 pb-6 [&>*]:shrink-0" style={{ background: "var(--hover)" }} onClick={(e) => e.stopPropagation()}>
      <div className="mb-3 flex items-center gap-2">
        {parent && (
          <button onClick={() => onSelect(parent.id)} className="flex min-w-0 items-center gap-1 rounded-lg px-1.5 py-0.5 text-[12px] text-muted hover:bg-hover">
            <Icon name="corner-down-right" size={12} className="rotate-180" />
            <span className="truncate">{parent.title}</span>
          </button>
        )}
        <span className="flex-1" />
        <button onClick={onClose} className="grid h-8 w-8 place-items-center rounded-xl text-muted hover:bg-hover hover:text-fg" aria-label="Close">
          <Icon name="x" size={16} />
        </button>
      </div>
      <div className="flex items-start gap-3">
        <span className="pt-1.5">
          <Tick task={task} />
        </span>
        <textarea
          value={title}
          readOnly={!editable}
          rows={1}
          onChange={(e) => {
            setTitle(e.target.value.replace(/\n/g, ""));
            debounced({ title: e.target.value.replace(/\n/g, "") });
          }}
          className="font-serif min-h-[36px] w-full resize-none bg-transparent text-[20px] leading-snug font-semibold [field-sizing:content]"
          placeholder="Task"
        />
      </div>

      <Prop icon="calendar" label="Day">
        <div className="flex gap-1.5">
          <TextInput type="date" value={task.due ?? ""} disabled={!editable} onChange={(e) => save({ due: e.target.value || null, ...(e.target.value ? {} : { time: null }) })} />
          {task.due && (
            <button onClick={() => save({ due: null, time: null })} className="grid w-9 flex-none place-items-center rounded-xl text-faint hover:bg-hover hover:text-fg" aria-label="No day">
              <Icon name="x" size={14} />
            </button>
          )}
        </div>
        {editable && (
          <div className="mt-1.5 flex gap-1">
            {[
              ["Today", todayYmd()],
              ["Tomorrow", addDays(todayYmd(), 1)],
              ["Next week", addDays(todayYmd(), ((8 - parseYmd(todayYmd()).getDay()) % 7) || 7)],
            ].map(([label, d]) => (
              <button key={label} onClick={() => save({ due: d! })} className={`rounded-lg px-2 py-0.5 text-[12px] ${task.due === d ? "bg-accent-soft text-accent" : "bg-hover text-muted hover:text-fg"}`}>
                {label}
              </button>
            ))}
          </div>
        )}
      </Prop>
      {task.due && (
        <Prop icon="clock" label="Time">
          <div className="flex gap-1.5">
            <TextInput type="time" value={task.time ?? ""} disabled={!editable} onChange={(e) => save({ time: e.target.value || null })} />
            {task.time && (
              <button onClick={() => save({ time: null })} className="grid w-9 flex-none place-items-center rounded-xl text-faint hover:bg-hover hover:text-fg" aria-label="Any time">
                <Icon name="x" size={14} />
              </button>
            )}
          </div>
        </Prop>
      )}
      {task.due && (
        <Prop icon="repeat" label="Repeat">
          <Select
            value={task.repeat}
            options={[
              { value: "none", label: "Doesn't repeat" },
              { value: "daily", label: "Every day" },
              { value: "weekly", label: "Every week" },
              { value: "monthly", label: "Every month" },
              { value: "yearly", label: "Every year" },
            ]}
            onChange={(v) => save({ repeat: v })}
          />
        </Prop>
      )}
      {task.due && (
        <Prop icon="bell" label="Remind me">
          <div className="flex flex-wrap gap-1">
            {task.reminders.map((m) => (
              <button key={m} onClick={() => save({ reminders: task.reminders.filter((x) => x !== m) })} className="flex items-center gap-1 rounded-lg bg-accent-soft px-2 py-1 text-[12px] text-accent">
                {REMINDERS.find((r) => r.value === m)?.label ?? `${m} min before`}
                <Icon name="x" size={11} />
              </button>
            ))}
            <Select
              variant="link"
              placeholder="+ Add reminder"
              value={null}
              options={REMINDERS.filter((r) => !task.reminders.includes(r.value))}
              onChange={(v) => save({ reminders: [...task.reminders, v] })}
            />
          </div>
        </Prop>
      )}
      <Prop icon="flag" label="Priority">
        <div className="flex gap-1">
          {PRIORITIES.map((p) => (
            <button
              key={p.value}
              onClick={() => save({ priority: p.value })}
              className={`flex-1 rounded-lg px-1 py-1.5 text-[12px] transition-colors ${task.priority === p.value ? "bg-accent-soft text-accent" : "bg-hover text-muted hover:text-fg"}`}
            >
              {p.value === 0 ? "None" : p.label}
            </button>
          ))}
        </div>
      </Prop>
      {!task.parentId && (
        <Prop icon="list" label="List">
          <Select value={task.listId} options={sameSpace.map((l) => ({ value: l.id, label: l.name }))} onChange={(v) => void lumen.tasks.moveTask(task.id, v)} />
        </Prop>
      )}
      <Prop icon="hash" label="Tags">
        <div className="flex flex-wrap items-center gap-1">
          {task.tags.map((t) => (
            <button key={t} onClick={() => save({ tags: task.tags.filter((x) => x !== t) })} className="flex items-center gap-1 rounded-lg bg-accent-soft px-2 py-0.5 text-[12px] text-accent">
              #{t}
              <Icon name="x" size={11} />
            </button>
          ))}
          {editable && (
            <input
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              onKeyDown={(e) => {
                if ((e.key === "Enter" || e.key === " " || e.key === ",") && tag.trim()) {
                  e.preventDefault();
                  save({ tags: [...task.tags, tag] });
                  setTag("");
                }
              }}
              placeholder="Add a tag"
              className="min-w-[80px] flex-1 rounded-lg bg-transparent px-1.5 py-0.5 text-[12.5px] placeholder:text-faint"
            />
          )}
        </div>
      </Prop>

      {!task.parentId && (
        <Prop icon="list-checks" label="Steps">
          {steps.map((s) => (
            <div key={s.id} className="flex items-center gap-2.5 rounded-xl py-1 pr-1 hover:bg-hover">
              <Tick task={s} />
              <button onClick={() => onSelect(s.id)} className={`flex-1 truncate text-left text-[13.5px] ${s.done ? "text-faint line-through" : ""}`}>
                {s.title}
              </button>
            </div>
          ))}
          {editable && (
            <input
              value={step}
              onChange={(e) => setStep(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && step.trim()) {
                  void lumen.tasks.createTask(task.id, { title: step.trim() });
                  setStep("");
                }
              }}
              placeholder="Add a step"
              className="mt-1 w-full rounded-xl bg-hover px-3 py-2 text-[13.5px] placeholder:text-faint focus:bg-active"
            />
          )}
        </Prop>
      )}

      <Prop icon="sticky-note" label="Notes">
        <textarea
          value={notes}
          readOnly={!editable}
          onChange={(e) => {
            setNotes(e.target.value);
            debounced({ notes: e.target.value });
          }}
          placeholder="Anything to remember"
          className="min-h-[96px] w-full resize-y rounded-xl bg-hover px-3 py-2.5 text-[13.5px] leading-relaxed placeholder:text-faint focus:bg-active"
        />
      </Prop>

      <div className="mt-auto flex items-center justify-between pt-6 text-[12px] text-faint">
        <span>Added {new Date(task.createdAt).toLocaleDateString()}</span>
        {editable && (
          <button
            onClick={() => {
              void lumen.tasks.deleteTask(task.id);
              onClose();
            }}
            className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-danger hover:bg-hover"
          >
            <Icon name="trash" size={13} /> Delete
          </button>
        )}
      </div>
    </aside>
  );
}

function Prop({ icon, label, children }: { icon: IconName; label: string; children: ReactNode }) {
  return (
    <div className="mt-4">
      <div className="mb-1.5 flex items-center gap-1.5 text-[11.5px] font-medium tracking-[0.1em] text-faint uppercase">
        <Icon name={icon} size={12} />
        {label}
      </div>
      {children}
    </div>
  );
}
