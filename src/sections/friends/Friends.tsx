// Friends: a place just for the people you read and share with. The counters (books read with
// friends, and finished with them), invites to read, the books you're reading together with
// everyone's progress, and the friend list with requests.

import { useState } from "react";
import type { Channel, Friend, ReadingStats } from "@lumen/shared";
import { AccountError, activeMembers, memberOf } from "@lumen/shared/client";
import { lumen } from "../../db/client";
import { useAccount } from "../../data/hooks";
import { getBlock } from "../../data/workspace";
import { ScenePage } from "../../ambient/Scene";
import { Icon } from "../../components/Icon";
import { PanelHeading } from "../../components/Panels";
import { TextInput, useToast } from "../../components/ui";
import { Face, ReadTogether } from "../../components/friends/ReadTogether";
import { personHue, useChannels, useFriendList } from "../../components/friends/data";
import { useNav, type View } from "../../shell/nav";
import type { ShellCtx } from "../../shell/Shell";

type FriendsViewState = Extract<View, { section: "friends" }>;

/** Opens the book, fetching it first when it was only just shared. */
async function readBook(pageId: string, go: (v: View) => void) {
  if (!(await getBlock(pageId))) await lumen.connect().catch(() => {});
  go({ section: "reading", pageId });
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A line to go with the counters, a little warmer as they grow. */
function cheer(stats: ReadingStats) {
  if (!stats.together) return "Start a book with a friend from the reader's Read together button, and it counts here.";
  if (!stats.finished) return `${plural(stats.together, "book")} on the go with friends. The first one you both finish counts double here.`;
  if (stats.finished >= 10) return "That's a proper book club.";
  if (stats.finished >= 3) return "A reading habit, with company.";
  return "The first chapters of a reading circle.";
}

function Stacked({ channel }: { channel: Channel }) {
  const people = activeMembers(channel).slice(0, 4);
  return (
    <span className="flex -space-x-1.5">
      {people.map((m) => (
        <Face key={m.user.id} name={m.user.name} id={m.user.id} size={20} ring />
      ))}
    </span>
  );
}

export function FriendsPanel({ view }: { view: FriendsViewState; ctx: ShellCtx }) {
  const nav = useNav();
  const { user } = useAccount();
  const { channels, stats, invites, me } = useChannels();
  const [friends] = useFriendList();
  if (!user) return <div className="px-4 py-3 text-[13px] text-muted">Sign in to add friends and read together.</div>;
  const open = channels.filter((c) => !c.closed_at && memberOf(c, me)?.status === "joined");
  const accepted = (friends ?? []).filter((f) => f.status === "accepted");
  const asked = (friends ?? []).filter((f) => f.status === "incoming").length;
  const by = new Map(stats.friends.map((f) => [f.user.id, f]));
  return (
    <div className="flex min-h-0 flex-1 flex-col px-2.5 pb-2">
      <button
        onClick={() => nav.go({ section: "friends" })}
        className={`mt-1 flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors ${!view.channelId ? "bg-active text-fg" : "text-muted hover:bg-hover hover:text-fg"}`}
      >
        <Icon name="trophy" size={16} />
        <span className="flex-1">
          {stats.together} together · {stats.finished} finished
        </span>
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {invites.length > 0 && (
          <>
            <PanelHeading>Invites</PanelHeading>
            {invites.map((c) => (
              <button key={c.id} onClick={() => nav.go({ section: "friends", channelId: c.id })} className="flex h-8 w-full items-center gap-2 rounded-xl px-2 text-left text-muted hover:bg-hover hover:text-fg">
                <span className="h-2 w-2 flex-none rounded-full bg-accent" />
                <span className="flex-1 truncate">{c.title}</span>
              </button>
            ))}
          </>
        )}
        <PanelHeading>Reading together</PanelHeading>
        {!open.length && <div className="px-2 py-1 text-[12.5px] text-faint">Nothing yet. Open a book and tap Read together.</div>}
        {open.map((c) => (
          <button
            key={c.id}
            onClick={() => nav.go({ section: "friends", channelId: c.id })}
            className={`flex h-9 w-full items-center gap-2 rounded-xl px-2 text-left transition-colors ${view.channelId === c.id ? "bg-active text-fg" : "text-muted hover:bg-hover hover:text-fg"}`}
          >
            <span className="flex-1 truncate">{c.title}</span>
            <Stacked channel={c} />
          </button>
        ))}
        <PanelHeading>Friends{asked ? ` · ${asked} asked` : ""}</PanelHeading>
        {friends && !accepted.length && <div className="px-2 py-1 text-[12.5px] text-faint">Add friends by the email they use for Lumen.</div>}
        {accepted.map((f) => (
          <div key={f.id} className="flex h-8 items-center gap-2 rounded-xl px-2 text-muted">
            <Face name={f.user.name} id={f.user.id} size={20} />
            <span className="flex-1 truncate">{f.user.name}</span>
            {by.get(f.user.id) && <span className="text-[11.5px] text-faint tabular-nums">{plural(by.get(f.user.id)!.together, "book")}</span>}
          </div>
        ))}
      </div>
    </div>
  );
}

export function FriendsView({ view, ctx, pane }: { view: FriendsViewState; ctx: ShellCtx; pane: 0 | 1 }) {
  const nav = useNav();
  const { user } = useAccount();
  const go = (v: View) => nav.go(v, { pane });
  const { channels } = useChannels();
  if (!user)
    return (
      <>
        <ScenePage />
        <div className="scene-pad mx-auto max-w-[620px] px-10 pt-20">
          <h1 className="font-serif text-[34px] font-semibold tracking-tight">Friends</h1>
          <p className="mt-2 text-[14px] text-muted">Friends, books you read together and how far everyone is. You need an account for this.</p>
          <button onClick={ctx.signIn} className="mt-5 flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-[14px] font-medium text-accent-fg hover:brightness-110">
            <Icon name="log-in" size={16} /> Sign in or create an account
          </button>
        </div>
      </>
    );
  const channel = view.channelId ? channels.find((c) => c.id === view.channelId) : undefined;
  return (
    <>
      <ScenePage />
      <div className="h-full overflow-y-auto">
        {channel ? (
          <div className="scene-pad mx-auto max-w-[560px] px-10 pt-14 pb-24">
            <button onClick={() => go({ section: "friends" })} className="mb-4 flex items-center gap-1.5 text-[13px] text-muted hover:text-fg">
              <Icon name="arrow-left" size={15} /> Friends
            </button>
            <div className="glass rounded-[22px] p-5">
              <ReadTogether pageId={channel.page_id} title={channel.title} channelId={channel.id} onRead={() => void readBook(channel.page_id, go)} />
            </div>
          </div>
        ) : (
          <Overview go={go} />
        )}
      </div>
    </>
  );
}

function Overview({ go }: { go: (v: View) => void }) {
  const { channels, stats, invites, me } = useChannels();
  const reading = channels.filter((c) => !c.closed_at && memberOf(c, me)?.status === "joined");
  const past = channels.filter((c) => c.closed_at);
  const top = stats.friends[0];
  return (
    <div className="scene-pad mx-auto max-w-[860px] px-10 pt-14 pb-24">
      <div className="text-[13px] text-muted">Friends</div>
      <h1 className="font-serif text-[36px] leading-tight font-semibold tracking-tight">Your reading circle</h1>
      <p className="mt-1 max-w-[540px] text-[14px] text-muted">{cheer(stats)}</p>

      <div className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
        <Counter icon="book-open" value={stats.together} label={stats.together === 1 ? "book read together" : "books read together"} />
        <Counter icon="trophy" value={stats.finished} label="finished together" />
        <div className="glass rounded-[22px] p-4">
          <div className="flex items-center gap-1.5 text-[11.5px] font-medium tracking-[0.12em] text-faint uppercase">
            <Icon name="heart" size={13} /> Reading buddy
          </div>
          {top ? (
            <div className="mt-2 flex items-center gap-2.5">
              <Face name={top.user.name} id={top.user.id} size={34} />
              <div className="min-w-0">
                <div className="truncate text-[15px] font-medium">{top.user.name}</div>
                <div className="text-[12px] text-muted">
                  {plural(top.together, "book")} · {top.finished} finished
                </div>
              </div>
            </div>
          ) : (
            <div className="mt-2 text-[13px] text-muted">Whoever you read with most shows here.</div>
          )}
        </div>
      </div>

      {invites.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-2 text-[11.5px] font-medium tracking-[0.14em] text-faint uppercase">Invites to read</h2>
          <div className="grid gap-3">
            {invites.map((c) => (
              <div key={c.id} className="glass rounded-[22px] p-4">
                <ReadTogether pageId={c.page_id} title={c.title} channelId={c.id} onRead={() => void readBook(c.page_id, go)} />
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="mt-10">
        <h2 className="mb-2 text-[11.5px] font-medium tracking-[0.14em] text-faint uppercase">Reading together</h2>
        {!reading.length ? (
          <div className="glass flex items-center gap-4 rounded-[22px] p-5 text-[13.5px] text-muted">
            <Icon name="users" size={22} className="text-accent" />
            Open a book in Reading and tap Read together to invite friends. You'll see how far everyone is, and one theme for all of you.
          </div>
        ) : (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(250px,1fr))] gap-3">
            {reading.map((c) => (
              <ChannelCard key={c.id} channel={c} me={me} onOpen={() => go({ section: "friends", channelId: c.id })} onRead={() => void readBook(c.page_id, go)} />
            ))}
          </div>
        )}
      </section>

      <FriendList stats={stats} />

      {past.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-2 text-[11.5px] font-medium tracking-[0.14em] text-faint uppercase">Closed</h2>
          <div className="glass rounded-[22px] p-2">
            {past.map((c) => (
              <div key={c.id} className="flex items-center gap-3 rounded-xl px-3 py-2 text-[13px] text-muted">
                <Icon name="book-text" size={15} />
                <span className="flex-1 truncate">{c.title}</span>
                <Stacked channel={c} />
                {memberOf(c, me)?.finished_at && <Icon name="circle-check" size={15} className="text-accent" aria-label="You finished it" />}
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Counter({ icon, value, label }: { icon: "book-open" | "trophy"; value: number; label: string }) {
  return (
    <div className="glass rounded-[22px] p-4">
      <Icon name={icon} size={18} className="text-accent" />
      <div className="mt-1.5 font-serif text-[40px] leading-none font-semibold tabular-nums">{value}</div>
      <div className="mt-1 text-[12.5px] text-muted">{label}</div>
    </div>
  );
}

function ChannelCard({ channel, me, onOpen, onRead }: { channel: Channel; me: string | undefined; onOpen: () => void; onRead: () => void }) {
  const people = activeMembers(channel).filter((m) => m.status === "joined");
  return (
    <div className="glass group rounded-[22px] p-4">
      <button onClick={onOpen} className="block w-full text-left">
        <div className="truncate font-serif text-[16px] font-semibold">{channel.title}</div>
        <div className="mt-3 space-y-2">
          {people.map((m) => (
            <div key={m.user.id} className="flex items-center gap-2">
              <Face name={m.user.name} id={m.user.id} size={20} />
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-hover">
                <div className="h-full rounded-full" style={{ width: `${Math.max(3, Math.round(m.progress * 100))}%`, background: personHue(m.user.id) }} />
              </div>
              <span className="w-10 text-right text-[11px] text-muted tabular-nums">{m.finished_at ? "Done" : `${Math.round(m.progress * 100)}%`}</span>
            </div>
          ))}
        </div>
      </button>
      <div className="mt-3 flex items-center gap-2">
        <span className="flex-1 truncate text-[12px] text-faint">{channel.theme_from === me ? "Your theme" : `${channel.members.find((m) => m.user.id === channel.theme_from)?.user.name ?? "Their"}'s theme`}</span>
        <button onClick={onRead} className="flex items-center gap-1.5 rounded-xl bg-accent px-3 py-1.5 text-[12.5px] font-medium text-accent-fg hover:brightness-110">
          <Icon name="book-open" size={14} /> Read
        </button>
      </div>
    </div>
  );
}

function FriendList({ stats }: { stats: ReadingStats }) {
  const toast = useToast();
  const [friends, setFriends] = useFriendList();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const by = new Map(stats.friends.map((f) => [f.user.id, f]));

  const act = async (task: () => Promise<Friend[]>) => {
    setBusy(true);
    setError(undefined);
    try {
      setFriends(await task());
      return true;
    } catch (e) {
      setError(e instanceof AccountError ? e.message : String(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const groups: [string, Friend[]][] = [
    ["Asked you", friends?.filter((f) => f.status === "incoming") ?? []],
    ["Friends", friends?.filter((f) => f.status === "accepted") ?? []],
    ["Waiting for them", friends?.filter((f) => f.status === "outgoing") ?? []],
  ];

  return (
    <section className="mt-10">
      <h2 className="mb-2 text-[11.5px] font-medium tracking-[0.14em] text-faint uppercase">Friends</h2>
      <div className="glass rounded-[22px] p-4">
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const to = email.trim();
            if (await act(() => lumen.account.addFriend(to))) {
              toast(`Friend request sent to ${to}`, { icon: "user-plus" });
              setEmail("");
            }
          }}
        >
          <TextInput type="email" required placeholder="Their email address" value={email} onChange={(e) => setEmail(e.target.value)} />
          <button type="submit" disabled={busy || !email.trim()} className="flex flex-none items-center gap-2 rounded-xl bg-accent px-3.5 text-[13.5px] font-medium text-accent-fg hover:brightness-110 disabled:opacity-50">
            <Icon name="user-plus" size={16} /> Add friend
          </button>
        </form>
        {error && (
          <p className="mt-3 flex items-start gap-2 text-[13px] text-danger">
            <Icon name="triangle-alert" size={15} className="mt-0.5 flex-none" />
            {error}
          </p>
        )}
        {friends?.length === 0 && <div className="mt-4 text-[13px] text-muted">No friends yet. Add someone by the email they use for Lumen.</div>}
        {groups.map(([title, list]) =>
          list.length ? (
            <div key={title} className="mt-4">
              <div className="mb-1 text-[11px] font-medium tracking-[0.14em] text-faint uppercase">{title}</div>
              {list.map((f) => {
                const s = by.get(f.user.id);
                return (
                  <div key={f.id} className="group flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-hover">
                    <Face name={f.user.name} id={f.user.id} size={34} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[14px]">{f.user.name}</div>
                      <div className="truncate text-[12.5px] text-muted">
                        {f.status === "accepted" && s ? `${plural(s.together, "book")} together · ${s.finished} finished` : f.user.email}
                      </div>
                    </div>
                    {f.status === "incoming" && (
                      <button disabled={busy} onClick={() => void act(() => lumen.account.acceptFriend(f.id))} className="rounded-lg bg-accent px-3 py-1.5 text-[12.5px] font-medium text-accent-fg hover:brightness-110">
                        Accept
                      </button>
                    )}
                    <button
                      onClick={() => void act(() => lumen.account.removeFriend(f.id))}
                      className={`rounded-lg px-2.5 py-1 text-[12.5px] text-muted hover:bg-active hover:text-danger ${f.status === "accepted" ? "opacity-0 group-hover:opacity-100" : ""}`}
                    >
                      {f.status === "incoming" ? "Decline" : f.status === "outgoing" ? "Cancel" : "Remove"}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : null,
        )}
      </div>
    </section>
  );
}
