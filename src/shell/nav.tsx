// Where the person is in Lumen: one `View` per pane (the main one, and a second when the
// window is split), with back/forward history like a browser.

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

export type Section = "home" | "tasks" | "notes" | "documents" | "reading" | "writing" | "calendar" | "friends";

/** Smart task lists (the rest are list ids). */
export type TaskFilter = "today" | "upcoming" | "inbox" | "notes" | "done" | "all";

export type WritingMode = "document" | "scrivenings" | "corkboard" | "outliner";

export type View =
  | { section: "home" }
  | { section: "notes"; pageId: string | null }
  | { section: "tasks"; list: TaskFilter | string; tag?: string | undefined }
  | { section: "writing"; projectId?: string | undefined; docId?: string | undefined; mode?: WritingMode | undefined }
  | { section: "calendar" }
  | { section: "documents"; docId?: string | undefined }
  | { section: "reading"; pageId?: string | undefined }
  | { section: "friends"; channelId?: string | undefined };

export const sameView = (a: View, b: View) => JSON.stringify(a) === JSON.stringify(b);

interface Nav {
  view: View;
  /** The second pane, when split. */
  split: View | null;
  /** Which pane gets the next `go` (0 main, 1 split). */
  focus: 0 | 1;
  go: (v: View, opts?: { pane?: 0 | 1; replace?: boolean }) => void;
  back: () => void;
  forward: () => void;
  canBack: boolean;
  canForward: boolean;
  setSplit: (v: View | null) => void;
  setFocus: (pane: 0 | 1) => void;
  /** The last view opened in each section, to come back to. */
  last: Partial<Record<Section, View>>;
}

const NavContext = createContext<Nav | null>(null);

export function useNav(): Nav {
  const nav = useContext(NavContext);
  if (!nav) throw new Error("useNav outside NavProvider");
  return nav;
}

export function NavProvider({ initial, children }: { initial: View; children: ReactNode }) {
  const [state, setState] = useState<{ past: View[]; view: View; future: View[] }>({ past: [], view: initial, future: [] });
  const [split, setSplitState] = useState<View | null>(null);
  const [focus, setFocus] = useState<0 | 1>(0);
  const [last, setLast] = useState<Partial<Record<Section, View>>>({ [initial.section]: initial });

  const go = useCallback(
    (v: View, opts: { pane?: 0 | 1; replace?: boolean } = {}) => {
      setLast((l) => ({ ...l, [v.section]: v }));
      if ((opts.pane ?? focus) === 1 && split) {
        setSplitState(v);
        return;
      }
      setState((s) => {
        if (sameView(s.view, v)) return s;
        if (opts.replace) return { ...s, view: v };
        return { past: [...s.past.slice(-49), s.view], view: v, future: [] };
      });
    },
    [focus, split],
  );

  const back = useCallback(() => setState((s) => (s.past.length ? { past: s.past.slice(0, -1), view: s.past[s.past.length - 1]!, future: [s.view, ...s.future] } : s)), []);
  const forward = useCallback(() => setState((s) => (s.future.length ? { past: [...s.past, s.view], view: s.future[0]!, future: s.future.slice(1) } : s)), []);

  const value = useMemo<Nav>(
    () => ({
      view: state.view,
      split,
      focus: split ? focus : 0,
      go,
      back,
      forward,
      canBack: state.past.length > 0,
      canForward: state.future.length > 0,
      setSplit: (v) => {
        setSplitState(v);
        setFocus(v ? 1 : 0);
      },
      setFocus,
      last,
    }),
    [state, split, focus, go, back, forward, last],
  );
  // Dev builds: tests drive navigation from the DevTools protocol.
  if (import.meta.env.DEV) (window as unknown as { __nav?: Nav }).__nav = value;
  return <NavContext.Provider value={value}>{children}</NavContext.Provider>;
}
