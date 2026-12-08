// The little stories a theme's characters play when they're poked. Medieval: the knight and the
// princess send each other hearts (and his harp a few notes); dancing in a storm, she twirls away
// from him along the mud and spins back into his arms; the baby dragon puffs smoke; by the
// afternoon it has grown and flies a loop over the page, behind the writing, roaring, then lands
// by the knight again (at golden hour, full grown, twice the size). The dragon asleep on a dialog
// breathes out a "z". Cyberpunk: tap the courier eating at the counter and a thief slips out of
// the doorway and snatches her order box; she runs him down, they brawl in a cloud of dust, and
// she carries it back while he sees stars. On or beside her hover-bike she takes it for a lap over the page (boosting as she
// goes) and parks at the kerb again; the cook's pot puffs steam; the robot cat purrs (or, asleep,
// breathes out a "z"); the drone rises on its rotors and settles.
//
// Everything here runs on the compositor (Web Animations on transforms and opacity) and moves in
// steps, like the art, and leaves nothing behind: each flyer and burst removes itself when done.

import { type ChasePiece, dayPart, sceneChase, sceneFlyer, sceneFlyerBox, type SceneId, type SceneLook } from "@lumen/shared/scenes";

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
      // At the counter, a tap brings the thief; on or beside her bike, she rides off for a lap
      // over the page (only from the street beside the page).
      if (name === "courier" && snatch(el, scene, look)) return true;
      if (flight(el, scene, look, 1, ["courier", "bike"], 6500)) return true;
      return burst(el, "heart", 2);
    case "bag":
      return snatch(el, scene, look);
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
  if (flying || snatching) return true;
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

// ---- the bag snatch (the city) ----------------------------------------------------------------

let snatching = false;

/**
 * Where a picture stands (its bottom middle, in the sheet's pixels), which way it faces, whether it
 * shows. With `fade`, showing comes in over that many ms after the beat, and hiding goes out over
 * that many ms before it, in three steps.
 */
interface Beat {
  at: number;
  x: number;
  face?: 1 | -1;
  show?: boolean;
  fade?: number;
}

/**
 * A thief slips out of the doorway beside the stall, creeps up and snatches the courier's order
 * box from beside her stool, and bolts down the street; she jumps down and runs him down; they
 * brawl in a cloud of dust; he's left on the sidewalk seeing stars while she holds her box up
 * high and carries it back to her noodles, and he limps off. The pictures come from the theme
 * (`sceneChase`, all facing left) at the street drawing's scale, and everything moves a pixel of
 * the art at a time. Only while she's eating (her box is there); false otherwise.
 */
function snatch(el: HTMLElement | SVGElement, scene: SceneId, look: SceneLook): boolean {
  if (snatching || flying) return true;
  const drawing = el.closest(".scene");
  const bag = drawing?.querySelector<HTMLElement>('div[data-actor="bag"]');
  const her = drawing?.querySelector<HTMLElement>('div[data-actor="courier"]');
  const door = drawing?.querySelector('[data-mark="door"]')?.getBoundingClientRect();
  const sheet = el.closest(".scene-page")?.parentElement;
  const art = sceneChase(scene, look);
  if (!art || !bag || !her || !sheet) return false;
  const home = sheet.getBoundingClientRect();
  const b = bag.getBoundingClientRect();
  const s = her.getBoundingClientRect();
  if (!b.width || !s.width) return false;
  snatching = true;

  const k = unitScale(el); // screen pixels per unit of the street drawing
  const px = 2 * k; // one pixel of the art
  // Lifted layers are padded by 6 units all round (sprites.ts).
  const ground = Math.round(b.bottom - 6 * k - home.top);
  const bagX = b.left + b.width / 2 - home.left;
  const seat = s.left + s.width / 2 - home.left;
  const quiet = reduce();

  const layer = document.createElement("div");
  layer.className = "kd-flight is-front";
  sheet.appendChild(layer);
  const sprite = (piece: ChasePiece) => {
    const a = art[piece];
    const w = a.width * k;
    const h = a.height * k;
    const div = document.createElement("div");
    div.className = "kd-flyer";
    div.style.width = `${w}px`;
    div.style.height = `${h}px`;
    div.style.opacity = "0";
    div.innerHTML = a.svg;
    const svg = div.querySelector("svg")!;
    svg.setAttribute("width", String(w));
    svg.setAttribute("height", String(h));
    div.style.transformOrigin = `${a.foot[0] * k}px ${a.foot[1] * k}px`;
    layer.appendChild(div);
    return { div, fx: a.foot[0] * k, fy: a.foot[1] * k };
  };
  type Sprite = ReturnType<typeof sprite>;
  const at = (sp: Sprite, x: number, face: number) => `translate(${Math.round(x - sp.fx)}px, ${Math.round(ground - sp.fy)}px) scale(${face}, 1)`;
  /** Plays a picture's beats: it walks from one beat's place to the next a pixel at a time, turns and shows or hides at a beat. */
  const play = (sp: Sprite, beats: Beat[], total: number) => {
    const moves: Keyframe[] = [];
    const shows: Keyframe[] = [];
    let face: 1 | -1 = beats[0]?.face ?? 1;
    let show = false;
    beats.forEach((beat, i) => {
      const next = beats[i + 1];
      const offset = Math.min(1, beat.at / total);
      // Arrive facing the old way, then turn on the spot.
      moves.push({ offset, transform: at(sp, beat.x, face), easing: "steps(1, end)" });
      face = beat.face ?? face;
      const steps = next ? Math.max(1, Math.round(Math.abs(next.x - beat.x) / px)) : 1;
      moves.push({ offset, transform: at(sp, beat.x, face), easing: `steps(${steps}, end)` });
      const was = show;
      show = beat.show ?? show;
      if (beat.fade && was !== show) {
        const from = show ? beat.at : beat.at - beat.fade;
        shows.push({ offset: Math.max(0, Math.min(1, from / total)), opacity: show ? 0 : 1, easing: "steps(3, end)" });
        shows.push({ offset: Math.min(1, (from + beat.fade) / total), opacity: show ? 1 : 0, easing: "steps(1, end)" });
      } else shows.push({ offset, opacity: show ? 1 : 0, easing: "steps(1, end)" });
    });
    sp.div.style.transform = String(moves[0]!.transform);
    sp.div.animate(moves, { duration: total, fill: "both" });
    sp.div.animate(shows, { duration: total, fill: "both" });
  };

  const sneak = sprite("sneak");
  const flee = sprite("flee");
  const run = sprite("run");
  const chase = sprite("chase");
  const brawl = sprite("brawl");
  const down = sprite("down");
  const cheer = sprite("cheer");
  const carry = sprite("carry");
  // Everything is put on the runners' own clock when she's tapped (animations, not timers: a
  // window's timers can be held back while its animations run on, and the box would sit there
  // while he runs off with it).
  /** Takes pieces of the street out of the picture from `from` to `to` (ms). */
  const hide = (els: Element[], from: number, to: number, total: number) => {
    for (const e of els)
      e.animate(
        [
          { opacity: 1, easing: "steps(1, end)" },
          { opacity: 0, offset: from / total, easing: "steps(1, end)" },
          { opacity: 1, offset: Math.min(1, to / total) },
        ],
        { duration: total },
      );
  };

  let total: number;
  if (quiet) {
    // In calm motion: no chase. He's there by the box, takes it, a cloud, and it's back.
    total = 2600;
    const x = bagX + 10 * px;
    play(sneak, [{ at: 0, x, show: true, fade: 240 }, { at: 700, x, show: false }], total);
    play(flee, [{ at: 0, x }, { at: 700, x, show: true }, { at: 1000, x, show: false }], total);
    play(brawl, [{ at: 0, x: x - 8 * px }, { at: 1000, x: x - 8 * px, show: true }, { at: 2200, x: x - 8 * px, show: false }], total);
    hide([bag], 700, 2200, total);
    hide([her], 1000, 2200, total);
  } else {
    const W = home.width;
    const grabX = bagX + 9 * px; // where he stands to grab it (on its far side from her)
    // He slips out of the doorway beside the stall (or, failing that, comes along the street).
    const from = door?.width ? door.left + door.width / 2 - home.left : Math.min(W - 16 * px, grabX + 60 * px);
    const caught = Math.max(30 * px, grabX - 140 * px); // where she catches him
    const fight = caught + 7 * px;
    const t1 = 300 + Math.round(((from - grabX) / px) * 18); // he's at the box
    const t2 = t1 + 450; // he's got it and runs
    const t3 = t2 + 1400; // she has caught him
    const t4 = t3 + 1600; // the dust settles
    const t5 = t4 + 800; // she sets off back with it
    const t6 = t5 + Math.round(((seat - (caught + 15 * px)) / px) * 22); // she's back on her stool
    const t7 = t4 + 2300; // he gets up and limps off
    const t8 = t7 + 1300;
    total = Math.max(t6, t8) + 200;
    play(sneak, [{ at: 0, x: from, show: true, fade: 300 }, { at: 300, x: from }, { at: t1, x: grabX }, { at: t2 - 150, x: grabX, show: false }], total);
    play(flee, [{ at: 0, x: grabX }, { at: t2 - 150, x: grabX, show: true }, { at: t2, x: grabX }, { at: t3, x: caught, show: false }], total);
    play(chase, [{ at: 0, x: seat }, { at: t2 + 250, x: seat, show: true }, { at: t3, x: caught + 15 * px, show: false }], total);
    play(brawl, [{ at: 0, x: fight }, { at: t3, x: fight, show: true }, { at: t4, x: fight, show: false }], total);
    play(down, [{ at: 0, x: caught - 4 * px }, { at: t4, x: caught - 4 * px, show: true }, { at: t7, x: caught - 4 * px, show: false }], total);
    play(run, [{ at: 0, x: caught - 4 * px }, { at: t7, x: caught - 4 * px, show: true }, { at: t8, x: caught - 114 * px, show: false, fade: 400 }], total);
    play(cheer, [{ at: 0, x: caught + 15 * px, face: -1 }, { at: t4, x: caught + 15 * px, show: true }, { at: t5, x: caught + 15 * px, show: false }], total);
    play(carry, [{ at: 0, x: caught + 15 * px, face: -1 }, { at: t5, x: caught + 15 * px, show: true }, { at: t6, x: seat, show: false }], total);
    // The cloud shakes a pixel each way as they fight.
    brawl.div.animate([{ translate: "0 0" }, { translate: `${-px}px 0` }, { translate: `${px}px ${-px}px` }, { translate: `0 ${px}px` }, { translate: "0 0" }], { duration: 240, iterations: Math.ceil((t4 - t3) / 240), delay: t3, easing: "steps(4)" });
    hide([bag], t2 - 150, t6, total);
    hide([her], t2 + 250, t6, total);
    exclaim(her, t2 - 100);
    burst(brawl.div, "smoke", 5, t3 + 80);
    burst(cheer.div, "heart", 3, t4 + 200);
  }
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: "forwards", easing: "steps(3)" }).onfinish = () => layer.remove();
    snatching = false;
  };
  window.setTimeout(finish, total + 100);
  return true;
}

// ---- bursts: pixel hearts, notes, smoke, sleep ---------------------------------------------

// "o" is a dark outline, so a glyph reads over a busy drawing.
const GLYPHS = {
  alert: ["oooo", "o##o", "o##o", "o##o", "o##o", "o##o", "oooo", "o##o", "o##o", "oooo"],
  heart: [".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."],
  note: ["..##.", "..#.#", "..#..", "..#..", "###..", "###..", ".#..."],
  smoke: [".###.", "#####", "#####", ".###."],
  zed: ["####", "..#.", ".#..", "####"],
};
const COLORS: Record<keyof typeof GLYPHS, string[]> = {
  alert: ["#ff4458"],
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
  let o = "";
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === "#") d += `M${x} ${y}h1v1h-1z`;
      else if (ch === "o") o += `M${x} ${y}h1v1h-1z`;
    }),
  );
  const edge = o ? `<path d="${o}" fill="#140c1e"/>` : "";
  return { svg: `<svg viewBox="0 0 ${w} ${h}" width="${w * DOT}" height="${h * DOT}" shape-rendering="crispEdges">${edge}<path d="${d}" fill="${color}"/></svg>`, w: w * DOT, h: h * DOT };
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

/** A "!" pops up over someone's head (after `wait` ms) and holds a moment. */
function exclaim(over: Element, wait = 0) {
  const r = over.getBoundingClientRect();
  const { el, w, h } = spawn("alert", 0, 0);
  const x = Math.round(r.left + r.width / 2 - w / 2);
  const y = Math.round(r.top - h + 4);
  const at = (dy: number) => `translate(${x}px, ${y + dy}px)`;
  el.animate(
    [
      { transform: at(8), opacity: 0, easing: "steps(2, end)" },
      { transform: at(-4), opacity: 1, offset: 0.1, easing: "steps(1, end)" },
      { transform: at(0), opacity: 1, offset: 0.16, easing: "steps(1, end)" },
      { transform: at(0), opacity: 1, offset: 0.88, easing: "steps(1, end)" },
      { transform: at(0), opacity: 0 },
    ],
    { duration: 1200, delay: wait, fill: "both" },
  ).onfinish = () => el.remove();
}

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

/** Pixel glyphs puff out of `from` (after `wait` ms, from where it stands now). */
function burst(from: Element, kind: keyof typeof GLYPHS, count: number, wait = 0): boolean {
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
      { duration: 1400 + Math.random() * 600, delay: wait + i * (kind === "zed" ? 380 : 90), easing: "steps(10)", fill: "both" },
    ).onfinish = () => el.remove();
  }
  return false;
}
