import { useEffect, useState } from "react";
import { sameData, type Modes } from "@lumen/shared/client";
import { lumen } from "../db/client";
import { account, onChange } from "./workspace";

/**
 * Runs `load` now and again after every write and whenever the account or its access changes.
 * A reload that comes back the same keeps the old value, so typing (a write every pause) doesn't
 * re-render the shell, the sidebar and every icon in it.
 */
export function useLive<T>(load: () => Promise<T>, deps: unknown[]): T | undefined {
  const [value, setValue] = useState<T>();
  useEffect(() => {
    let current = true;
    let queued: ReturnType<typeof setTimeout> | undefined;
    const now = () => load().then((v) => current && setValue((old) => (sameData(old, v) ? old : v)), console.error);
    // A burst of writes (typing, a sync pull) reloads once, not once per write.
    const run = () => {
      if (queued === undefined) queued = setTimeout(() => ((queued = undefined), now()), 60);
    };
    now();
    const offData = onChange(run);
    const offAccount = account.onChange(run);
    return () => {
      current = false;
      clearTimeout(queued);
      offData();
      offAccount();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}

/** What Lumen is used for (the first-run choice), kept current; null before it's answered. */
export function useModes(): Modes | null {
  const [modes, setModes] = useState(() => lumen.profile.modes());
  useEffect(() => lumen.profile.onChange(() => setModes(lumen.profile.modes())), []);
  return modes;
}

/** The signed-in account (or undefined), kept current. */
export function useAccount() {
  const [, render] = useState(0);
  useEffect(() => account.onChange(() => render((n) => n + 1)), []);
  return { user: account.current?.user, access: account.access, reminderDue: account.reminderDue(), available: account.available };
}

export function useColorScheme(): "light" | "dark" {
  const query = "(prefers-color-scheme: dark)";
  const [dark, setDark] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const on = () => setDark(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return dark ? "dark" : "light";
}
