// Friends and reading channels for the desktop: the friend list (fetched, refreshed when the
// server says it changed) and the channels (kept by lumen.channels, offline too).

import { useEffect, useState } from "react";
import type { Friend } from "@lumen/shared";
import { lumen } from "../../db/client";
import { useAccount } from "../../data/hooks";

export function useFriendList() {
  const { user } = useAccount();
  const [friends, setFriends] = useState<Friend[] | null>(null);
  useEffect(() => {
    if (!user) return setFriends(null);
    let alive = true;
    const load = () =>
      lumen.account
        .friends()
        .then((f) => alive && setFriends(f))
        .catch(() => alive && setFriends((had) => had ?? []));
    load();
    const off = lumen.onFriendsChanged(load);
    return () => {
      alive = false;
      off();
    };
  }, [user]);
  return [friends, setFriends] as const;
}

export function useChannels() {
  const { user } = useAccount();
  const [, render] = useState(0);
  useEffect(() => {
    const off = lumen.channels.onChange(() => render((n) => n + 1));
    if (user) void lumen.channels.refresh();
    return off;
  }, [user]);
  return { channels: lumen.channels.list, stats: lumen.channels.stats, invites: lumen.channels.invites(), me: user?.id };
}

export const initial = (name: string) => name.trim()[0]?.toUpperCase() ?? "?";

/** A soft colour per person, so faces are told apart on the progress bar. */
export function personHue(id: string) {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return `hsl(${h} 62% 58%)`;
}
