// The narrow glass strip on the left: the sections the person ticked, then search, the inbox
// and settings. Hovering an icon names it; the active section has a soft fill.

import { useState, type ReactNode } from "react";
import type { IconName } from "@lumen/shared/icons";
import { LEGACY_MODES, modeOn } from "@lumen/shared/client";
import { lumen } from "../db/client";
import { useAccount, useModes } from "../data/hooks";
import { Icon } from "../components/Icon";
import { InboxList, useInbox } from "../components/Inbox";
import { Popover } from "../components/ui";
import { useNav, type Section } from "./nav";

export const SECTION_INFO: Record<Section, { icon: IconName; label: string; key: string }> = {
  home: { icon: "house", label: "Home", key: "1" },
  tasks: { icon: "circle-check-big", label: "Tasks", key: "2" },
  notes: { icon: "notebook-pen", label: "Notes", key: "3" },
  documents: { icon: "file-text", label: "Documents", key: "6" },
  reading: { icon: "library", label: "Reading", key: "7" },
  writing: { icon: "feather", label: "Writing", key: "4" },
  calendar: { icon: "calendar-days", label: "Calendar", key: "5" },
  friends: { icon: "users", label: "Friends", key: "8" },
};

/** Sections to show, in rail order: Home, Calendar and Friends always, the rest as ticked. */
export function useSections(): Section[] {
  const modes = useModes();
  const m = modes ?? LEGACY_MODES;
  // Answers from before 2.3: Documents come with Notes or Writing, Reading is on (modeOn).
  return (["home", "tasks", "notes", "documents", "reading", "writing", "calendar", "friends"] as Section[]).filter(
    (s) => s === "home" || s === "calendar" || s === "friends" || modeOn(m, s),
  );
}

interface Props {
  onSearch: () => void;
  onSettings: () => void;
  onOpenPage: (id: string) => void;
  onSwitchSpace: (id: string) => void;
  onFriends: (channelId?: string) => void;
  panelOpen: boolean;
  onTogglePanel: () => void;
}

export function Rail({ onSearch, onSettings, onOpenPage, onSwitchSpace, onFriends, panelOpen, onTogglePanel }: Props) {
  const nav = useNav();
  const sections = useSections();
  const active = (nav.focus === 1 && nav.split ? nav.split : nav.view).section;
  const open = (s: Section) => nav.go(nav.last[s] ?? defaultView(s));
  return (
    <nav className="glass rail flex w-[60px] shrink-0 flex-col items-center gap-1 rounded-[22px] py-3 select-none" aria-label="Sections">
      {sections.map((s) => (
        <RailButton key={s} icon={SECTION_INFO[s].icon} label={`${SECTION_INFO[s].label}  (Ctrl ${SECTION_INFO[s].key})`} active={active === s} onClick={() => open(s)} />
      ))}
      <span className="flex-1" />
      <RailButton icon="search" label="Search  (Ctrl K)" onClick={onSearch} />
      <InboxRailButton onOpen={onOpenPage} onSwitchSpace={onSwitchSpace} onFriends={onFriends} />
      <RailButton icon="settings" label="Settings  (Ctrl ,)" onClick={onSettings} />
      <RailButton icon="panel-left" label={`${panelOpen ? "Hide" : "Show"} side panel  (Ctrl \\)`} onClick={onTogglePanel} />
    </nav>
  );
}

export function defaultView(s: Section) {
  switch (s) {
    case "notes":
      return { section: "notes" as const, pageId: null };
    case "tasks":
      return { section: "tasks" as const, list: "today" };
    case "writing":
      return { section: "writing" as const };
    case "documents":
      return { section: "documents" as const };
    case "reading":
      return { section: "reading" as const };
    case "friends":
      return { section: "friends" as const };
    default:
      return { section: s } as { section: "home" } | { section: "calendar" };
  }
}

function RailButton({ icon, label, active, onClick, badge }: { icon: IconName; label: string; active?: boolean; onClick: (el: HTMLElement) => void; badge?: ReactNode }) {
  return (
    <button
      onClick={(e) => onClick(e.currentTarget)}
      title={label}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={`relative grid h-10 w-10 place-items-center rounded-2xl transition-all duration-200 ${
        active ? "bg-accent-soft text-accent shadow-[0_6px_18px_-10px_var(--shadow)]" : "text-muted hover:bg-hover hover:text-fg"
      }`}
    >
      <Icon name={icon} size={19} />
      {badge}
    </button>
  );
}

function InboxRailButton(props: { onOpen: (id: string) => void; onSwitchSpace: (id: string) => void; onFriends: (channelId?: string) => void }) {
  const { user } = useAccount();
  const { unread } = useInbox();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  if (!user) return null;
  return (
    <>
      <RailButton
        icon="bell"
        label="Notifications"
        onClick={(el) => {
          setAnchor(anchor ? null : el);
          void lumen.refreshInbox();
        }}
        badge={
          unread > 0 && (
            <span className="absolute -top-0.5 -right-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[10.5px] font-semibold text-accent-fg">{unread}</span>
          )
        }
      />
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={340}>
          <InboxList {...props} onDone={() => setAnchor(null)} />
        </Popover>
      )}
    </>
  );
}
