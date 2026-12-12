// Reading a book with friends: start a channel from the reader, answer an invite, see where
// everyone is, invite more friends, and choose whose theme the channel shows. The same panel
// sits in the reader's "Read together" popover and on a channel's page in Friends.

import { useState } from "react";
import type { Channel, ChannelMember } from "@lumen/shared";
import { activeMembers, memberOf } from "@lumen/shared/client";
import { AccountError } from "@lumen/shared/client";
import { sceneOf } from "@lumen/shared/scenes";
import { lumen } from "../../db/client";
import { useAccount } from "../../data/hooks";
import { Icon } from "../Icon";
import { useToast } from "../ui";
import { initial, personHue, useChannels, useFriendList } from "./data";

export function Face({ name, id, size = 28, ring }: { name: string; id: string; size?: number; ring?: boolean }) {
  return (
    <span
      className="grid flex-none place-items-center rounded-full font-semibold text-white"
      style={{ width: size, height: size, fontSize: size * 0.44, background: personHue(id), boxShadow: ring ? "0 0 0 2px var(--solid, var(--surface))" : undefined }}
      aria-hidden
    >
      {initial(name)}
    </span>
  );
}

/** Ticks friends to invite: one tap each. */
function FriendPicker({ exclude, picked, onPick }: { exclude: Set<string>; picked: Set<string>; onPick: (next: Set<string>) => void }) {
  const [friends] = useFriendList();
  const list = (friends ?? []).filter((f) => f.status === "accepted" && !exclude.has(f.user.id));
  if (!friends) return <div className="py-2 text-[12.5px] text-muted">Loading your friends…</div>;
  if (!list.length)
    return (
      <div className="rounded-xl bg-hover px-3 py-2.5 text-[12.5px] text-muted">
        {friends.some((f) => f.status === "accepted") ? "All your friends are in already." : "Add friends in the Friends section first (on the left), then invite them here."}
      </div>
    );
  return (
    <div className="flex flex-wrap gap-1.5">
      {list.map((f) => {
        const on = picked.has(f.user.id);
        return (
          <button
            key={f.id}
            onClick={() => {
              const next = new Set(picked);
              if (on) next.delete(f.user.id);
              else next.add(f.user.id);
              onPick(next);
            }}
            className={`flex items-center gap-1.5 rounded-full py-1 pr-3 pl-1 text-[12.5px] transition-colors ${on ? "bg-accent text-accent-fg" : "bg-hover hover:bg-active"}`}
            aria-pressed={on}
          >
            <Face name={f.user.name} id={f.user.id} size={22} />
            {f.user.name}
            {on && <Icon name="check" size={13} />}
          </button>
        );
      })}
    </div>
  );
}

function useAct() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const act = async (task: () => Promise<unknown>, done?: string) => {
    setBusy(true);
    try {
      await task();
      if (done) toast(done, { icon: "users" });
      return true;
    } catch (e) {
      toast(e instanceof AccountError ? e.message : String(e).replace(/^Error: /, ""), { tone: "error" });
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, act };
}

const Label = ({ children }: { children: React.ReactNode }) => <div className="mt-4 mb-1.5 text-[11px] font-medium tracking-[0.14em] text-faint uppercase first:mt-0">{children}</div>;

function MemberLine({ m, channel, me }: { m: ChannelMember; channel: Channel; me?: string | undefined }) {
  const pct = Math.round(m.progress * 100);
  const starter = m.user.id === channel.owner_id;
  const themed = m.user.id === channel.theme_from;
  return (
    <div className="flex items-center gap-2.5 py-1.5">
      <Face name={m.user.name} id={m.user.id} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[13px]">
          <span className="truncate">{m.user.id === me ? "You" : m.user.name}</span>
          {starter && <Icon name="crown" size={12} className="flex-none text-accent" aria-label="Started it" />}
          {themed && <Icon name="palette" size={12} className="flex-none text-accent" aria-label="Their theme" />}
        </div>
        {m.status === "invited" ? (
          <div className="text-[11.5px] text-faint">Invited</div>
        ) : (
          <div className="mt-1 flex items-center gap-2">
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-hover">
              <div className="h-full rounded-full" style={{ width: `${Math.max(3, pct)}%`, background: personHue(m.user.id) }} />
            </div>
            <span className="w-24 truncate text-right text-[11px] text-muted tabular-nums">{m.finished_at ? "Finished" : m.position ?? `${pct}%`}</span>
          </div>
        )}
      </div>
    </div>
  );
}

/** The theme part: whose theme everyone sees, following it or not, suggesting yours. */
function ThemeChoice({ channel, me }: { channel: Channel; me: string }) {
  const { busy, act } = useAct();
  const own = memberOf(channel, me)!;
  const owner = channel.owner_id === me;
  const sharer = channel.members.find((m) => m.user.id === channel.theme_from);
  const sceneName = channel.look ? (channel.look.scene ? sceneOf(channel.look.scene as never)?.name ?? "A theme" : "Just the sky") : null;
  const suggestions = owner ? activeMembers(channel).filter((m) => m.suggested && m.status === "joined" && m.user.id !== me) : [];

  return (
    <>
      <Label>Theme</Label>
      {channel.theme_from === me ? (
        <div className="rounded-xl bg-accent-soft px-3 py-2.5 text-[12.5px]">
          <div className="flex items-center gap-1.5 font-medium text-accent">
            <Icon name="palette" size={14} /> Everyone sees your theme
          </div>
          <div className="mt-0.5 text-muted">
            While they read this book here, friends who follow it see your theme and weather, Shuffle included.
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-hover px-3 py-2.5 text-[12.5px]">
          <div className="font-medium">
            {sharer ? `${sharer.user.name}'s theme` : "The starter's theme"}
            {sceneName && <span className="font-normal text-muted"> · {sceneName}{channel.look?.shuffle ? ", shuffling" : ""}</span>}
          </div>
          <div className="mt-2 flex gap-1.5">
            <button
              disabled={busy}
              onClick={() => void act(() => lumen.channels.follow(channel.id, true))}
              className={`rounded-lg px-2.5 py-1 text-[12px] ${own.follow ? "bg-accent text-accent-fg" : "bg-surface hover:bg-active"}`}
            >
              Use theirs
            </button>
            <button
              disabled={busy}
              onClick={() => void act(() => lumen.channels.follow(channel.id, false))}
              className={`rounded-lg px-2.5 py-1 text-[12px] ${!own.follow ? "bg-accent text-accent-fg" : "bg-surface hover:bg-active"}`}
            >
              Keep mine
            </button>
          </div>
        </div>
      )}

      {!owner && channel.theme_from !== me && (
        <button
          disabled={busy}
          onClick={() => void act(() => lumen.channels.suggest(channel.id, !own.suggested), own.suggested ? undefined : "Suggestion sent. It's theirs to approve.")}
          className="mt-2 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[12.5px] hover:bg-hover"
        >
          <Icon name={own.suggested ? "x" : "sparkles"} size={14} className="text-accent" />
          {own.suggested ? "Take back your suggestion" : "Suggest everyone uses your theme"}
        </button>
      )}
      {owner && channel.theme_from !== me && (
        <button
          disabled={busy}
          onClick={() => void act(() => lumen.channels.useThemeOf(channel.id, me))}
          className="mt-2 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-[12.5px] hover:bg-hover"
        >
          <Icon name="rotate-ccw" size={14} className="text-accent" /> Share my theme again
        </button>
      )}
      {suggestions.map((m) => (
        <div key={m.user.id} className="mt-2 flex items-center gap-2 rounded-xl bg-hover px-3 py-2">
          <Face name={m.user.name} id={m.user.id} size={22} />
          <span className="flex-1 text-[12.5px]">{m.user.name} suggests their theme</span>
          <button
            disabled={busy}
            onClick={() => void act(() => lumen.channels.useThemeOf(channel.id, m.user.id), `Everyone sees ${m.user.name}'s theme now`)}
            className="rounded-lg bg-accent px-2.5 py-1 text-[12px] font-medium text-accent-fg hover:brightness-110"
          >
            Approve
          </button>
        </div>
      ))}
    </>
  );
}

/**
 * Everything about reading this book together. `onRead` (on the Friends page) opens the book;
 * in the reader the book is already open.
 */
export function ReadTogether({ pageId, title, channelId, onRead }: { pageId: string; title: string; channelId?: string; onRead?: () => void }) {
  const { user } = useAccount();
  const { channels, me } = useChannels();
  const { busy, act } = useAct();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [inviting, setInviting] = useState(false);
  const channel = channelId ? channels.find((c) => c.id === channelId) : lumen.channels.forPage(pageId);

  if (!user || !me)
    return (
      <div className="px-1 py-1 text-[13px] text-muted">
        <div className="mb-1 font-serif text-[16px] font-semibold text-fg">Read together</div>
        Sign in to read this with friends: you'll see each other's progress, and one theme for everyone.
      </div>
    );

  if (!channel)
    return (
      <div className="px-1">
        <div className="font-serif text-[16px] font-semibold">Read together</div>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
          Invite friends to read “{title}” with you. Everyone sees how far the others are, and while they read it here they see your theme.
        </p>
        <Label>Who's reading</Label>
        <FriendPicker exclude={new Set()} picked={picked} onPick={setPicked} />
        <button
          disabled={busy || !picked.size}
          onClick={() => void act(() => lumen.channels.start(pageId, title, [...picked]), "Invites sent").then((ok) => ok && setPicked(new Set()))}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-accent py-2 text-[13px] font-medium text-accent-fg hover:brightness-110 disabled:opacity-50"
        >
          <Icon name="users" size={15} /> Start reading together
        </button>
      </div>
    );

  const own = memberOf(channel, me);
  const owner = channel.owner_id === me;
  const people = activeMembers(channel);
  const starter = channel.members.find((m) => m.user.id === channel.owner_id);

  if (channel.closed_at)
    return (
      <div className="px-1 text-[13px] text-muted">
        <div className="mb-1 font-serif text-[16px] font-semibold text-fg">{channel.title}</div>
        {starter?.user.name ?? "The starter"} closed this reading channel.
      </div>
    );

  if (own?.status === "invited")
    return (
      <div className="px-1">
        <div className="font-serif text-[16px] font-semibold">{channel.title}</div>
        <p className="mt-1 text-[12.5px] text-muted">{starter?.user.name ?? "A friend"} invited you to read it together.</p>
        <div className="mt-2">
          {people.map((m) => (
            <MemberLine key={m.user.id} m={m} channel={channel} me={me} />
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <button
            disabled={busy}
            onClick={() => void act(() => lumen.channels.join(channel.id)).then((ok) => ok && onRead?.())}
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-accent py-2 text-[13px] font-medium text-accent-fg hover:brightness-110"
          >
            <Icon name="book-open" size={15} /> Join and read
          </button>
          <button disabled={busy} onClick={() => void act(() => lumen.channels.leave(channel.id))} className="rounded-xl px-3 text-[13px] text-muted hover:bg-hover hover:text-fg">
            Decline
          </button>
        </div>
      </div>
    );

  const inIt = new Set(people.map((m) => m.user.id));
  return (
    <div className="px-1">
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 truncate font-serif text-[16px] font-semibold">{channel.title}</div>
        {onRead && (
          <button onClick={onRead} className="flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-[12.5px] font-medium text-accent-fg hover:brightness-110">
            <Icon name="book-open" size={14} /> Read
          </button>
        )}
      </div>
      <Label>Readers</Label>
      {people.map((m) => (
        <MemberLine key={m.user.id} m={m} channel={channel} me={me} />
      ))}
      {!inviting ? (
        <button onClick={() => setInviting(true)} className="mt-1 flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-[12.5px] text-accent hover:bg-hover">
          <Icon name="user-plus" size={14} /> Invite more friends
        </button>
      ) : (
        <div className="mt-2 rounded-xl bg-hover/60 p-2.5">
          <FriendPicker exclude={inIt} picked={picked} onPick={setPicked} />
          <div className="mt-2 flex gap-1.5">
            <button
              disabled={busy || !picked.size}
              onClick={() =>
                void act(() => lumen.channels.invite(channel.id, [...picked]), "Invites sent").then((ok) => {
                  if (ok) {
                    setPicked(new Set());
                    setInviting(false);
                  }
                })
              }
              className="rounded-lg bg-accent px-3 py-1.5 text-[12px] font-medium text-accent-fg disabled:opacity-50"
            >
              Invite
            </button>
            <button onClick={() => (setInviting(false), setPicked(new Set()))} className="rounded-lg px-3 py-1.5 text-[12px] text-muted hover:bg-active">
              Cancel
            </button>
          </div>
        </div>
      )}
      <ThemeChoice channel={channel} me={me} />
      <button
        disabled={busy}
        onClick={() => void act(() => lumen.channels.leave(channel.id))}
        className="mt-4 w-full rounded-xl px-3 py-2 text-left text-[12.5px] text-muted hover:bg-hover hover:text-danger"
      >
        {owner ? "Close the channel for everyone" : "Leave the channel"}
      </button>
    </div>
  );
}
