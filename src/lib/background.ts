// Lumen in the background (src-tauri/src/background.rs): closing the window hides it to the
// tray so notices still arrive as Windows notifications, and Lumen can start with the
// computer, hidden. Both are this device's choice, kept in localStorage, and on by default:
// notifications that only work while the window is open were the complaint.

import { invoke } from "@tauri-apps/api/core";

const KEY = "lumen.background";
const IS_WEB = import.meta.env.MODE === "web";

export interface BackgroundPrefs {
  /** Closing the window keeps Lumen running in the tray. */
  keep: boolean;
  /** Lumen starts with the computer (hidden in the tray). */
  atLogin: boolean;
}

/** The browser version has no tray: these settings don't apply there. */
export const backgroundAvailable = !IS_WEB;

export function backgroundPrefs(): BackgroundPrefs {
  try {
    return { keep: true, atLogin: true, ...(JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<BackgroundPrefs>) };
  } catch {
    return { keep: true, atLogin: true };
  }
}

/** Tells the app shell (and Windows' startup list) what this device wants. */
export async function applyBackground(prefs = backgroundPrefs()): Promise<void> {
  if (IS_WEB) return;
  try {
    await invoke("set_background", { keep: prefs.keep, atLogin: prefs.atLogin });
  } catch (e) {
    console.warn("Couldn't apply the background setting", e);
  }
}

export async function setBackgroundPrefs(patch: Partial<BackgroundPrefs>): Promise<BackgroundPrefs> {
  const next = { ...backgroundPrefs(), ...patch };
  localStorage.setItem(KEY, JSON.stringify(next));
  await applyBackground(next);
  return next;
}

/** Quits for real (closing the window only hides it while `keep` is on). */
export async function quitLumen(): Promise<void> {
  if (!IS_WEB) await invoke("quit_app");
}
