// Home: today at a glance, built from what the person ticked. Tasks due, today's events, the
// writing goal, and the pages touched last.

import { useMemo, type ReactNode } from "react";
import { today as todayYmd, parseYmd, stickerOf } from "@lumen/shared/calendar";
import { bucketOf, compareTasks } from "@lumen/shared/tasks";
import { iconColor, resolveIcon, type IconName } from "@lumen/shared/icons";
import type { Block } from "@lumen/shared/schema/client";
import { lumen } from "../../db/client";
import { modeOn } from "@lumen/shared/client";
import { useAccount, useLive, useModes } from "../../data/hooks";
import { pageTitle, pageTree, type PageNode } from "../../data/workspace";
import { useAmbient } from "../../ambient/AmbientProvider";
import { useFormatTime } from "../../components/Calendar";
import { Icon } from "../../components/Icon";
import { PanelHeading, Row, SpaceSwitcher } from "../../components/Panels";
import { useNav } from "../../shell/nav";
import type { ShellCtx } from "../../shell/Shell";
import { ReadingList, useReadingList } from "../../components/reader/ReadingList";
import { useOpenFile } from "../../components/reader/useOpenFile";
import { OpenFilePanel } from "../../components/OpenFiles";
import { TaskRow } from "../tasks/TaskRow";
import { useTasks } from "../tasks/Tasks";
import { GoalRing } from "../writing/GoalRing";

function greeting(h: number) {
  if (h < 5) return "Good night";
  if (h < 12) return "Good morning";
  if (h < 18) return "Good afternoon";
  return "Good evening";
}

export function HomePanel({ ctx }: { ctx: ShellCtx }) {
  const nav = useNav();
  const modes = useModes();
  const { pick, dialog } = useOpenFile(ctx);
  return (
    <>
      <div className="px-2.5 pb-1">
        <SpaceSwitcher space={ctx.space} role={ctx.role} onSwitch={ctx.switchSpace} />
        {(!modes || modeOn(modes, "reading") || modeOn(modes, "documents")) && <Row icon="folder-open" label="Open a file…" onClick={() => void pick()} />}
        {dialog}
      </div>
      <nav className="flex-1 overflow-y-auto px-2.5 pb-3">
        <PanelHeading>Jump to</PanelHeading>
        {modes?.tasks !== false && <Row icon="sun-medium" label="Today's tasks" onClick={() => nav.go({ section: "tasks", list: "today" })} />}
        {modes?.tasks !== false && <Row icon="calendar-range" label="Upcoming" onClick={() => nav.go({ section: "tasks", list: "upcoming" })} />}
        {modes?.notes !== false && <Row icon="notebook-pen" label="Notes" onClick={() => nav.go(nav.last.notes ?? { section: "notes", pageId: ctx.space.pages[0] ?? null })} />}
        {modes?.writing && <Row icon="feather" label="Writing projects" onClick={() => nav.go({ section: "writing" })} />}
        {modes && modeOn(modes, "reading") && <Row icon="library" label="Reading" onClick={() => nav.go(nav.last.reading ?? { section: "reading" })} />}
        {modes && modeOn(modes, "documents") && <Row icon="file-text" label="Documents" onClick={() => nav.go(nav.last.documents ?? { section: "documents" })} />}
        <Row icon="calendar-days" label="Calendar" onClick={() => nav.go({ section: "calendar" })} />
      </nav>
    </>
  );
}

export function Home({ ctx }: { ctx: ShellCtx }) {
  const modes = useModes() ?? { tasks: true, notes: true, writing: false };
  const { user } = useAccount();
  const now = new Date();
  const today = todayYmd();
  const name = user?.name?.split(" ")[0];
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[980px] px-10 pt-12 pb-16">
        <div className="mb-8">
          <div className="text-[13px] text-muted">{parseYmd(today).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</div>
          <h1 className="font-serif text-[38px] leading-tight font-semibold tracking-tight">
            {greeting(now.getHours())}
            {name ? `, ${name}` : ""}
          </h1>
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {modes.tasks && <TodayTasks />}
          <TodayEvents />
          {modes.writing && <WritingCard />}
          {(modeOn(modes, "reading") || modeOn(modes, "documents")) && (
            <Card icon="folder-open" title="Open a file">
              <OpenFilePanel space={ctx.space} onOpen={(id) => ctx.openPage(id)} editable={ctx.role !== "viewer"} />
            </Card>
          )}
          <ContinueReading />
          {modes.notes && <RecentPages ctx={ctx} />}
        </div>
      </div>
    </div>
  );
}

function Card({ icon, title, action, children, wide }: { icon: IconName; title: string; action?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <section className={`home-card rounded-[24px] p-5 ${wide ? "lg:col-span-2" : ""}`} style={{ background: "var(--hover)" }}>
      <div className="mb-3 flex items-center gap-2">
        <Icon name={icon} size={16} className="text-accent" />
        <h2 className="flex-1 text-[12px] font-medium tracking-[0.14em] text-muted uppercase">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function CardLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex items-center gap-1 rounded-lg px-2 py-0.5 text-[12.5px] text-muted hover:bg-hover hover:text-fg">
      {label} <Icon name="chevron-right" size={13} />
    </button>
  );
}

function TodayTasks() {
  const nav = useNav();
  const { tasks } = useTasks();
  const today = todayYmd();
  const due = useMemo(
    () =>
      tasks
        .filter((t) => !t.parentId && (bucketOf(t, today) === "today" || bucketOf(t, today) === "overdue"))
        .sort((a, b) => compareTasks(a, b))
        .slice(0, 7),
    [tasks, today],
  );
  const doneToday = tasks.filter((t) => t.done && t.doneAt && todayYmd(t.doneAt) === today).length;
  return (
    <Card icon="circle-check-big" title="Today" action={<CardLink label="All tasks" onClick={() => nav.go({ section: "tasks", list: "today" })} />}>
      {due.length ? (
        <div className="-mx-2">
          {due.map((t) => (
            <TaskRow key={t.id} task={t} selected={false} onSelect={() => nav.go({ section: "tasks", list: "today" })} />
          ))}
        </div>
      ) : (
        <div className="py-6 text-center text-[13.5px] text-muted">{doneToday ? `All done. ${doneToday} ticked off today.` : "Nothing due today."}</div>
      )}
    </Card>
  );
}

function TodayEvents() {
  const nav = useNav();
  const formatTime = useFormatTime();
  const { theme } = useAmbient();
  const today = todayYmd();
  const occ = useLive(() => lumen.calendar.between(today, today), [today]) ?? [];
  const events = occ.filter((o) => !o.event.id.startsWith("task:"));
  return (
    <Card icon="calendar-days" title="On the calendar" action={<CardLink label="Calendar" onClick={() => nav.go({ section: "calendar" })} />}>
      {events.length ? (
        <div className="space-y-1">
          {events.map((o) => {
            const s = stickerOf(o.event.sticker);
            return (
              <div key={o.event.id + o.date} className="flex items-center gap-3 rounded-xl px-1 py-1.5">
                <span className="grid h-8 w-8 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, ${iconColor(s.color, theme.dark)} 16%, transparent)`, color: iconColor(s.color, theme.dark) }}>
                  <Icon name={s.icon} size={16} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[14px]">{o.event.title}</span>
                <span className="text-[12.5px] text-muted">{o.event.time ? formatTime(o.event.time) : "All day"}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="py-6 text-center text-[13.5px] text-muted">A free day.</div>
      )}
    </Card>
  );
}

function WritingCard() {
  const nav = useNav();
  const data = useLive(async () => {
    const projects = (await lumen.writing.projects()).slice(0, 3);
    return Promise.all(projects.map(async (p) => ({ p, g: await lumen.writing.progress(p.id) })));
  }, []);
  return (
    <Card icon="feather" title="Writing" action={<CardLink label="Projects" onClick={() => nav.go({ section: "writing" })} />}>
      {data?.length ? (
        <div className="space-y-2">
          {data.map(({ p, g }) => (
            <button key={p.id} onClick={() => nav.go({ section: "writing", projectId: p.id })} className="flex w-full items-center gap-3 rounded-2xl px-1 py-1.5 text-left hover:bg-hover">
              <GoalRing value={g?.todayTarget ? Math.min(1, g.today / g.todayTarget) : (g?.done ?? 0)} size={40} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-serif text-[16px] font-semibold">{p.title}</span>
                <span className="block text-[12.5px] text-muted">
                  {g ? `${g.total.toLocaleString()} words` : ""}
                  {g?.todayTarget ? ` · ${g.today.toLocaleString()} / ${g.todayTarget.toLocaleString()} today` : g?.today ? ` · ${g.today.toLocaleString()} today` : ""}
                  {g?.streak ? ` · ${g.streak}-day streak` : ""}
                </span>
              </span>
            </button>
          ))}
        </div>
      ) : (
        <button onClick={() => nav.go({ section: "writing" })} className="flex w-full flex-col items-center gap-1 py-6 text-[13.5px] text-muted hover:text-fg">
          <Icon name="plus" size={18} className="text-accent" />
          Start your first project
        </button>
      )}
    </Card>
  );
}

/** Documents read lately, to pick up where they were left. Only there once something was read. */
function ContinueReading() {
  const nav = useNav();
  const list = useReadingList();
  if (!list?.length) return null;
  return (
    <Card icon="book-open" title="Continue reading" action={<CardLink label="Library" onClick={() => nav.go({ section: "reading" })} />}>
      <ReadingList limit={3} />
    </Card>
  );
}

function RecentPages({ ctx }: { ctx: ShellCtx }) {
  const { theme } = useAmbient();
  const pages = useLive(async () => {
    const flat: Block[] = [];
    const walk = (nodes: PageNode[]) => nodes.forEach((n) => (n.page.format.project || n.page.format.document || n.page.format.library || n.page.format.group ? walk(n.page.format.group ? n.children : []) : (flat.push(n.page), walk(n.children))));
    walk(await pageTree(ctx.space));
    return flat.sort((a, b) => b.last_edited_time - a.last_edited_time).slice(0, 6);
  }, [ctx.space]);
  return (
    <Card icon="notebook-pen" title="Recent pages" wide>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
        {(pages ?? []).map((p) => {
          const icon = resolveIcon(p.format.icon);
          return (
            <button key={p.id} onClick={() => ctx.openPage(p.id)} className="flex items-center gap-2.5 rounded-2xl px-3 py-2.5 text-left transition-colors hover:bg-active">
              <Icon name={icon.name} size={17} color={iconColor(icon.color, theme.dark)} className="text-muted" />
              <span className="truncate text-[13.5px]">{pageTitle(p)}</span>
            </button>
          );
        })}
      </div>
    </Card>
  );
}
