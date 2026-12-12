// Lumen 2.0's window: rail | side panel | main (one pane, or two side by side). Everything
// floats as glass over the sky. Which section shows depends on what the person ticked.

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { Space } from "@lumen/shared/schema/client";
import type { Role } from "@lumen/shared";
import { lumen } from "../db/client";
import { account, createPage, getSpace, listSpaces, setCurrentSpace } from "../data/workspace";
import { useLive } from "../data/hooks";
import { Clock } from "../ambient/Clock";
import { SceneCorner, SceneCrest, ScenePage } from "../ambient/Scene";
import { AuthScreen } from "../components/Auth";
import { BirthdayPrompt, CalendarView } from "../components/Calendar";
import { Icon } from "../components/Icon";
import { PageView } from "../components/PageView";
import { AccountCard, NotesPanel, UpdateCard, WhatsNewCard } from "../components/Panels";
import { SearchDialog } from "../components/SearchDialog";
import { Settings, type SettingsSection } from "../components/Settings";
import { useToast } from "../components/ui";
import { session } from "./session";
import { notify } from "../lib/notify";
import { startReminders } from "../lib/reminders";
import { Home, HomePanel } from "../sections/home/Home";
import { onOpenReader } from "../lib/reader";
import { onOpened, takeOpened } from "../lib/opened";
import { useOpenFile } from "../components/reader/useOpenFile";
import { ReadingPanel, ReadingView } from "../sections/reading/Reading";
import { FriendsPanel, FriendsView } from "../sections/friends/Friends";
import { TasksPanel, TasksView } from "../sections/tasks/Tasks";
import { WritingPanel, WritingView } from "../sections/writing/Writing";
import { DocumentsPanel, DocumentsView } from "../sections/documents/Documents";
import { NavProvider, useNav, type View } from "./nav";
import { defaultView, Rail, SECTION_INFO, useSections } from "./Rail";

export interface ShellCtx {
  space: Space;
  role: Role | undefined;
  /** Opens a page where it belongs: Documents, Reading, its project in Writing, else Notes. */
  openPage: (id: string, pane?: 0 | 1) => void;
  openSettings: (s?: SettingsSection) => void;
  signIn: () => void;
  switchSpace: (id: string) => void;
}

export function Shell() {
  // Bumped when the workspace is switched (a device-local choice, not a data change).
  const [picked, setPicked] = useState(0);
  const space = useLive(getSpace, [picked]);
  const sections = useSections();
  if (!space) return null;
  const start: View = sections.includes("home") ? { section: "home" } : defaultView(sections[0] ?? "notes");
  return (
    <NavProvider initial={start}>
      <Frame space={space} onPicked={() => setPicked((n) => n + 1)} />
    </NavProvider>
  );
}

function Frame({ space, onPicked }: { space: Space; onPicked: () => void }) {
  const role = useLive(async () => (await listSpaces()).find((s) => s.space.id === space.id)?.role, [space.id]);
  const nav = useNav();
  const sections = useSections();
  const toast = useToast();
  const [panel, setPanel] = useState(true);
  const [searching, setSearching] = useState(false);
  const [settings, setSettings] = useState<SettingsSection | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [askBirthday, setAskBirthday] = useState(false);

  const openPage = useCallback(
    (id: string, pane?: 0 | 1) => {
      void (async () => {
        const project = await lumen.writing.projectOf(id).catch(() => undefined);
        const block = await lumen.getBlock(id);
        if (block?.format.document && sections.includes("documents")) nav.go({ section: "documents", docId: id }, { pane });
        else if (block?.format.library) nav.go({ section: "reading", pageId: id }, { pane });
        else if (project && sections.includes("writing")) nav.go({ section: "writing", projectId: project.id, docId: project.id === id ? undefined : id }, { pane });
        else nav.go({ section: "notes", pageId: id }, { pane });
      })();
    },
    [nav, sections],
  );

  const ctx: ShellCtx = {
    space,
    role,
    openPage,
    openSettings: (s) => setSettings(s ?? "appearance"),
    signIn: () => setSigningIn(true),
    switchSpace: async (id) => {
      await setCurrentSpace(id);
      onPicked();
    },
  };

  // A section that was just switched off: go somewhere still shown.
  const current = nav.view.section;
  useEffect(() => {
    if (!sections.includes(current)) nav.go(defaultView(sections[0] ?? "home"), { replace: true });
  }, [sections, current, nav]);

  // A different workspace (switched, or after signing in): Notes starts at its first page.
  useEffect(() => {
    if (nav.view.section === "notes") nav.go({ section: "notes", pageId: space.pages[0] ?? null }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [space.id]);

  // Coming back to Lumen without a birthday on file: ask once (later again if "Not now").
  useEffect(() => {
    // Not right after "What do you need Lumen for?": one question at a time.
    const t = window.setTimeout(() => !session.askedModes && lumen.profile.shouldAsk() && setAskBirthday(true), 2500);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    const offNotice = lumen.onNotice((n) => {
      void notify(n);
      const friendly = n.kind === "friend_request" || n.kind === "friend_accepted";
      toast(`${n.title}: ${n.body}`, {
        icon: friendly ? "user-plus" : n.channelId ? "book-open" : "users",
        onClick: () => {
          if (n.notificationId) void lumen.inbox.markRead([n.notificationId]);
          if (friendly) nav.go({ section: "friends" });
          else if (n.channelId) nav.go({ section: "friends", channelId: n.channelId });
          else if (n.pageId) openPage(n.pageId);
        },
      });
    });
    const offReminders = startReminders((n) =>
      toast(`${n.title}: ${n.body}`, { icon: "bell-ring", onClick: () => nav.go(n.eventId?.startsWith("task:") ? { section: "tasks", list: "today" } : { section: "calendar" }) }),
    );
    const offRejected = lumen.onSyncRejected(() => toast("Some changes weren't saved: you can only view that page now.", { tone: "error", icon: "lock" }));
    let wasSignedIn = !!account.current;
    const offAccount = account.onChange(() => {
      if (wasSignedIn && !account.current && !account.skipped) toast("You were signed out. Sign in again to keep syncing.", { tone: "error", icon: "log-out" });
      wasSignedIn = !!account.current;
    });
    return () => {
      offNotice();
      offReminders();
      offRejected();
      offAccount();
    };
  }, [toast, openPage, nav]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.altKey && !e.ctrlKey && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
        e.preventDefault();
        return e.key === "ArrowLeft" ? nav.back() : nav.forward();
      }
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      const bySection = sections.find((s) => SECTION_INFO[s].key === e.key);
      if (bySection && !e.shiftKey) nav.go(nav.last[bySection] ?? defaultView(bySection));
      else if (key === "k" || key === "p") setSearching(true);
      else if (key === "n" && !e.shiftKey && nav.view.section === "notes" && role !== "viewer") createPage(space, null).then((id) => nav.go({ section: "notes", pageId: id }));
      else if (key === ",") setSettings("appearance");
      // By physical key: with Shift held, "\\" reports as "|" (and differs by layout).
      else if (e.code === "Backslash" && e.shiftKey) nav.setSplit(nav.split ? null : nav.view);
      else if (e.code === "Backslash") setPanel((v) => !v);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [space, role, nav, sections]);

  // "Read" anywhere (a list, a page's top bar, Documents) goes to the Reading section.
  useEffect(() => onOpenReader((id) => nav.go({ section: "reading", pageId: id })), [nav]);

  const focused = nav.focus === 1 && nav.split ? nav.split : nav.view;
  const showPanel = panel && focused.section !== "calendar";

  return (
    <div className="shell relative z-10 flex h-full gap-3 px-3.5 pt-14 pb-3.5">
      <Rail
        onSearch={() => setSearching(true)}
        onSettings={() => setSettings("appearance")}
        onOpenPage={openPage}
        onSwitchSpace={ctx.switchSpace}
        onFriends={(channelId) => nav.go({ section: "friends", channelId })}
        panelOpen={panel}
        onTogglePanel={() => setPanel((v) => !v)}
      />
      {showPanel && (
        <aside className="glass flex w-[272px] shrink-0 flex-col overflow-hidden rounded-[22px] text-[13.5px] select-none">
          <SceneCrest />
          <Clock onOpenSky={() => setSettings("environment")} />
          <PanelBody view={focused} ctx={ctx} />
          <SceneCorner />
          <WhatsNewCard />
          <UpdateCard />
          <AccountCard onSignIn={() => setSigningIn(true)} />
          <div className="h-1.5" />
        </aside>
      )}
      <Pane view={nav.view} pane={0} ctx={ctx} />
      {nav.split && <Pane view={nav.split} pane={1} ctx={ctx} />}
      <OpenedFromSystem ctx={ctx} />

      {searching && (
        <SearchDialog
          onClose={() => setSearching(false)}
          onOpen={(id) => {
            openPage(id);
            setSearching(false);
          }}
        />
      )}
      {settings && (
        <Settings
          initial={settings}
          onClose={() => setSettings(null)}
          onSignIn={() => {
            setSettings(null);
            setSigningIn(true);
          }}
          onSignedOut={() => {
            setSettings(null);
            toast("Signed out. Your notes stay on this device, without syncing.", { icon: "log-out" });
          }}
        />
      )}
      {askBirthday && <BirthdayPrompt onClose={() => setAskBirthday(false)} />}
      {signingIn && (
        <AuthScreen
          onClose={() => setSigningIn(false)}
          onDone={() => {
            setSigningIn(false);
            onPicked();
            toast("Signed in. Your notes are syncing.", { icon: "cloud" });
          }}
        />
      )}
    </div>
  );
}

/** Files opened with Lumen from Windows: the same questions as a file opened from inside. */
function OpenedFromSystem({ ctx }: { ctx: ShellCtx }) {
  const { offer, dialog } = useOpenFile(ctx);
  const toast = useToast();
  const offerRef = useRef(offer);
  offerRef.current = offer;
  useEffect(() => {
    const take = () =>
      takeOpened()
        .then((files) => files.length && offerRef.current(files))
        .catch((e: unknown) => toast(e instanceof Error ? e.message : String(e), { tone: "error" }));
    void take();
    return onOpened(() => void take());
  }, [toast]);
  return dialog;
}

function PanelBody({ view, ctx }: { view: View; ctx: ShellCtx }) {
  const nav = useNav();
  switch (view.section) {
    case "notes":
      return (
        <NotesPanel
          space={ctx.space}
          role={ctx.role}
          currentId={view.pageId}
          onOpen={(id) => nav.go({ section: "notes", pageId: id })}
          onSwitchSpace={ctx.switchSpace}
        />
      );
    case "tasks":
      return <TasksPanel view={view} ctx={ctx} />;
    case "writing":
      return <WritingPanel view={view} ctx={ctx} />;
    case "documents":
      return <DocumentsPanel view={view} ctx={ctx} />;
    case "reading":
      return <ReadingPanel view={view} ctx={ctx} />;
    case "friends":
      return <FriendsPanel view={view} ctx={ctx} />;
    case "home":
      return <HomePanel ctx={ctx} />;
    default:
      return <div className="flex-1" />;
  }
}

/** One pane of the main area: a glass sheet holding a section's view. */
function Pane({ view, pane, ctx }: { view: View; pane: 0 | 1; ctx: ShellCtx }) {
  const nav = useNav();
  const split = !!nav.split;
  const focused = split && nav.focus === pane;
  return (
    <main
      className={`sheet relative min-w-0 flex-1 overflow-hidden rounded-[22px] transition-shadow ${focused ? "shadow-[0_0_0_2px_var(--accent-soft),0_30px_80px_-30px_var(--shadow)]" : ""}`}
      onMouseDownCapture={() => split && nav.focus !== pane && nav.setFocus(pane)}
    >
      {split && (
        <button
          onClick={() => (pane === 1 ? nav.setSplit(null) : (nav.go(nav.split!, { pane: 0, replace: true }), nav.setSplit(null)))}
          className="absolute top-2.5 right-3 z-30 grid h-8 w-8 place-items-center rounded-xl text-muted transition-colors hover:bg-hover hover:text-fg"
          title="Close this side (Ctrl Shift \)"
          aria-label="Close this side"
        >
          <Icon name="x" size={16} />
        </button>
      )}
      <PaneContent view={view} pane={pane} ctx={ctx} />
    </main>
  );
}

function PaneContent({ view, pane, ctx }: { view: View; pane: 0 | 1; ctx: ShellCtx }): ReactNode {
  const nav = useNav();
  const go = (v: View) => nav.go(v, { pane });
  switch (view.section) {
    case "home":
      return <Home ctx={ctx} />;
    case "calendar":
      return <CalendarView space={ctx.space} role={ctx.role} onOpenSettings={() => ctx.openSettings("calendar")} />;
    case "tasks":
      return <TasksView view={view} ctx={ctx} go={go} />;
    case "writing":
      return <WritingView view={view} ctx={ctx} go={go} pane={pane} />;
    case "documents":
      return <DocumentsView view={view} ctx={ctx} />;
    case "reading":
      return <ReadingView view={view} ctx={ctx} pane={pane} />;
    case "friends":
      return <FriendsView view={view} ctx={ctx} pane={pane} />;
    case "notes": {
      // Notes with no page picked yet opens the first one.
      const pageId = view.pageId ?? ctx.space.pages[0];
      return pageId ? (
        <>
          <ScenePage />
          <PageView key={pageId} pageId={pageId} onOpen={(id) => ctx.openPage(id, pane)} onSignIn={ctx.signIn} />
        </>
      ) : (
        <div className="grid h-full place-items-center text-muted">
          {ctx.role !== "viewer" && (
            <button className="flex items-center gap-2 rounded-xl px-3 py-2 hover:bg-hover" onClick={() => createPage(ctx.space, null).then((id) => go({ section: "notes", pageId: id }))}>
              <Icon name="plus" size={16} /> New page
            </button>
          )}
        </div>
      );
    }
  }
}
