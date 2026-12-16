// The theme's drawings (see @lumen/shared/scenes). A theme dresses the whole window: far
// silhouettes behind the glass, a piece hanging from the top, a band across the top of the
// sidebar and a vignette at its foot, a tall piece up the right side of the page with the
// ground along its bottom, and somebody sitting on top of each dialog. A theme can also fill
// the whole sidebar (the Medieval tower, behind the sidebar's words), draw its own rain and
// snow over the window, and make the page itself a window on its world (the Cyberpunk city,
// behind the words). They are redrawn only when the light, the weather, the day or the
// accent really changes, so their little animations are not restarted every minute.
// How the Medieval theme is made: shared/docs/medieval-theme.md.

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from "react";
import {
  dayPart,
  SCENE_CORNER,
  SCENE_CREST,
  SCENE_FLOOR_HEIGHT,
  SCENE_OVERHEAD_HEIGHT,
  SCENE_PERCH,
  sceneBackdrop,
  sceneCorner,
  sceneCrest,
  sceneFloor,
  sceneHasPanel,
  type SceneId,
  sceneLook,
  type SceneLook,
  sceneOverhead,
  scenePanel,
  scenePerch,
  sceneRail,
  sceneHasView,
  sceneRailWidth,
  sceneView,
  sceneWeather,
} from "@lumen/shared/scenes";
import { useAmbient } from "./AmbientProvider";
import { liftMovingParts } from "./sprites";
import { playStory } from "./storybook";
import { ExpressControls, ExpressPreview } from "./Express";
import "./Scene.css";
import "./SceneSkin.css";

/** The moment as the drawings see it, steady between real changes. */
function useLook(): { scene: SceneId | null; look: SceneLook; key: string } {
  const { sky, theme, settings, celebration, scene } = useAmbient();
  const live = sceneLook(sky, theme, settings.motion !== "still", { celebration: celebration?.celebration.id ?? null, latitude: settings.location?.lat });
  const daylight = Math.round(live.daylight * 20) / 20;
  // The sky colors only matter to the backdrop and the window, so they are left out of `key`:
  // dusk does not redraw the lamps and the fox.
  // The part of the day is in it too: the Medieval theme tells a different scene in each.
  const key = `${dayPart(live)}|${live.dark}|${daylight}|${live.snow}|${live.rain}|${live.storm}|${live.accent}|${live.animated}|${live.celebration}|${live.season}|${live.month}-${live.day}`;
  const skyKey = live.sky.join();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const look = useMemo(() => ({ ...live, daylight }), [key, skyKey]);
  if (scene) current = { scene, look };
  return { scene, look, key };
}

const LIGHTS = "lumen.scene.lights";
/** The theme and moment the stories draw their characters in. */
let current: { scene: SceneId; look: SceneLook } | undefined;

/** Poking something in a drawing makes it jump; poking a lamp, a lantern or a sign switches the lights. */
function poke(e: MouseEvent) {
  const el = (e.target as Element).closest<HTMLElement | SVGElement>("[data-poke]");
  if (el) pokeAt(el);
}

function pokeAt(el: HTMLElement | SVGElement) {
  // A character with a story plays it (the dragon flies); the others jump too.
  const who = el.closest<HTMLElement | SVGElement>("[data-actor]") ?? el;
  if (current && playStory(who, current.scene, current.look)) return;
  el.classList.remove("is-poked");
  void el.getBoundingClientRect();
  el.classList.add("is-poked");
  if (el.dataset.poke === "light") {
    const root = document.documentElement;
    const off = root.dataset.lights !== "off";
    if (off) root.dataset.lights = "off";
    else delete root.dataset.lights;
    try {
      localStorage.setItem(LIGHTS, off ? "off" : "on");
    } catch {
      // Private mode: the lights just come back on next time.
    }
  }
}

const Art = memo(function Art({ svg, className, style }: { svg: string; className: string; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  // Each new drawing's moving parts go onto GPU layers, so they never cost the main thread a frame.
  useLayoutEffect(() => (ref.current ? liftMovingParts(ref.current) : undefined), [svg]);
  return (
    <div
      ref={ref}
      className={className}
      style={style}
      aria-hidden
      onClick={poke}
      onAnimationEnd={(e) => e.animationName === "lm-poke" && (e.target as Element).classList.remove("is-poked")}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
});

/** Tells the stylesheet which theme is on, so every surface can dress for it. */
export function SceneRoot() {
  const { scene } = useAmbient();
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (scene) root.dataset.scene = scene;
    else delete root.dataset.scene;
    try {
      if (localStorage.getItem(LIGHTS) === "off") root.dataset.lights = "off";
    } catch {
      // No storage, no memory of the switch.
    }
  }, [scene]);
  return null;
}

/** Far silhouettes, inside the sky (rain and snow fall in front of them). */
export function SceneBackdrop() {
  const { scene, look } = useLook();
  const svg = useMemo(() => (scene ? sceneBackdrop(scene, look).svg : ""), [scene, look]);
  if (!scene) return null;
  return <Art key={scene} svg={svg} className="scene scene-backdrop" />;
}

/** The window's size, rounded up to `step` pixels so a drag of its edge doesn't redraw every frame. */
function useWindowSize(step: number) {
  const [size, setSize] = useState(() => ({ w: Math.ceil(window.innerWidth / step) * step, h: Math.ceil(window.innerHeight / step) * step }));
  useEffect(() => {
    const on = () =>
      setSize((s) => {
        const w = Math.ceil(window.innerWidth / step) * step;
        const h = Math.ceil(window.innerHeight / step) * step;
        return w === s.w && h === s.h ? s : { w, h };
      });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [step]);
  return size;
}

const useWindowWidth = (step: number) => useWindowSize(step).w;

/** Hangs from the top edge of the window, a little in front of the glass. */
export function SceneOverhead() {
  const { scene, look, key } = useLook();
  const width = useWindowWidth(60);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const svg = useMemo(() => (scene ? sceneOverhead(scene, look, width).svg : ""), [scene, key, width]);
  if (!scene) return null;
  return <Art key={scene} svg={svg} className="scene scene-overhead" style={{ height: SCENE_OVERHEAD_HEIGHT }} />;
}

/** The band across the top of the sidebar. */
export function SceneCrest() {
  const { scene, look, key } = useLook();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const svg = useMemo(() => (scene ? sceneCrest(scene, look).svg : ""), [scene, key]);
  if (!scene) return null;
  return <Art key={scene} svg={svg} className="scene scene-crest" style={{ aspectRatio: `${SCENE_CREST.width} / ${SCENE_CREST.height}` }} />;
}

/**
 * The vignette at the bottom of the sidebar; or, for a theme that fills the whole sidebar, that
 * drawing (behind the words) and some room at its foot, where its ground shows.
 */
export function SceneCorner() {
  const { scene, look, key } = useLook();
  const panel = sceneHasPanel(scene);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const svg = useMemo(() => (scene && !panel ? sceneCorner(scene, look).svg : ""), [scene, key, panel]);
  if (!scene) return null;
  if (panel)
    return (
      <>
        <ScenePanel scene={scene} />
        <div className="scene-panel-foot" aria-hidden />
      </>
    );
  return <Art key={scene} svg={svg} className="scene scene-corner" style={{ aspectRatio: `${SCENE_CORNER.width} / ${SCENE_CORNER.height}` }} />;
}

/** What a click on the sidebar's own things lands on (those keep their click). */
const OWN = "button, a, input, textarea, select, label, [role='button'], [role='menuitem'], [role='treeitem'], [role='option'], [contenteditable], [draggable='true'], [data-poke]";

/**
 * The whole sidebar, behind its words (the sidebar's glass is a stacking context, so z-index -1
 * puts it over the glass and under everything in the sidebar). It draws to the sidebar's height.
 * The words cover most of it, so a click on the sidebar that lands on nothing of the sidebar's
 * own pokes whatever is drawn under it (the princess at her window).
 */
function ScenePanel({ scene }: { scene: SceneId }) {
  const { look, key } = useLook();
  const ref = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const host = ref.current;
    const side = host?.parentElement;
    if (!host || !side) return;
    // Rounded up to 4 px: the foot always meets the bottom (xMidYMax slice), and the top, with the
    // window beside the clock, moves by at most 3 px, while a resize redraws only every 4 px.
    const measure = () => setHeight(Math.ceil(side.clientHeight / 4) * 4);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(side);
    const click = (e: globalThis.MouseEvent) => {
      if ((e.target as Element).closest(OWN)) return;
      const under = document.elementsFromPoint(e.clientX, e.clientY).find((el) => host.contains(el));
      const hit = under?.closest<HTMLElement | SVGElement>("[data-poke]");
      if (hit) pokeAt(hit);
    };
    side.addEventListener("click", click);
    return () => {
      ro.disconnect();
      side.removeEventListener("click", click);
    };
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const svg = useMemo(() => (height ? (scenePanel(scene, look, height)?.svg ?? "") : ""), [scene, key, height]);
  return (
    <div ref={ref} className="scene-panel" aria-hidden>
      {svg && <Art key={scene} svg={svg} className="scene scene-panel-art" />}
    </div>
  );
}

/**
 * Rain and snow over the whole window, for a theme that draws its own (the sky's are left out
 * then): over the glass and the words, under the bunting, dialogs and menus. Drawn at the
 * window's size, a pixel to a pixel, so the drops stay crisp.
 */
export function SceneWeather() {
  const { scene, look } = useLook();
  const { w, h } = useWindowSize(120);
  const part = dayPart(look);
  // Only what the rain looks like redraws it, so it doesn't start over when the light shifts.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const svg = useMemo(() => (scene ? (sceneWeather(scene, look, w, h)?.svg ?? "") : ""), [scene, part, look.rain, look.snow, look.storm, look.animated, w, h]);
  if (!scene || !svg || scene === "express") return null;
  return <Art key={scene} svg={svg} className="scene scene-weather" style={{ width: w, height: h }} />;
}

/** Width of the text column the page keeps clear (PageView's max width). */
const COLUMN = 760;
/** Its padding on each side. */
const GUTTER = 64;

/**
 * How thickly the page veils the view behind its text column: more in daylight, when the city is
 * pale and the theme's words stay light (Scene.css `--view-veil`).
 */
function veilFor(look: SceneLook): CSSProperties {
  const part = dayPart(look);
  return { "--view-veil": part === "morning" || part === "afternoon" ? "70%" : part === "golden" ? "64%" : "60%" } as CSSProperties;
}

/** The last few views through the page, so opening another page doesn't draw the city again. */
const views = new Map<string, string>();
function viewOf(scene: SceneId, look: SceneLook, key: string, at: { w: number; h: number; rail: number }): string {
  const id = `${scene}|${key}|${at.w}x${at.h}|${at.rail}`;
  let svg = views.get(id);
  if (svg === undefined) {
    svg = sceneView(scene, look, at.w, at.h, at.rail)?.svg ?? "";
    views.set(id, svg);
    if (views.size > 4) views.delete(views.keys().next().value!);
  }
  return svg;
}

/**
 * The page's share of the theme: the tall piece up its right side (when the window leaves
 * room beside the text), the ground along its bottom and, for a theme that draws one, the view
 * through the page behind the words. Goes inside the page sheet.
 */
export function ScenePage({ rail = true }: { rail?: boolean }) {
  const { scene, look, key } = useLook();
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ w: Math.round(el.clientWidth / 20) * 20, h: Math.round(el.clientHeight / 20) * 20 });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [scene]);

  // The text column moves over to share the page with the rail (see .scene-pad), so the
  // rail gets whatever lies right of the text itself, up to the theme's own width.
  const full = scene ? sceneRailWidth(scene) : 240;
  const railWidth = rail ? Math.max(0, Math.min(full, size.w - (COLUMN - GUTTER) - 20)) : 0;
  const scale = railWidth / full;
  const showRail = !!scene && railWidth >= 150 && size.h >= 380;
  useLayoutEffect(() => {
    const sheet = ref.current?.parentElement;
    sheet?.style.setProperty("--scene-rail", showRail ? `${railWidth}px` : "0px");
    return () => void sheet?.style.removeProperty("--scene-rail");
  }, [showRail, railWidth]);
  // A page's sheet is a window onto the theme's backdrop in the themes that draw one behind the
  // glass (Scene.css: Forest): no frost, and a veil (.scene-veil) only behind
  // the words. Set on the sheet itself so only it restyles.
  useLayoutEffect(() => {
    const sheet = ref.current?.parentElement;
    sheet?.setAttribute("data-window", "");
    return () => sheet?.removeAttribute("data-window");
  }, [scene]);
  const railHeight = showRail ? Math.round(size.h / scale / 20) * 20 : 0;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const railSvg = useMemo(() => (scene && showRail ? sceneRail(scene, look, railHeight).svg : ""), [scene, key, look.sky.join(), railHeight, showRail]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const floorSvg = useMemo(() => (scene && size.w ? sceneFloor(scene, look, size.w).svg : ""), [scene, key, size.w]);
  // The view through the page (a theme that draws one): a pixel to a pixel, a little larger than
  // the page and anchored to its bottom right, where the rail stands, so the tower stays over the
  // stall. It is the biggest drawing on screen, so it is redrawn only when the moment changes
  // (not with the sky's drift through the minutes), and while the window is being resized it
  // waits until the size settles (the old one stays anchored meanwhile).
  const wanted = scene && size.w && sceneHasView(scene) ? { w: size.w + 20, h: size.h + 20, rail: showRail ? railWidth : 0 } : null;
  const [settled, setSettled] = useState(wanted);
  useEffect(() => {
    if (!wanted) return;
    const t = window.setTimeout(() => setSettled(wanted), 300);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted?.w, wanted?.h, wanted?.rail]);
  const view = settled ?? wanted;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const viewSvg = useMemo(() => (scene && view ? viewOf(scene, look, key, view) : ""), [scene, key, view?.w, view?.h, view?.rail]);
  if (!scene) return null;
  return (
    <>
      {viewSvg && view && <Art key={`${scene}-view`} svg={viewSvg} className="scene scene-view" style={{ width: view.w, height: view.h, ...veilFor(look) }} />}
      <div className="scene-veil" style={veilFor(look)} />
      <div ref={ref} className="scene-page">
        {scene === "express" && rail && <ExpressControls switchLamp={pokeAt} />}
        {floorSvg && <Art key={`${scene}-floor`} svg={floorSvg} className="scene scene-floor" style={{ height: SCENE_FLOOR_HEIGHT }} />}
        {showRail && <Art key={`${scene}-rail`} svg={railSvg} className="scene scene-rail" style={{ width: railWidth }} />}
      </div>
    </>
  );
}

/**
 * Somebody sitting on top of a dialog. Put it in the scrim, right before the dialog: it
 * finds the dialog (its next sibling) and stands on its top edge.
 */
export function ScenePerch() {
  const { scene, look, key } = useLook();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const svg = useMemo(() => (scene ? scenePerch(scene, look).svg : ""), [scene, key]);
  const ref = useRef<HTMLSpanElement>(null);
  const [at, setAt] = useState<{ left: number; top: number }>();
  useLayoutEffect(() => {
    const dialog = [...(ref.current?.parentElement?.children ?? [])].find((el) => el.classList.contains("surface"));
    if (!scene || !dialog) return;
    const place = () => {
      const box = dialog.getBoundingClientRect();
      // No room above the dialog (a short window): nobody climbs up.
      setAt(box.top < SCENE_PERCH.height + 8 ? undefined : { left: Math.round(box.right - 46 - SCENE_PERCH.width), top: Math.round(box.top - SCENE_PERCH.height + 1) });
    };
    // After the dialog's pop-in has settled.
    const t = window.setTimeout(place, 180);
    const ro = new ResizeObserver(place);
    ro.observe(dialog);
    window.addEventListener("resize", place);
    return () => {
      window.clearTimeout(t);
      ro.disconnect();
      window.removeEventListener("resize", place);
    };
  }, [scene]);
  if (!scene) return null;
  return (
    <>
      <span ref={ref} hidden />
      {at && <Art svg={svg} className="scene scene-perch" style={{ width: SCENE_PERCH.width, height: SCENE_PERCH.height, left: at.left, top: at.top }} />}
    </>
  );
}

/** A small still picture of a theme, for the picker in Settings. */
export function ScenePreview({ scene }: { scene: SceneId }) {
  const { look, key } = useLook();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const svg = useMemo(() => sceneCorner(scene, { ...look, animated: false }).svg, [scene, key]);
  if (scene === "express") return <ExpressPreview />;
  return <Art svg={svg} className="scene scene-preview" />;
}
