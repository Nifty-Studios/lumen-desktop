// While the person types, the sky and the theme drawings can hold still.
//
// Their animations (SVG parts of a theme, the breathing sun, twinkling stars) can't all run on
// the GPU in WebView2: each frame restyles and repaints the window, editor included. On a slower
// machine that's ~20 ms of main-thread work 20-30 times a second, a keystroke waits for a free
// frame, and typing feels stale (measured: ~100 ms a key with the Workstation theme, ~16 ms
// paused). A fast machine keeps up with everything moving, so pausing would only cost it the view.
//
// Setting `typingMotion`:
// - "pause": the first key pauses those animations; they move again a moment after the last key.
// - "keep": never pause.
// - "auto" (default): keep them moving and time how long keys take to reach the screen (Event
//   Timing). After enough keys, decide for this device and theme; slow keys mean pause from then
//   on. The verdict is kept in localStorage and measured again every two weeks.
//
// They are paused through the Web Animations API, not a CSS class: an attribute on <html> that
// pauses `.sky *` restyled the whole document (160 ms on the first key after every pause).

import { lumen } from "../db/client";

const QUIET_FOR = 1400;
const AMBIENT = ".sky, .scene";

/** Auto: how many keys to time before deciding, what counts as slow, and how many slow ones are too many. */
const SAMPLE_KEYS = 40;
const SLOW_MS = 40;
const SLOW_SHARE = 0.25;
const VERDICT_FOR = 14 * 86_400_000;
const VERDICT_KEY = "lumen.typingMotion";

let timer: ReturnType<typeof setTimeout> | undefined;
let since = 0;
let paused: Animation[] = [];

let pausing = false;

/** True while typing pauses the ambience: the canvas weather and celebrations skip drawing. */
export const isTyping = () => pausing;

// ---- the auto verdict -------------------------------------------------------------------

type Verdicts = Record<string, { pause: boolean; at: number }>;

const sceneKey = () => lumen.getSettings().scene ?? "none";

function readVerdicts(): Verdicts {
  try {
    return JSON.parse(localStorage.getItem(VERDICT_KEY) ?? "{}") as Verdicts;
  } catch {
    return {};
  }
}

/** Undefined while auto is still measuring this device and theme. */
function autoVerdict(): boolean | undefined {
  const v = readVerdicts()[sceneKey()];
  return v && Date.now() - v.at < VERDICT_FOR ? v.pause : undefined;
}

function shouldPause(): boolean | "measure" {
  const mode = lumen.getSettings().typingMotion;
  if (mode === "pause") return true;
  if (mode === "keep") return false;
  return autoVerdict() ?? "measure";
}

const sample = { keys: 0, slow: 0, scene: "" };

function record(slow: boolean) {
  const scene = sceneKey();
  if (sample.scene !== scene) Object.assign(sample, { keys: 0, slow: 0, scene });
  sample.keys++;
  if (slow) sample.slow++;
  if (sample.keys < SAMPLE_KEYS) return;
  const verdicts = readVerdicts();
  verdicts[scene] = { pause: sample.slow / sample.keys > SLOW_SHARE, at: Date.now() };
  localStorage.setItem(VERDICT_KEY, JSON.stringify(verdicts));
  Object.assign(sample, { keys: 0, slow: 0 });
}

/** Keys typed while measuring, waiting for their Event Timing entry (none comes for a fast key). */
const measuring: number[] = [];

function watchKeys() {
  if (typeof PerformanceObserver === "undefined" || !PerformanceObserver.supportedEntryTypes?.includes("event")) return;
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      if (e.name !== "keydown") continue;
      const i = measuring.findIndex((t) => Math.abs(t - e.startTime) < 50);
      if (i < 0) continue;
      measuring.splice(i, 1);
      record(e.duration > SLOW_MS);
    }
  }).observe({ type: "event", durationThreshold: 16, buffered: false } as PerformanceObserverInit);
}

const ambientRunning = () =>
  document.getAnimations().some((a) => a.playState === "running" && !!(a.effect as KeyframeEffect | null)?.target?.closest(AMBIENT));

// ---- pause and resume -------------------------------------------------------------------

function pause() {
  since = performance.now();
  pausing = true;
  paused = document.getAnimations().filter((a) => {
    if (a.playState !== "running") return false; // "still" motion pauses them already; leave those
    const target = (a.effect as KeyframeEffect | null)?.target;
    return !!target?.closest(AMBIENT);
  });
  for (const a of paused) a.pause();
}

function resume() {
  timer = undefined;
  pausing = false;
  const stood = performance.now() - since;
  for (const a of paused) {
    if (!(a.effect as KeyframeEffect | null)?.target?.isConnected) continue;
    // Clock hands are set to the real time when drawn; move them on by the time they stood still.
    if (a instanceof CSSAnimation && a.animationName === "lm-turn" && typeof a.currentTime === "number") a.currentTime += stood;
    a.play();
  }
  paused = [];
}

/** Keys typed with everything moving (auto, still measuring): only these are timed. */
let burstMeasured = false;

function onKeyDown(e: KeyboardEvent) {
  if (!burstMeasured || e.ctrlKey || e.metaKey || e.altKey) return;
  const target = e.target as HTMLElement | null;
  if (!target?.isContentEditable) return;
  const at = e.timeStamp;
  measuring.push(at);
  // Entries only come for keys slower than 16 ms; a key with none after a second was fast.
  setTimeout(() => {
    const i = measuring.indexOf(at);
    if (i < 0) return;
    measuring.splice(i, 1);
    record(false);
  }, 1000);
}

function onInput(e: Event) {
  const target = e.target as HTMLElement | null;
  if (!target || !(target.isContentEditable || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
  if (timer === undefined) {
    // The start of a burst of typing: pause, or (auto, undecided) time it with everything moving.
    const decision = shouldPause();
    burstMeasured = decision === "measure" && ambientRunning();
    if (decision === true) pause();
  } else clearTimeout(timer);
  timer = setTimeout(() => {
    burstMeasured = false;
    resume();
  }, QUIET_FOR);
}

export function startQuietTyping() {
  watchKeys();
  document.addEventListener("beforeinput", onInput, true);
  document.addEventListener("keydown", onKeyDown, true);
  return () => {
    document.removeEventListener("beforeinput", onInput, true);
    document.removeEventListener("keydown", onKeyDown, true);
    if (timer !== undefined) {
      clearTimeout(timer);
      resume();
    }
  };
}
