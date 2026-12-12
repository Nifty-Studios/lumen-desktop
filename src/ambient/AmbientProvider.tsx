// Owns everything the living sky needs: settings, the current time, the weather and the
// location, and turns them into a SkyState and theme colors (applied as CSS variables).

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { computeSky, themeFor, type LumenSettings, type SavedLocation, type SceneId, type ShufflePick, type SkyState, type ThemeTokens, type Weather } from "@lumen/shared/ambient";
import { sceneOf } from "@lumen/shared/scenes";
import type { ChannelLook } from "@lumen/shared";
import { CELEBRATIONS, type ActiveCelebration, type CelebrationId } from "@lumen/shared/calendar";
import { lumen } from "../db/client";
import { bestLocation, deviceLocation } from "../lib/location";
import { ambientSound } from "../lib/sound";

interface Ambient {
  settings: LumenSettings;
  update: (patch: Partial<LumenSettings>) => Promise<void>;
  sky: SkyState;
  theme: ThemeTokens;
  weather: Weather | undefined;
  /** Asks the device for its location and saves it. Throws if location is unavailable. */
  locateDevice: () => Promise<SavedLocation>;
  setLocation: (loc: SavedLocation) => Promise<void>;
  refreshWeather: () => Promise<void>;
  /** Today's special day (or the one being previewed), if any. */
  celebration: ActiveCelebration | undefined;
  /** Shows a celebration for a while (Settings), or stops the preview with null. */
  preview: (id: CelebrationId | null) => void;
  /** The theme on screen: the chosen one, or the shuffle's pick while it runs. */
  scene: SceneId | null;
  /** The shuffle's pairing now (null when it's off). */
  shuffle: ShufflePick | null;
  /**
   * A friend's theme shown instead of this person's own, while they read a book in a reading
   * channel that follows it (the reader sets it and clears it on the way out).
   */
  borrowed: ChannelLook | null;
  borrow: (look: ChannelLook | null) => void;
  /** This person's own theme now, borrowed or not: what their device shares with a channel. */
  own: { scene: SceneId | null; envWeather: string; envTime: string; shuffle: boolean };
}

const AmbientContext = createContext<Ambient | null>(null);

export const useAmbient = () => {
  const ctx = useContext(AmbientContext);
  if (!ctx) throw new Error("useAmbient outside AmbientProvider");
  return ctx;
};

function useSystemDark() {
  const query = "(prefers-color-scheme: dark)";
  const [dark, setDark] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const on = () => setDark(m.matches);
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return dark;
}

/** Re-renders at the start of every minute. */
function useMinute() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    let timer: number;
    const tick = () => {
      setNow(Date.now());
      timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    };
    timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    return () => window.clearTimeout(timer);
  }, []);
  return now;
}

const VARS: [keyof ThemeTokens, string][] = [
  ["skyTop", "--sky-top"],
  ["skyMid", "--sky-mid"],
  ["skyBottom", "--sky-bottom"],
  ["glass", "--glass"],
  ["surface", "--surface"],
  ["solid", "--solid"],
  ["text", "--text"],
  ["muted", "--muted"],
  ["faint", "--faint"],
  ["border", "--border"],
  ["hover", "--hover"],
  ["active", "--active"],
  ["accent", "--accent"],
  ["accentSoft", "--accent-soft"],
  ["accentText", "--accent-text"],
  ["selection", "--selection"],
  ["shadow", "--shadow"],
  ["scrim", "--scrim"],
  ["danger", "--danger"],
];

export function AmbientProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(lumen.getSettings);
  const [weather, setWeather] = useState<Weather>();
  const now = useMinute();
  const systemDark = useSystemDark();
  const dark = settings.theme === "dark" || (settings.theme === "system" && systemDark);

  useEffect(() => lumen.onSettings(setSettings), []);

  const update = useCallback(async (patch: Partial<LumenSettings>) => {
    await lumen.updateSettings(patch);
  }, []);

  const refreshWeather = useCallback(async () => {
    const w = await lumen.refreshWeather({ force: true });
    setWeather(w);
  }, []);

  const setLocation = useCallback(async (loc: SavedLocation) => {
    await lumen.updateSettings({ location: loc });
    setWeather(await lumen.refreshWeather({ force: true }));
  }, []);

  const locateDevice = useCallback(async () => {
    const loc = await deviceLocation();
    await setLocation(loc);
    return loc;
  }, [setLocation]);

  // First run: find out where we are (device, else the timezone's city).
  useEffect(() => {
    if (lumen.getSettings().location) return;
    bestLocation().then((loc) => loc && setLocation(loc), console.error);
  }, [setLocation]);

  // Weather: the cached reading right away, then fresh every 15 minutes and on focus.
  useEffect(() => {
    let alive = true;
    lumen.cachedWeather().then((w) => alive && w && setWeather((cur) => cur ?? w));
    const refresh = () => lumen.refreshWeather().then((w) => alive && w && setWeather(w), console.error);
    refresh();
    const timer = window.setInterval(refresh, 15 * 60_000);
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [settings.location, settings.liveWeather]);

  // The special day: checked every minute and whenever events, settings or the birthday change.
  const [today, setToday] = useState<ActiveCelebration>();
  const [previewing, setPreviewing] = useState<CelebrationId | null>(null);
  useEffect(() => {
    let alive = true;
    const check = () => lumen.calendar.celebration().then((c) => alive && setToday((cur) => (cur?.event.id === c?.event.id && cur?.greeting === c?.greeting ? cur : c)), console.error);
    check();
    // Writes come every pause while typing; a new event or birthday can wait a few seconds.
    let queued: ReturnType<typeof setTimeout> | undefined;
    const offData = lumen.onChange(() => {
      clearTimeout(queued);
      queued = setTimeout(check, 3000);
    });
    const offProfile = lumen.profile.onChange(check);
    return () => {
      alive = false;
      clearTimeout(queued);
      offData();
      offProfile();
    };
  }, [now, settings.celebrations, settings.holidays]);
  useEffect(() => {
    if (!previewing) return;
    const t = window.setTimeout(() => setPreviewing(null), 20_000);
    return () => window.clearTimeout(t);
  }, [previewing]);
  const celebration = useMemo<ActiveCelebration | undefined>(
    () => (previewing ? { celebration: CELEBRATIONS[previewing], greeting: CELEBRATIONS[previewing].name, event: { id: "preview" } as ActiveCelebration["event"] } : today),
    [previewing, today],
  );

  // Shuffle (a theme option): its pairing replaces the theme and the weather while it runs.
  const [shuffle, setShuffle] = useState<ShufflePick | null>(lumen.shuffle.current);
  useEffect(() => {
    setShuffle(lumen.shuffle.current());
    return lumen.shuffle.onChange(setShuffle);
  }, []);
  const ownScene = shuffle ? shuffle.scene : settings.scene;
  const ownWeather = shuffle ? shuffle.weather : settings.envWeather;
  const [borrowed, borrow] = useState<ChannelLook | null>(null);
  const scene = borrowed ? ((borrowed.scene && sceneOf(borrowed.scene as SceneId) ? borrowed.scene : null) as SceneId | null) : ownScene;
  const envWeather = (borrowed ? borrowed.weather : ownWeather) as LumenSettings["envWeather"];
  const envTime = (borrowed ? borrowed.time : settings.envTime) as LumenSettings["envTime"];
  const own = useMemo(
    () => ({ scene: ownScene, envWeather: ownWeather, envTime: settings.envTime, shuffle: !!shuffle }),
    [ownScene, ownWeather, settings.envTime, shuffle],
  );

  const sky = useMemo(
    () =>
      computeSky({
        now,
        location: settings.location,
        weather: settings.liveWeather ? weather : null,
        envTime,
        envWeather,
      }),
    [now, settings.location, settings.liveWeather, envTime, envWeather, weather],
  );
  const theme = useMemo(
    () => themeFor(sky, dark, settings.accent, celebration?.celebration, sceneOf(scene)),
    [sky, dark, settings.accent, celebration, scene],
  );

  // The colors glide (index.css transitions the registered variables) only when something other
  // than the clock changed them: a theme, mood, light or dark, the weather. The minute-by-minute
  // drift of the sky is too small to see, and a transition of those inherited variables restyles
  // the whole window on every frame for its 2.4 s, which made typing and clicks stutter once a minute.
  const glideKey = JSON.stringify([dark, settings.accent, scene, envTime, envWeather, settings.liveWeather, celebration?.celebration.id, sky.precip, sky.storm]);
  const lastGlideKey = useRef(glideKey);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.style.transition = glideKey === lastGlideKey.current ? "none" : "";
    lastGlideKey.current = glideKey;
    for (const [key, name] of VARS) root.style.setProperty(name, String(theme[key]));
    root.style.setProperty("--cloud-light", sky.cloudLight);
    root.style.setProperty("--cloud-shade", sky.cloudShade);
    root.style.setProperty("--sun-color", sky.sun.color);
    root.style.colorScheme = theme.dark ? "dark" : "light";
    root.dataset.theme = theme.dark ? "dark" : "light";
    root.dataset.motion = settings.motion;
    if (celebration) root.dataset.celebration = celebration.celebration.id;
    else delete root.dataset.celebration;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theme, sky, settings.motion, celebration]);

  // Ambient sound follows the weather on screen.
  useEffect(() => {
    if (!settings.sound) {
      ambientSound.stop();
      return;
    }
    ambientSound.start();
    const rain = sky.precip === "rain" ? sky.intensity : sky.precip === "drizzle" ? sky.intensity * 0.5 : 0;
    ambientSound.set({ rain, wind: sky.wind + (sky.precip === "snow" ? 0.15 : 0) });
  }, [settings.sound, sky.precip, sky.intensity, sky.wind]);

  const value = useMemo(
    () => ({ settings, update, sky, theme, weather, locateDevice, setLocation, refreshWeather, celebration, preview: setPreviewing, scene, shuffle, borrowed, borrow, own }),
    [settings, update, sky, theme, weather, locateDevice, setLocation, refreshWeather, celebration, scene, shuffle, borrowed, own],
  );
  return <AmbientContext.Provider value={value}>{children}</AmbientContext.Provider>;
}
