// The little stories a theme's characters play when they're poked. Medieval: the knight and the
// princess send each other hearts (and his harp a few notes); dancing in a storm, she twirls away
// from him along the mud and spins back into his arms; the baby dragon puffs smoke; by the
// afternoon it has grown and flies a loop over the page, behind the writing, roaring, then lands
// by the knight again (at golden hour, full grown, twice the size). The dragon asleep on a dialog
// breathes out a "z". Cyberpunk: tap the courier eating at the counter and a thief slips out of
// the doorway and snatches her order box; she runs him down, they brawl in a cloud of dust, and
// she carries it back while he sees stars. Tap her car (or her, with her coffee) and she walks
// over and climbs in, and it flies her out over the page and off into the city behind the words,
// comes back round and settles at the kerb again; the cook's pot puffs steam; the robot cat purrs
// (or, asleep, breathes out a "z"); the drone rises on its rotors and settles.
//
// Everything here runs on the compositor (Web Animations on transforms and opacity) and moves in
// steps, like the art, and leaves nothing behind: each flyer and burst removes itself when done.

import { type ChasePiece, dayPart, type RidePiece, sceneChase, sceneFlyer, sceneFlyerBox, type SceneId, type SceneLook, sceneRide, type SceneSprite } from "@lumen/shared/scenes";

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
      // At the counter, a tap brings the thief; with her coffee, she's off for a ride.
      if (snatch(el, scene, look) || drive(el, scene, look)) return true;
      return burst(el, "heart", 2);
    case "car":
      return drive(el, scene, look) || burst(el, "heart", 2);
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

/** The clock the stories' animations run on (ms). */
const now = () => Number(document.timeline.currentTime ?? performance.now());

/**
 * Runs `hide` on every copy of the actors `names` in `drawing`, now and as more turn up, until the
 * returned function is called (which runs `show`, if given, on the copies there then). A drawing
 * is redrawn when the sky moves on (every minute, live) or the window is resized, and its fresh
 * copies would otherwise be back in the picture while a story is still playing them.
 */
function offstage(drawing: Element, names: string[], hide: (el: Element) => void, show?: (el: Element) => void): () => void {
  const pick = names.map((name) => `[data-actor="${name}"]`).join(",");
  const seen = new WeakSet<Element>();
  const sweep = () => {
    for (const el of drawing.querySelectorAll(pick))
      if (!seen.has(el)) {
        seen.add(el);
        hide(el);
      }
  };
  sweep();
  const watch = new MutationObserver(sweep);
  watch.observe(drawing, { childList: true, subtree: true });
  return () => {
    watch.disconnect();
    if (show) for (const el of drawing.querySelectorAll(pick)) show(el);
  };
}

// ---- the flight over the page (the dragon) ----------------------------------------------------

let flying = false;

/**
 * `size` scales the flyer to the one sitting there (whole numbers keep its pixels square);
 * `who` are the actors that leave the drawing while it's up (every copy of them).
 */
function flight(sitter: HTMLElement | SVGElement, scene: SceneId, look: SceneLook, size: number, who: string[], duration: number): boolean {
  if (flying || snatching || driving) return true;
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
  // Every copy of it in the drawing leaves its spot while it's up (a redrawn one too).
  const drawing = sitter.closest(".scene");
  sitter.classList.add("kd-away");
  const back = drawing ? offstage(drawing, who, (el) => el.classList.add("kd-away"), (el) => el.classList.remove("kd-away")) : () => {};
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
      sitter.classList.remove("kd-away");
      back();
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

// ---- the street stories (the city) -----------------------------------------------------------

/** A picture of a story on a layer over the page, and its foot (bottom middle) in screen pixels. */
interface Sprite {
  div: HTMLDivElement;
  fx: number;
  fy: number;
}

/** Puts one of a story's pictures on `layer`, `k` screen pixels to the drawing's unit, hidden until it's shown. */
function makeSprite(layer: HTMLElement, art: SceneSprite, k: number): Sprite {
  const w = art.width * k;
  const h = art.height * k;
  const div = document.createElement("div");
  div.className = "kd-flyer";
  div.style.width = `${w}px`;
  div.style.height = `${h}px`;
  div.style.opacity = "0";
  div.innerHTML = art.svg;
  const svg = div.querySelector("svg")!;
  svg.setAttribute("width", String(w));
  svg.setAttribute("height", String(h));
  div.style.transformOrigin = `${art.foot[0] * k}px ${art.foot[1] * k}px`;
  layer.appendChild(div);
  return { div, fx: art.foot[0] * k, fy: art.foot[1] * k };
}

/**
 * Plays a picture's beats along the street (its feet on `ground`, in the sheet's pixels): it
 * walks from one beat's place to the next a pixel of the art (`px`) at a time, turns and shows
 * or hides at a beat.
 */
function playBeats(sp: Sprite, beats: Beat[], total: number, ground: number, px: number) {
  const at = (x: number, face: number) => `translate(${Math.round(x - sp.fx)}px, ${Math.round(ground - sp.fy)}px) scale(${face}, 1)`;
  const moves: Keyframe[] = [];
  const shows: Keyframe[] = [];
  let face: 1 | -1 = beats[0]?.face ?? 1;
  let show = false;
  beats.forEach((beat, i) => {
    const next = beats[i + 1];
    const offset = Math.min(1, beat.at / total);
    // Arrive facing the old way, then turn on the spot.
    moves.push({ offset, transform: at(beat.x, face), easing: "steps(1, end)" });
    face = beat.face ?? face;
    const steps = next ? Math.max(1, Math.round(Math.abs(next.x - beat.x) / px)) : 1;
    moves.push({ offset, transform: at(beat.x, face), easing: `steps(${steps}, end)` });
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
}

/**
 * Takes the actors `names` out of the street `drawing` from `from` to `to` (ms of a story `total`
 * long that starts now), copies drawn while it plays included. Returns the function that stops
 * watching for those (call it when the story is over).
 */
function away(drawing: Element, names: string[], from: number, to: number, total: number): () => void {
  const start = now();
  const frames: Keyframe[] = [
    { opacity: 1, easing: "steps(1, end)" },
    { opacity: 0, offset: Math.max(0, from / total), easing: "steps(1, end)" },
    { opacity: 1, offset: Math.min(1, to / total) },
  ];
  return offstage(drawing, names, (el) => {
    el.animate(frames, { duration: total }).currentTime = Math.max(0, now() - start);
  });
}

/** Shows a picture over each of the spans given (ms of a story `total` long), all on one clock. */
function during(sp: Sprite, spans: [number, number][], total: number) {
  const frames: Keyframe[] = [{ offset: 0, opacity: 0, easing: "steps(1, end)" }];
  for (const [a, b] of spans) {
    frames.push({ offset: Math.max(0, a / total), opacity: 1, easing: "steps(1, end)" });
    frames.push({ offset: Math.min(1, b / total), opacity: 0, easing: "steps(1, end)" });
  }
  frames.push({ offset: 1, opacity: 0 });
  sp.div.animate(frames, { duration: total, fill: "both" });
}

// ---- the bag snatch ---------------------------------------------------------------------------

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
  if (snatching || flying || driving) return true;
  const drawing = el.closest(".scene");
  const bag = drawing?.querySelector<HTMLElement>('div[data-actor="bag"]');
  const her = drawing?.querySelector<HTMLElement>('div[data-actor="courier"]');
  const door = drawing?.querySelector('[data-mark="door"]')?.getBoundingClientRect();
  const sheet = el.closest(".scene-page")?.parentElement;
  const art = sceneChase(scene, look);
  if (!drawing || !art || !bag || !her || !sheet) return false;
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
  const sprite = (piece: ChasePiece) => makeSprite(layer, art[piece], k);
  const play = (sp: Sprite, beats: Beat[], total: number) => playBeats(sp, beats, total, ground, px);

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
  const stops: (() => void)[] = [];
  const hide = (names: string[], from: number, to: number, total: number) => stops.push(away(drawing, names, from, to, total));

  let total: number;
  if (quiet) {
    // In calm motion: no chase. He's there by the box, takes it, a cloud, and it's back.
    total = 2600;
    const x = bagX + 10 * px;
    play(sneak, [{ at: 0, x, show: true, fade: 240 }, { at: 700, x, show: false }], total);
    play(flee, [{ at: 0, x }, { at: 700, x, show: true }, { at: 1000, x, show: false }], total);
    play(brawl, [{ at: 0, x: x - 8 * px }, { at: 1000, x: x - 8 * px, show: true }, { at: 2200, x: x - 8 * px, show: false }], total);
    hide(["bag"], 700, 2200, total);
    hide(["courier"], 1000, 2200, total);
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
    hide(["bag"], t2 - 150, t6, total);
    hide(["courier"], t2 + 250, t6, total);
    exclaim(her, t2 - 100);
    burst(brawl.div, "smoke", 5, t3 + 80);
    burst(cheer.div, "heart", 3, t4 + 200);
  }
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    for (const stop of stops) stop();
    layer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 240, fill: "forwards", easing: "steps(3)" }).onfinish = () => layer.remove();
    snatching = false;
  };
  window.setTimeout(finish, total + 100);
  return true;
}

// ---- her ride over the page ------------------------------------------------------------------

let driving = false;

/**
 * The courier takes her car out over the page. From the counter (her coffee, or her noodles)
 * she walks over to it, the door swings up, she climbs in and it swings down; the fans roar and it
 * lifts off the road in a puff of smoke, flies out over the page and away into the city behind
 * the words, comes round and back over the stall, and settles at the kerb; the door goes up, she
 * climbs out and walks back, and it comes down behind her. At golden hour she's at the wheel
 * already with the door up: it comes down for the ride and goes up again after. The pictures
 * come from the theme (`sceneRide`, all facing left; the car's share one canvas, the box the
 * street drawing marks `car`), at its scale, moving a pixel of the art at a time; everything is
 * on the animations' own clock, none of it on timers.
 */
function drive(el: HTMLElement | SVGElement, scene: SceneId, look: SceneLook): boolean {
  if (driving || snatching || flying) return true;
  const drawing = el.closest(".scene");
  const mark = drawing?.querySelector('[data-mark="car"]');
  const sheet = el.closest(".scene-page")?.parentElement;
  const art = sceneRide(scene, look);
  if (!drawing || !mark || !sheet || !art) return false;
  const her = drawing.querySelector<HTMLElement>('div[data-actor="courier"]');
  const home = sheet.getBoundingClientRect();
  const spot = mark.getBoundingClientRect();
  if (!spot.width) return false;
  driving = true;

  const px = spot.width / 80; // one pixel of the art (the car's canvas is 80 wide)
  const k = px / 2; // screen pixels per unit of the drawing
  const ground = spot.bottom - home.top; // the car's canvas stands on it (its glow on the road)
  const kerb = ground - 10 * px; // the sidewalk, where she walks
  const carX = spot.left + spot.width / 2 - home.left;
  const doorX = spot.left + 55 * px - home.left; // where she stands to climb in
  const inside = !her; // at golden hour she's at the wheel already
  const seat = her ? her.getBoundingClientRect() : null;
  const from = seat ? seat.left + seat.width / 2 - home.left : doorX;

  const front = document.createElement("div");
  front.className = "kd-flight is-front";
  const behind = document.createElement("div");
  behind.className = "kd-flight";
  sheet.append(behind, front);
  const sprite = (piece: RidePiece, layer: HTMLElement = front) => makeSprite(layer, art[piece], k);
  /** A picture of the car, standing where it's parked, shown over the spans given. */
  const pose = (piece: RidePiece, spans: [number, number][], total: number) => {
    const sp = sprite(piece);
    sp.div.style.transform = `translate(${Math.round(carX - sp.fx)}px, ${Math.round(ground - sp.fy)}px)`;
    during(sp, spans, total);
    return sp;
  };

  const stops: (() => void)[] = [];
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    for (const stop of stops) stop();
    front.remove();
    behind.remove();
    driving = false;
  };

  // In calm motion there's no ride: the door just goes up and comes down again.
  if (reduce()) {
    const total = 1800;
    if (inside) {
      pose("seated", [[0, 300], [1500, total]], total);
      pose("closing", [[300, 450], [1350, 1500]], total);
      pose("ready", [[450, 1350]], total);
    } else {
      pose("parked", [[0, 300], [1500, total]], total);
      pose("opening", [[300, 450], [1350, 1500]], total);
      pose("open", [[450, 1350]], total);
    }
    stops.push(away(drawing, ["car"], 0, total, total));
    front.animate([{ opacity: 1 }, { opacity: 1 }], { duration: total }).onfinish = finish;
    window.setTimeout(finish, total + 1000);
    return true;
  }

  // The beats (ms). Getting in: she walks to the door (22 ms a pixel of the art), it opens, she
  // climbs in, it closes. Getting out is the same backwards, and she turns round at the end to
  // face the way she was.
  const walk = Math.round((Math.abs(from - doorX) / px) * 22);
  const t1 = inside ? 0 : walk; // at the door (or, at golden hour, already in)
  const shut = inside ? 450 : t1 + 1400; // the door is down, the fans spin up
  const t2 = shut + 700; // the lift
  const up = 12 * px;
  const t3 = t2 + 520; // up: the flight starts
  const F = 7200;
  const t4 = t3 + F; // back over the kerb
  const t5 = t4 + 520; // down
  const out = t5 + 300; // the door starts up again
  const back = out + 900 + walk; // she's back where she was (turning round to it)
  const total = inside ? out + 450 : Math.max(back + 150, out + 1250) + 100;

  // The car's pictures, one at a time where it's parked; "ready" also lifts and lands.
  if (inside) {
    pose("seated", [[0, 300], [out + 150, total]], total);
    pose("closing", [[300, 450], [out, out + 150]], total);
  } else {
    pose("parked", [[0, t1 + 150], [out + 1250, total]], total);
    pose("opening", [[t1 + 150, t1 + 300], [out + 1100, out + 1250]], total);
    pose("open", [[t1 + 300, t1 + 600], [out + 750, out + 1100]], total);
    pose("step", [[t1 + 600, t1 + 900], [out + 450, out + 750]], total);
    pose("seated", [[t1 + 900, t1 + 1250], [out + 150, out + 450]], total);
    pose("closing", [[t1 + 1250, shut], [out, out + 150]], total);
  }
  const ready = sprite("ready");
  const at = (dy: number) => `translate(${Math.round(carX - ready.fx)}px, ${Math.round(ground - ready.fy - dy)}px)`;
  const lift = Math.max(1, Math.round(up / px));
  ready.div.style.transform = at(0);
  ready.div.animate(
    [
      { offset: 0, transform: at(0), easing: "steps(1, end)" },
      { offset: t2 / total, transform: at(0), easing: `steps(${lift}, end)` },
      { offset: t3 / total, transform: at(up), easing: "steps(1, end)" },
      { offset: t4 / total, transform: at(up), easing: `steps(${lift}, end)` },
      { offset: t5 / total, transform: at(0), easing: "steps(1, end)" },
      { offset: 1, transform: at(0) },
    ],
    { duration: total, fill: "both" },
  );
  during(ready, [[shut, t3], [t4, out]], total);
  // Smoke off the road as it lifts and lands.
  for (const x of [17, 63]) {
    puffAt(spot.left + x * px, spot.top + 46 * px, "smoke", 3, t2 - 120);
    puffAt(spot.left + x * px, spot.top + 46 * px, "smoke", 3, t4 + 260);
  }

  // Her, walking over and back.
  if (!inside) {
    const walker = sprite("walk");
    const standing = sprite("stand");
    const play = (sp: Sprite, beats: Beat[]) => playBeats(sp, beats, total, kerb, px);
    play(walker, [{ at: 0, x: from, face: 1, show: true }, { at: t1, x: doorX, show: false }, { at: out + 900, x: doorX, face: -1, show: true }, { at: back, x: from, show: false }]);
    play(standing, [{ at: 0, x: doorX, face: 1 }, { at: t1, x: doorX, show: true }, { at: t1 + 600, x: doorX, show: false }, { at: out + 750, x: doorX, face: -1, show: true }, { at: out + 900, x: doorX, show: false }, { at: back, x: from, face: 1, show: true }, { at: back + 150, x: from, show: false }]);
  }
  stops.push(away(drawing, ["car"], 0, total, total));
  if (her) stops.push(away(drawing, ["courier"], 0, back + 150, total));

  // The flight: out over the page and off behind the words into the city (smaller as it goes),
  // round, and back over the stall to the kerb. Two copies of the car take turns, one in front
  // of the words and one behind them; it comes forward again past the words, before the stall.
  {
    const W = home.width;
    const H = home.height;
    const O = [40 * px, 34 * px] as const; // the car's middle, on its canvas
    const L: [number, number] = [carX - spot.width / 2 + O[0], ground - spot.height + O[1] - up];
    const route: [number, number][] = [
      L,
      [L[0] - 110, L[1] - 60],
      [W * 0.48, H * 0.36],
      [W * 0.2, H * 0.22],
      [W * 0.1, H * 0.12],
      [W * 0.36, H * 0.08],
      [W * 0.66, H * 0.12],
      [Math.min(W - 120, L[0] + 110), L[1] - 160],
      [L[0] + 50, L[1] - 50],
      L,
    ];
    const line = smooth(route, 16);
    const lens = [0];
    for (let i = 1; i < line.length; i++) lens.push(lens[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]));
    const length = lens[lens.length - 1]!;
    const pointAt = (d: number): [number, number] => {
      let i = 1;
      while (i < lens.length - 1 && lens[i]! < d) i++;
      const t = (d - lens[i - 1]!) / Math.max(1e-6, lens[i]! - lens[i - 1]!);
      return [line[i - 1]![0] + (line[i]![0] - line[i - 1]![0]) * t, line[i - 1]![1] + (line[i]![1] - line[i - 1]![1]) * t];
    };
    // Slow off the kerb and slow back onto it; far away (half size) through the middle.
    const ease = (t: number) => t * t * (3 - 2 * t);
    const depth = (f: number) => (f < 0.1 ? 1 : f < 0.3 ? 1 - 0.5 * ease((f - 0.1) / 0.2) : f < 0.7 ? 0.5 : f < 0.9 ? 0.5 + 0.5 * ease((f - 0.7) / 0.2) : 1);
    const N = 140;
    const spots = Array.from({ length: N + 1 }, (_, j) => pointAt(length * (0.5 - 0.5 * Math.cos((Math.PI * j) / N))));
    let face = 1;
    const frames: Keyframe[] = [];
    let farFrom = 0;
    let farTo = 0;
    spots.forEach(([x, y], j) => {
      const f = j / N;
      const [ax, ay] = spots[Math.max(0, j - 2)]!;
      const [bx, by] = spots[Math.min(N, j + 2)]!;
      const dx = bx - ax;
      const dy = by - ay;
      if (Math.abs(dx) > 2) face = dx < 0 ? 1 : -1; // it faces left as drawn
      // Nose up as it climbs, down as it dives, in whole steps; level for the last stretch in.
      const tilt = f > 0.92 ? 0 : Math.round(Math.max(-10, Math.min(10, (-dy / Math.max(12, Math.abs(dx))) * 10)) / 5) * 5;
      const sc = Math.round(depth(f) * 20) / 20;
      if (!farFrom && sc < 0.8) farFrom = f;
      if (farFrom && !farTo && f >= 0.74) farTo = f;
      frames.push({ offset: (t3 + f * F) / total, transform: `translate(${Math.round(x - O[0])}px, ${Math.round(y - O[1])}px) scale(${face * sc}, ${sc}) rotate(${tilt}deg)` });
    });
    const edges: Keyframe[] = [{ offset: 0, transform: frames[0]!.transform }, ...frames, { offset: 1, transform: frames[frames.length - 1]!.transform }];
    const fly = (layer: HTMLElement, spans: [number, number][]) => {
      const sp = sprite("fly", layer);
      sp.div.style.transformOrigin = `${O[0]}px ${O[1]}px`;
      sp.div.animate(edges, { duration: total, fill: "both" });
      during(sp, spans, total);
      // The boost as it pulls away over the page.
      sp.div.querySelector(".kd-fire")?.animate(
        [
          { opacity: 0, easing: "steps(1, end)" },
          { opacity: 1, offset: (t3 + 0.05 * F) / total, easing: "steps(1, end)" },
          { opacity: 0, offset: (t3 + 0.34 * F) / total },
        ],
        { duration: total, fill: "both" },
      );
    };
    const far = [t3 + farFrom * F, t3 + farTo * F] as const;
    fly(front, [[t3, far[0]], [far[1], t4]]);
    fly(behind, [[far[0], far[1]]]);
  }

  // When it's all over, the street has its car (and her) back. (The timer only covers a page
  // that went away mid-ride, whose animations never finish.)
  front.animate([{ opacity: 1 }, { opacity: 1 }], { duration: total }).onfinish = finish;
  window.setTimeout(finish, total + 1000);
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
  return puffAt(x, y, kind, count, wait);
}

/** Pixel glyphs puff out of a point of the window (after `wait` ms). */
function puffAt(x: number, y: number, kind: keyof typeof GLYPHS, count: number, wait = 0): boolean {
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
