// The little stories a theme's characters play when they're poked. Medieval: the knight and the
// princess send each other hearts (and his harp a few notes); dancing in a storm, she twirls away
// from him along the mud and spins back into his arms; the baby dragon puffs smoke; by the
// afternoon it has grown and flies a loop over the page, behind the writing, roaring, then lands
// by the knight again (at golden hour, full grown, twice the size). The dragon asleep on a dialog
// breathes out a "z". Cyberpunk: the courier jumps on her hover-bike and takes it for a lap over
// the page (boosting as she goes) and parks at the kerb again; the cook's pot puffs steam; the
// robot cat purrs (or, asleep, breathes out a "z"); the drone rises on its rotors and settles.
//
// Everything here runs on the compositor (Web Animations on transforms and opacity) and moves in
// steps, like the art, and leaves nothing behind: each flyer and burst removes itself when done.

import { dayPart, sceneFlyer, sceneFlyerBox, type SceneId, type SceneLook } from "@lumen/shared/scenes";

const reduce = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "calm";

/** Plays the story of the poked character; false when it has none (it just hops then). */
export function playStory(el: HTMLElement | SVGElement, scene: SceneId, look: SceneLook): boolean {
  const name = el.getAttribute("data-actor") ?? el.getAttribute("data-poke");
  switch (name) {
    case "dragon": {
      // Grown by the afternoon, it can fly (full grown by golden hour); the baby can only manage smoke.
      const part = dayPart(look);
      if ((part === "afternoon" || part === "golden") && flight(el, scene, look, part === "golden" ? 2 : 1, ["dragon"], 9000)) return true;
      burst(el, "smoke", 5);
      return false;
    }
    case "princess":
      if (dancing(look)) return twirl(el);
      return hearts(el, '[data-actor="knight"]');
    case "knight":
      // Dancing in the storm, a tap on either of them sends her twirling out and back.
      if (dancing(look)) return twirl(el);
      // On a snow day he has put the harp down to stand guard: hearts, but no notes.
      if (!look.snow) burst(el, "note", 4);
      return hearts(el, '[data-actor="princess"]');
    case "whelp":
      return burst(el, "zed", 3);
    // The city.
    case "courier":
    case "bike":
      // She rides off for a lap over the page (only from the street beside the page).
      if (flight(el, scene, look, 1, ["courier", "bike"], 6500)) return true;
      return burst(el, "heart", 2);
    case "cook":
      return burst(el, "smoke", 4);
    case "cat":
      return dayPart(look) === "midnight" ? burst(el, "zed", 3) : burst(el, "heart", 2);
    case "drone":
      return rise(el);
    default:
      return false;
  }
}

/** The drone climbs on its rotors a pixel at a time, hangs there, and settles back. */
function rise(el: HTMLElement | SVGElement): boolean {
  const px = 2 * unitScale(el);
  const quiet = reduce();
  const up = quiet ? 6 : 26;
  const steps = quiet ? 3 : 13;
  const frames: Keyframe[] = [];
  const at = (h: number, offset: number) => frames.push({ translate: `0 ${-Math.round(h) * px}px`, offset, easing: "steps(1, end)" });
  for (let i = 0; i <= steps; i++) at((up * i) / steps, (0.35 * i) / steps);
  at(up, 0.62);
  for (let i = 1; i < steps; i++) at(up - (up * i) / steps, 0.62 + (0.38 * i) / steps);
  frames.push({ translate: "0 0", offset: 1 });
  el.animate(frames, { duration: quiet ? 1200 : 2600 });
  return true;
}

/** The storm dance is on (the Medieval theme: a heavy storm while the characters are out). */
const dancing = (look: SceneLook) => look.storm && !look.snow && ["morning", "afternoon", "golden"].includes(dayPart(look));

let twirling = false;

/**
 * She lets go of his hand and twirls away from him along the mud, turning on the spot as she
 * goes (her picture and its mirror image taking turns), stops at arm's length, and spins back into
 * his arms. While she's out the pair hold the beat where he raises his hand and she twirls under
 * it; the dance itself never stops underneath, so they are back in time with it (and the dragon)
 * the moment she returns. Where she dances alone (the small corner) she spins on the spot.
 */
function twirl(el: HTMLElement | SVGElement): boolean {
  if (twirling) return true;
  const scene = el.closest(".scene");
  const her = scene?.querySelector<HTMLElement>('div[data-actor="princess"]');
  if (!her) return false;
  const him = scene?.querySelector<HTMLElement>('div[data-actor="knight"]') ?? null;
  twirling = true;
  // Hold each of them on their last beat (his hand up, her twirl under it). Inline !important
  // wins over the frames' own animation without stopping it.
  const hold = (layer: HTMLElement | null) => {
    const pics = layer ? [...layer.querySelectorAll<HTMLElement>(":scope > .lm-px-f4")] : [];
    pics.forEach((pic, i) => pic.style.setProperty("opacity", i === pics.length - 1 ? "1" : "0", "important"));
    return () => pics.forEach((pic) => pic.style.removeProperty("opacity"));
  };
  const releases = [hold(her), hold(him)];
  // Out and back in whole pixels of the art (2 drawing units each), turning every step.
  const px = 2 * unitScale(her);
  const quiet = reduce();
  const away = him && !quiet ? 24 : 0;
  const turns = quiet ? 4 : 10;
  const frames: Keyframe[] = [];
  const step = (x: number, facing: 1 | -1, offset: number) => frames.push({ translate: `${Math.round(x * px)}px 0`, scale: `${facing} 1`, offset, easing: "steps(1, end)" });
  for (let i = 0; i < turns; i++) step(Math.round((away * i) / turns), i % 2 ? -1 : 1, (0.4 * i) / turns);
  step(away, 1, 0.4); // at arm's length, facing him
  for (let i = 0; i < turns; i++) step(Math.round(away - (away * i) / turns), i % 2 ? 1 : -1, 0.6 + (0.4 * i) / turns);
  frames.push({ translate: "0 0", scale: "1 1", offset: 1 });
  const duration = quiet ? 1600 : 2600;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    for (const release of releases) release();
    twirling = false;
    // Back in his arms.
    if (him?.isConnected && !quiet) burst(him, "heart", 3);
  };
  her.animate(frames, { duration }).onfinish = finish;
  // If the drawing is redrawn while she's out, the old one never finishes: let go anyway.
  window.setTimeout(finish, duration + 400);
  return true;
}

/** Screen pixels per unit of the drawing `el` is in (the drawings and the flyer share units). */
function unitScale(el: Element): number {
  const host = el.closest(".scene");
  const svg = host?.querySelector(":scope > svg") as SVGSVGElement | null;
  const vb = svg?.viewBox.baseVal;
  if (!svg || !vb?.width) return 1;
  return svg.getBoundingClientRect().width / vb.width;
}

// ---- the flight over the page (the dragon, the courier) -------------------------------------

let flying = false;

/**
 * `size` scales the flyer to the one sitting there (whole numbers keep its pixels square);
 * `who` are the actors that leave the drawing while it's up (every copy of them).
 */
function flight(sitter: HTMLElement | SVGElement, scene: SceneId, look: SceneLook, size: number, who: string[], duration: number): boolean {
  if (flying) return true;
  const art = sceneFlyer(scene, look);
  const box = sceneFlyerBox(scene);
  const sheet = sitter.closest(".scene-page")?.parentElement;
  if (!art || !sheet) return false;
  const home = sheet.getBoundingClientRect();
  const sitting = sitter.getBoundingClientRect();
  if (!sitting.width) return false;
  flying = true;

  const k = unitScale(sitter) * size;
  const w = box.width * k;
  const h = box.height * k;
  const layer = document.createElement("div");
  layer.className = "kd-flight is-front";
  const flyer = document.createElement("div");
  flyer.className = "kd-flyer";
  flyer.style.width = `${w}px`;
  flyer.style.height = `${h}px`;
  flyer.innerHTML = art.svg;
  const svg = flyer.querySelector("svg")!;
  svg.setAttribute("width", String(w));
  svg.setAttribute("height", String(h));
  layer.appendChild(flyer);
  sheet.appendChild(layer);

  // Positions are for the dragon's chest (her seat), in the sheet's pixels; the flyer's box is placed around it.
  const cx = box.x * k;
  const cy = box.y * k;
  const W = home.width;
  const H = home.height;
  const start: [number, number] = [sitting.left - home.left + sitting.width * 0.5, sitting.top - home.top + sitting.height * 0.45];
  const quiet = reduce();
  // Up from beside the knight, a wide loop over the page (behind the words), and back down.
  const route: [number, number][] = quiet
    ? [start, [start[0] - 40, start[1] - 90], [start[0] - 120, start[1] - 60], start]
    : [
        start,
        [start[0] - 30, start[1] - 120],
        [W * 0.62, H * 0.3],
        [W * 0.3, H * 0.2],
        [W * 0.12, H * 0.42],
        [W * 0.3, H * 0.62],
        [W * 0.6, H * 0.5],
        [start[0] - 70, start[1] - 150],
        [start[0], start[1] - 50],
        start,
      ];
  const points = smooth(route, 14).map(([x, y]) => [Math.max(40, Math.min(W - 40, x)), Math.max(40, Math.min(H - 20, y))] as [number, number]);
  points[0] = start;
  points[points.length - 1] = start;
  let facing = -1; // it sits facing left, toward the knight
  const frames: Keyframe[] = points.map(([x, y], i) => {
    const [nx] = points[Math.min(points.length - 1, i + 1)]!;
    const [px] = points[Math.max(0, i - 1)]!;
    const dx = nx - px;
    if (Math.abs(dx) > 3) facing = dx < 0 ? -1 : 1;
    const dy = points[Math.min(points.length - 1, i + 1)]![1] - points[Math.max(0, i - 1)]![1];
    // Nose up while it climbs, in whole steps of tilt, like a sprite turned by hand.
    const tilt = Math.round(Math.max(-16, Math.min(16, (dy / Math.max(8, Math.abs(dx))) * 14)) / 8) * 8;
    return { transform: `translate(${Math.round(x - cx)}px, ${Math.round(y - cy)}px) scale(${facing}, 1) rotate(${tilt}deg)` };
  });
  const time = quiet ? 3600 : duration;
  const lift = 1300; // roaring (revving) before it takes off
  flyer.style.transformOrigin = `${cx}px ${cy}px`;
  flyer.style.transform = String(frames[0]!.transform);
  // Every copy of it in the drawing leaves its spot while it's up.
  const sitters = [...(sitter.closest(".scene")?.querySelectorAll<HTMLElement | SVGElement>(who.map((name) => `[data-actor="${name}"]`).join(",")) ?? [])];
  if (!sitters.includes(sitter)) sitters.push(sitter);
  for (const el of sitters) el.classList.add("kd-away");
  // A roar: the flyer shakes a pixel each way and breathes fire.
  flyer.classList.add("is-roaring");
  flyer.animate(
    [
      { translate: "0 0" },
      { translate: "-2px 0" },
      { translate: "2px 0" },
      { translate: "0 -2px" },
      { translate: "0 0" },
    ],
    { duration: 260, iterations: 4, easing: "steps(4)" },
  );
  window.setTimeout(() => {
    flyer.classList.remove("is-roaring");
    const fly = flyer.animate(frames, { duration: time, easing: "linear", fill: "forwards" });
    // Behind the writing once it's clear of the knight, in front again to land.
    window.setTimeout(() => layer.classList.remove("is-front"), time * 0.12);
    window.setTimeout(() => layer.classList.add("is-front"), time * 0.86);
    // A second roar high over the page.
    if (!quiet)
      window.setTimeout(() => {
        flyer.classList.add("is-roaring");
        window.setTimeout(() => flyer.classList.remove("is-roaring"), 900);
      }, time * 0.32);
    fly.onfinish = () => {
      for (const el of sitters) el.classList.remove("kd-away");
      layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: "forwards", easing: "steps(3)" }).onfinish = () => {
        layer.remove();
        flying = false;
      };
    };
  }, lift);
  return true;
}

/** Catmull-Rom through `pts`, `steps` points per span. */
function smooth(pts: [number, number][], steps: number): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]!;
    const p1 = pts[i]!;
    const p2 = pts[i + 1]!;
    const p3 = pts[Math.min(pts.length - 1, i + 2)]!;
    for (let j = 0; j < steps; j++) {
      const t = j / steps;
      const at = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
      out.push([at(p0[0], p1[0], p2[0], p3[0]), at(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(pts[pts.length - 1]!);
  return out;
}

// ---- bursts: pixel hearts, notes, smoke, sleep ---------------------------------------------

const GLYPHS = {
  heart: [".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."],
  note: ["..##.", "..#.#", "..#..", "..#..", "###..", "###..", ".#..."],
  smoke: [".###.", "#####", "#####", ".###."],
  zed: ["####", "..#.", ".#..", "####"],
};
const COLORS: Record<keyof typeof GLYPHS, string[]> = {
  heart: ["#e0342e", "#ff6a7a", "#ff9fb0"],
  note: ["#fff2b0", "#f5d466", "#eef4f8"],
  smoke: ["#7e7884", "#a8a2ae"],
  zed: ["#d6cec4"],
};
/** Screen pixels per pixel of a burst, about the size of the art's own. */
const DOT = 2;

function pixelArt(kind: keyof typeof GLYPHS, color: string): { svg: string; w: number; h: number } {
  const rows = GLYPHS[kind];
  const w = Math.max(...rows.map((r) => r.length));
  const h = rows.length;
  let d = "";
  rows.forEach((row, y) => [...row].forEach((ch, x) => ch === "#" && (d += `M${x} ${y}h1v1h-1z`)));
  return { svg: `<svg viewBox="0 0 ${w} ${h}" width="${w * DOT}" height="${h * DOT}" shape-rendering="crispEdges"><path d="${d}" fill="${color}"/></svg>`, w: w * DOT, h: h * DOT };
}

function spawn(kind: keyof typeof GLYPHS, x: number, y: number) {
  const el = document.createElement("div");
  el.className = "kd-burst";
  const colors = COLORS[kind];
  const art = pixelArt(kind, colors[Math.floor(Math.random() * colors.length)]!);
  el.innerHTML = art.svg;
  el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  document.body.appendChild(el);
  return { el, w: art.w, h: art.h };
}

const centerOf = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height * 0.35 };
};

/** Hearts float from one sweetheart to the other (or just up, if the other isn't on screen). */
function hearts(from: Element, toSelector: string): boolean {
  const a = centerOf(from);
  const other = [...document.querySelectorAll(toSelector)].find((el) => el.getBoundingClientRect().width > 0);
  const b = other ? centerOf(other) : { x: a.x + 30, y: a.y - 120 };
  const count = reduce() ? 3 : 6;
  for (let i = 0; i < count; i++) {
    const { el, w, h } = spawn("heart", a.x, a.y);
    const lift = Math.min(a.y, b.y) - 60 - Math.random() * 80;
    const bend = (Math.random() - 0.5) * 40;
    const frames: Keyframe[] = [];
    for (let s = 0; s <= 16; s++) {
      const t = s / 16;
      const x = (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * ((a.x + b.x) / 2 + bend) + t * t * b.x;
      const y = (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * lift + t * t * b.y;
      frames.push({ transform: `translate(${Math.round(x - w / 2)}px, ${Math.round(y - h / 2)}px)`, opacity: t < 0.08 || t > 0.92 ? 0 : 1 });
    }
    el.animate(frames, { duration: 3000 + Math.random() * 900, delay: i * 220, easing: "steps(48)", fill: "both" }).onfinish = () => el.remove();
  }
  return false; // and they still give their little hop
}

function burst(from: Element, kind: keyof typeof GLYPHS, count: number): boolean {
  const { x, y } = centerOf(from);
  for (let i = 0; i < count; i++) {
    const { el, w, h } = spawn(kind, x, y);
    const a = -Math.PI / 2 + (Math.random() - 0.5) * (kind === "smoke" ? 1.6 : 1.1);
    const d = 34 + Math.random() * 30;
    const at = (f: number) => `translate(${Math.round(x - w / 2 + Math.cos(a) * d * f)}px, ${Math.round(y - h / 2 + Math.sin(a) * d * f - (kind === "zed" ? f * 10 : 0))}px)`;
    el.animate(
      [
        { transform: at(0), opacity: 0 },
        { transform: at(0.3), opacity: 1, offset: 0.25 },
        { transform: at(0.75), opacity: 1, offset: 0.7 },
        { transform: at(1), opacity: 0 },
      ],
      { duration: 1400 + Math.random() * 600, delay: i * (kind === "zed" ? 380 : 90), easing: "steps(10)", fill: "both" },
    ).onfinish = () => el.remove();
  }
  return false;
}
