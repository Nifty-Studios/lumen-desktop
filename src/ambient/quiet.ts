// While the person types, the sky and the theme drawings hold still.
//
// Their animations (SVG parts of a theme, the breathing sun, twinkling stars) can't all run on
// the GPU in WebView2: each frame restyles and repaints the window, editor included, ~20 ms of
// main-thread work 20-30 times a second. A keystroke then waits for a free frame, and typing
// feels stale (measured: ~100 ms a key with the Workstation theme, ~25 ms with this).
// So the first key pauses those animations and they move again a moment after the last key.
//
// They are paused through the Web Animations API, not a CSS class: an attribute on <html> that
// pauses `.sky *` restyled the whole document (160 ms on the first key after every pause).

const QUIET_FOR = 1400;
const AMBIENT = ".sky, .scene";

let timer: ReturnType<typeof setTimeout> | undefined;
let since = 0;
let paused: Animation[] = [];

/** True while typing: the canvas weather and celebrations skip drawing. */
export const isTyping = () => timer !== undefined;

function pause() {
  since = performance.now();
  paused = document.getAnimations().filter((a) => {
    if (a.playState !== "running") return false; // "still" motion pauses them already; leave those
    const target = (a.effect as KeyframeEffect | null)?.target;
    return !!target?.closest(AMBIENT);
  });
  for (const a of paused) a.pause();
}

function resume() {
  timer = undefined;
  const stood = performance.now() - since;
  for (const a of paused) {
    if (!(a.effect as KeyframeEffect | null)?.target?.isConnected) continue;
    // Clock hands are set to the real time when drawn; move them on by the time they stood still.
    if (a instanceof CSSAnimation && a.animationName === "lm-turn" && typeof a.currentTime === "number") a.currentTime += stood;
    a.play();
  }
  paused = [];
}

function onInput(e: Event) {
  const target = e.target as HTMLElement | null;
  if (!target || !(target.isContentEditable || target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement)) return;
  if (timer === undefined) pause();
  else clearTimeout(timer);
  timer = setTimeout(resume, QUIET_FOR);
}

export function startQuietTyping() {
  document.addEventListener("beforeinput", onInput, true);
  return () => {
    document.removeEventListener("beforeinput", onInput, true);
    if (timer !== undefined) {
      clearTimeout(timer);
      resume();
    }
  };
}
