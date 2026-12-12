// The web build's stand-ins for the Tauri plugins and window APIs the app imports
// (vite.config.ts aliases each module here in `--mode web`).

// ---------- @tauri-apps/api/app ----------
export const getVersion = async () => import.meta.env.VITE_APP_VERSION as string;

// ---------- @tauri-apps/api/window ----------
const noop = async () => {};
const win = {
  isMaximized: async () => false,
  isMinimized: async () => false,
  isFocused: async () => document.hasFocus(),
  isVisible: async () => document.visibilityState === "visible",
  onResized: async () => noop,
  onFocusChanged: async (cb: (e: { payload: boolean }) => void) => {
    const on = () => cb({ payload: true });
    const off = () => cb({ payload: false });
    window.addEventListener("focus", on);
    window.addEventListener("blur", off);
    return () => {
      window.removeEventListener("focus", on);
      window.removeEventListener("blur", off);
    };
  },
  minimize: noop,
  toggleMaximize: noop,
  close: noop,
  show: noop,
  setFocus: async () => window.focus(),
  unminimize: noop,
  requestUserAttention: noop,
};
export const getCurrentWindow = () => win;

// ---------- @tauri-apps/plugin-notification ----------
export const isPermissionGranted = async () => "Notification" in window && Notification.permission === "granted";
export const requestPermission = async () => ("Notification" in window ? Notification.requestPermission() : "denied");
export function sendNotification(n: string | { title: string; body?: string }) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;
  const { title, body } = typeof n === "string" ? { title: n, body: undefined } : n;
  new Notification(title, { body, icon: "/lumen-icon.png" });
}

// ---------- @tauri-apps/plugin-updater / plugin-process ----------
/** The web app is always the latest: the page is the update. */
export type Update = { version: string; downloadAndInstall: (cb?: unknown) => Promise<void> };
export const check = async (): Promise<Update | null> => null;
export const relaunch = async () => window.location.reload();

// ---------- @tauri-apps/plugin-opener ----------
export const openUrl = async (url: string) => void window.open(url, "_blank", "noopener");

// ---------- @tauri-apps/plugin-dialog ----------
/** Saving goes to the browser's downloads; the "path" is just the file name. */
export const save = async (opts?: { defaultPath?: string }) => opts?.defaultPath ?? "Lumen export";
export const open = async () => null;

// @tauri-apps/api/event: nothing in the browser sends Lumen's own events.
export const listen = async (_event: string, _handler: (e: unknown) => void) => () => {};
