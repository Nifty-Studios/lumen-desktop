// The Writing section: a shelf of projects, and inside a project the binder (side panel) with
// the document, scrivenings, corkboard or outliner (main), and the inspector.

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { KINDS, type ProjectKind } from "@lumen/shared/writing";
import type { Binder, Project } from "@lumen/shared/client";
import type { IconName } from "@lumen/shared/icons";
import { lumen } from "../../db/client";
import { useLive } from "../../data/hooks";
import { ScenePerch } from "../../ambient/Scene";
import { Icon } from "../../components/Icon";
import { PanelHeading, Row, SmallButton, SpaceSwitcher } from "../../components/Panels";
import { TextInput, useToast } from "../../components/ui";
import type { View } from "../../shell/nav";
import { useNav } from "../../shell/nav";
import type { ShellCtx } from "../../shell/Shell";
import { BinderTree } from "./Binder";
import { pickFile } from "../../lib/files";
import { GoalRing } from "./GoalRing";
import { ProjectView } from "./Project";

type WritingViewState = Extract<View, { section: "writing" }>;

export function useBinder(projectId: string | undefined) {
  return useLive(() => (projectId ? lumen.writing.binder(projectId) : Promise.resolve(undefined)), [projectId]);
}

// ---- panel ---------------------------------------------------------------------------------

export function WritingPanel({ view, ctx }: { view: WritingViewState; ctx: ShellCtx }) {
  const nav = useNav();
  const projects = useLive(() => lumen.writing.projects(), []) ?? [];
  const binder = useBinder(view.projectId);
  const [creating, setCreating] = useState(false);

  if (view.projectId && binder) {
    return (
      <>
        <div className="px-2.5 pb-1">
          <button
            onClick={() => nav.go({ section: "writing" })}
            className="flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-[12.5px] text-muted transition-colors hover:bg-hover hover:text-fg"
          >
            <Icon name="arrow-left" size={14} /> All projects
          </button>
          <button
            onClick={() => nav.go({ section: "writing", projectId: binder.project.id })}
            className={`mt-0.5 flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left transition-colors ${!view.docId ? "bg-active" : "hover:bg-hover"}`}
          >
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent-soft text-accent">
              <Icon name={(binder.project.icon as IconName) ?? "book-open"} size={15} />
            </span>
            <span className="min-w-0 flex-1 truncate font-serif text-[15px] font-semibold">{binder.project.title}</span>
          </button>
        </div>
        <nav className="flex-1 overflow-y-auto px-2.5">
          <BinderTree binder={binder} selected={view.docId} onSelect={(id) => nav.go({ section: "writing", projectId: binder.project.id, docId: id, mode: view.mode })} />
        </nav>
      </>
    );
  }

  return (
    <>
      <div className="px-2.5 pb-1">
        <SpaceSwitcher space={ctx.space} role={ctx.role} onSwitch={ctx.switchSpace} />
        {ctx.role !== "viewer" && <Row icon="plus" label="New project" onClick={() => setCreating(true)} />}
        {ctx.role !== "viewer" && (
          <Row
            icon="clapperboard"
            label="Import a Fountain script…"
            onClick={async () => {
              const file = await pickFile(".fountain,.spmd,.txt");
              if (!file) return;
              const id = await lumen.writing.importFountain(ctx.space.id, new TextDecoder().decode(file.bytes), file.name.replace(/\.[^.]+$/, ""));
              nav.go({ section: "writing", projectId: id });
            }}
          />
        )}
      </div>
      <nav className="flex-1 overflow-y-auto px-2.5 pb-3">
        <PanelHeading actions={ctx.role !== "viewer" && <SmallButton label="New project" icon="plus" onClick={() => setCreating(true)} />}>Projects</PanelHeading>
        {projects.map((p) => (
          <Row key={p.id} icon={(p.icon as IconName) ?? "book-open"} label={p.title} active={view.projectId === p.id} onClick={() => nav.go({ section: "writing", projectId: p.id })} />
        ))}
        {!projects.length && <div className="px-2 py-1 text-[12.5px] text-faint">No projects yet</div>}
      </nav>
      {creating && <NewProject spaceId={ctx.space.id} onClose={() => setCreating(false)} onCreated={(id) => nav.go({ section: "writing", projectId: id })} />}
    </>
  );
}

// ---- main ----------------------------------------------------------------------------------

export function WritingView({ view, ctx, go, pane }: { view: WritingViewState; ctx: ShellCtx; go: (v: View) => void; pane: 0 | 1 }) {
  const binder = useBinder(view.projectId);
  if (!view.projectId) return <Shelf ctx={ctx} go={go} />;
  if (!binder) return null;
  return <ProjectView binder={binder} view={view} go={go} ctx={ctx} pane={pane} />;
}

function Shelf({ ctx, go }: { ctx: ShellCtx; go: (v: View) => void }) {
  const data = useLive(async () => {
    const projects = await lumen.writing.projects();
    return Promise.all(projects.map(async (p) => ({ p, g: await lumen.writing.progress(p.id) })));
  }, []);
  const [creating, setCreating] = useState<ProjectKind | true | null>(null);
  if (!data) return null;
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-[980px] px-10 pt-12 pb-16">
        <div className="mb-8 flex items-end gap-4">
          <div className="flex-1">
            <div className="text-[13px] text-muted">Writing</div>
            <h1 className="font-serif text-[36px] leading-tight font-semibold tracking-tight">{data.length ? "Your projects" : "Start something"}</h1>
          </div>
          {data.length > 0 && ctx.role !== "viewer" && (
            <button onClick={() => setCreating(true)} className="flex items-center gap-2 rounded-2xl bg-accent px-4 py-2.5 text-[13.5px] font-medium text-accent-fg hover:brightness-110">
              <Icon name="plus" size={16} /> New project
            </button>
          )}
        </div>
        {data.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.map(({ p, g }) => (
              <ProjectCard key={p.id} project={p} words={g?.total ?? 0} done={g?.done ?? 0} today={g?.today ?? 0} streak={g?.streak ?? 0} onOpen={() => go({ section: "writing", projectId: p.id })} />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {KINDS.map((k) => (
              <button key={k.id} onClick={() => setCreating(k.id)} className="group flex items-start gap-4 rounded-[24px] p-5 text-left transition-colors hover:bg-active" style={{ background: "var(--hover)" }}>
                <span className="grid h-12 w-12 flex-none place-items-center rounded-2xl bg-accent-soft text-accent transition-transform group-hover:scale-105">
                  <Icon name={k.icon as IconName} size={24} />
                </span>
                <span>
                  <span className="block font-serif text-[19px] font-semibold">{k.name}</span>
                  <span className="mt-1 block text-[13px] leading-snug text-muted">{k.blurb}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      {creating && <NewProject spaceId={ctx.space.id} kind={creating === true ? undefined : creating} onClose={() => setCreating(null)} onCreated={(id) => go({ section: "writing", projectId: id })} />}
    </div>
  );
}

function ProjectCard({ project, words, done, today, streak, onOpen }: { project: Project; words: number; done: number; today: number; streak: number; onOpen: () => void }) {
  const kind = KINDS.find((k) => k.id === project.meta.kind);
  return (
    <button onClick={onOpen} className="group relative flex h-[210px] flex-col overflow-hidden rounded-[24px] p-5 text-left transition-all hover:-translate-y-0.5 hover:shadow-[0_24px_50px_-24px_var(--shadow)]" style={{ background: "var(--hover)" }}>
      {/* A book spine of light along the left edge. */}
      <span className="absolute inset-y-0 left-0 w-1.5 bg-accent opacity-70" />
      <div className="flex items-start justify-between">
        <span className="grid h-10 w-10 place-items-center rounded-2xl bg-accent-soft text-accent">
          <Icon name={(project.icon as IconName) ?? "book-open"} size={20} />
        </span>
        {project.target.words > 0 && <GoalRing value={done} size={42} />}
      </div>
      <span className="mt-auto block font-serif text-[21px] leading-tight font-semibold">{project.title}</span>
      <span className="mt-1 text-[12.5px] text-muted">{kind?.name}</span>
      <span className="mt-2 flex flex-wrap gap-x-3 text-[12px] text-faint">
        <span>{words.toLocaleString()} words</span>
        {today > 0 && <span className="text-accent">+{today.toLocaleString()} today</span>}
        {streak > 1 && (
          <span className="flex items-center gap-1">
            <Icon name="flame" size={11} />
            {streak} days
          </span>
        )}
      </span>
    </button>
  );
}

function NewProject({ spaceId, kind: initialKind, onClose, onCreated }: { spaceId: string; kind?: ProjectKind | undefined; onClose: () => void; onCreated: (id: string) => void }) {
  const [kind, setKind] = useState<ProjectKind>(initialKind ?? "novel");
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const create = async () => {
    setBusy(true);
    try {
      const id = await lumen.writing.createProject(spaceId, { title: title.trim() || "Untitled project", kind });
      onClose();
      onCreated(id);
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), { tone: "error" });
      setBusy(false);
    }
  };
  return createPortal(
    <div className="animate-fade fixed inset-0 z-50 grid place-items-center p-6" style={{ background: "var(--scrim)" }} onMouseDown={onClose}>
      <ScenePerch />
      <div className="surface animate-pop w-[min(620px,94vw)] rounded-[28px] p-7" onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="mb-1 font-serif text-[26px] font-semibold tracking-tight">New project</h2>
        <p className="mb-5 text-[13.5px] text-muted">Pick what you're writing; Lumen sets up the binder to match. You can change everything after.</p>
        <div className="mb-5 grid grid-cols-2 gap-2">
          {KINDS.map((k) => (
            <button
              key={k.id}
              onClick={() => setKind(k.id)}
              className={`flex items-start gap-3 rounded-2xl p-3.5 text-left transition-colors ${kind === k.id ? "bg-accent-soft" : "bg-hover hover:bg-active"}`}
            >
              <Icon name={k.icon as IconName} size={20} className={kind === k.id ? "text-accent" : "text-muted"} />
              <span>
                <span className="block text-[14px] font-medium">{k.name}</span>
                <span className="mt-0.5 block text-[12px] leading-snug text-muted">{k.blurb}</span>
              </span>
            </button>
          ))}
        </div>
        <TextInput autoFocus placeholder="Working title" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === "Enter" && !busy && void create()} />
        <div className="mt-6 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-xl px-4 py-2 text-[13.5px] text-muted hover:bg-hover hover:text-fg">
            Cancel
          </button>
          <button disabled={busy} onClick={() => void create()} className="rounded-xl bg-accent px-4 py-2 text-[13.5px] font-medium text-accent-fg hover:brightness-110 disabled:opacity-50">
            Create project
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

export type { Binder };
