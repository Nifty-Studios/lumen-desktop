// Moves a theme drawing's moving parts onto the GPU, the way a game draws sprites.
//
// The drawings are SVG, and Chromium (WebView2) can't hand an animation of an SVG part to the
// compositor: every frame it restyled and repainted the window on the main thread, so typing,
// clicks and navigation waited behind the clock hands and the steam. Here each moving part (an
// element the art marked with `p.move`, class `lm-*`) is lifted out into its own small HTML
// layer at exactly the same place, size and pivot, and its CSS animation runs on that layer.
// Transform and opacity animations on HTML layers run entirely on the compositor, so the drawing
// costs the main thread nothing after it's laid out once. The still parts stay in the original SVG.
//
// Geometry stays in the drawing's own units: a "stage" the size of the viewBox sits over the SVG,
// scaled to match it, so the keyframes' px (user units in the SVG) and the art's pivot points
// mean the same thing on the layers as they did in the drawing.

/** Classes that are markers, not animations. */
const STILL_CLASSES = new Set(["lm-light"]);
const SVG_NS = "http://www.w3.org/2000/svg";
const INHERITED = [
  "fill",
  "fill-opacity",
  "fill-rule",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
  "stroke-dashoffset",
  "font-family",
  "font-size",
  "font-weight",
  "letter-spacing",
  "text-anchor",
  "color",
  "visibility",
  "shape-rendering",
];
/** Effects on an ancestor that a lifted part couldn't keep: those parts stay in the SVG. */
const GROUP_EFFECTS = ["clip-path", "mask", "filter"];
/** Strokes and soft edges reach past getBBox(). */
const PAD = 6;

/** getScreenCTM() gives the older SVGMatrix, which can't transform points. */
const dm = (m: DOMMatrixInit) => DOMMatrix.fromMatrix(m);

const moves = (el: Element) => [...el.classList].some((c) => c.startsWith("lm-") && !STILL_CLASSES.has(c));
/** A character the art marked with `p.actor`: lifted whole onto one layer, so a story can move it. */
const actor = (el: Element) => el.hasAttribute("data-actor");

interface Part {
  el: SVGGraphicsElement;
  /** Bounds in the drawing's units. */
  box: { x: number; y: number; w: number; h: number };
  origin: { x: number; y: number };
  /** The parent's transform, in drawing units. */
  parent: DOMMatrix;
  children: Part[];
  /** A still piece lifted only because it's drawn over a moving one (see `lift`). */
  still?: boolean;
}

function liftable(el: Element, svg: SVGSVGElement): el is SVGGraphicsElement {
  if (!(el instanceof SVGGraphicsElement)) return false;
  for (let a: Element | null = el; a && a !== svg; a = a.parentElement) {
    if (a.closest("defs, clipPath, mask, pattern, symbol, marker")) return false;
    if (a !== el && GROUP_EFFECTS.some((p) => a!.hasAttribute(p) || (a as SVGElement).style?.getPropertyValue(p))) return false;
  }
  return true;
}

function measure(el: SVGGraphicsElement, toDrawing: DOMMatrix): Part | undefined {
  const own = el.getScreenCTM();
  const parentCtm = (el.parentElement as SVGGraphicsElement | null)?.getScreenCTM?.();
  if (!own || !parentCtm) return undefined;
  let b: DOMRect;
  try {
    b = el.getBBox();
  } catch {
    return undefined;
  }
  if (!b.width && !b.height) return undefined;
  const m = toDrawing.multiply(dm(own));
  const corners = [
    m.transformPoint(new DOMPoint(b.x, b.y)),
    m.transformPoint(new DOMPoint(b.x + b.width, b.y)),
    m.transformPoint(new DOMPoint(b.x, b.y + b.height)),
    m.transformPoint(new DOMPoint(b.x + b.width, b.y + b.height)),
  ];
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  const x = Math.min(...xs) - PAD;
  const y = Math.min(...ys) - PAD;
  const parent = toDrawing.multiply(dm(parentCtm));
  // The art gives the pivot in the parent's units (transform-box: view-box); default 0 0.
  const [ox = 0, oy = 0] = (el.style.transformOrigin || "0px 0px").split(/\s+/).map((v) => parseFloat(v) || 0);
  const origin = parent.transformPoint(new DOMPoint(ox, oy));
  return { el, box: { x, y, w: Math.max(...xs) + PAD - x, h: Math.max(...ys) + PAD - y }, origin: { x: origin.x, y: origin.y }, parent, children: [] };
}

/** Presentation the part inherited from its ancestors, so it looks the same outside them. */
function inherited(el: Element, svg: SVGSVGElement) {
  const attrs: Record<string, string> = {};
  let opacity = 1;
  let light = false;
  let poke: string | undefined;
  for (let a: Element | null = el.parentElement; a; a = a.parentElement) {
    for (const name of INHERITED) {
      const v = a.getAttribute(name);
      if (v !== null && !(name in attrs)) attrs[name] = v;
    }
    const o = a.getAttribute("opacity");
    if (o !== null) opacity *= parseFloat(o) || 0;
    if (a.classList.contains("lm-light")) light = true;
    poke ??= a.getAttribute("data-poke") ?? undefined;
    if (a === svg) break;
  }
  return { attrs, opacity, light, poke };
}

const overlaps = (a: Part["box"], b: Part["box"]) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** Where a moving part can reach: all the way round its pivot if it turns, a little way otherwise. */
function sweep(part: Part): Part["box"] {
  const { box, origin, el } = part;
  if ([...el.classList].some((c) => /^lm-(turn|spin)$/.test(c))) {
    const r = Math.max(...[[box.x, box.y], [box.x + box.w, box.y], [box.x, box.y + box.h], [box.x + box.w, box.y + box.h]].map(([x, y]) => Math.hypot(x! - origin.x, y! - origin.y)));
    return { x: origin.x - r, y: origin.y - r, w: 2 * r, h: 2 * r };
  }
  const grow = 8 + Math.max(box.w, box.h) * 0.1;
  return { x: box.x - grow, y: box.y - grow, w: box.w + 2 * grow, h: box.h + 2 * grow };
}

const px = (v: number) => `${Math.round(v * 100) / 100}px`;

interface Ctx {
  svg: SVGSVGElement;
  toDrawing: DOMMatrix;
  /** Every moving part, by element. */
  parts: Map<Element, Part>;
  boxes: Map<Element, Part | null>;
}

/**
 * What goes on one layer, in paint order: the moving parts directly inside `scope`, plus every
 * still piece of `scope` drawn over one of them (the pot in front of its trailing vine), and
 * anything drawn over those, and so on. On a layer everything sits above what stays in the SVG,
 * so lifting those pieces too keeps the drawing's order. They're marked, so copies of `scope`
 * leave them out.
 */
function plan(scope: Element, movers: Part[], ctx: Ctx): Part[] {
  const { svg, toDrawing, parts, boxes } = ctx;
  const lifted = new Set<Element>(movers.map((p) => p.el));
  const still: Part[] = [];
  const queue = [...movers];
  const measured = (el: Element) => {
    if (!boxes.has(el)) boxes.set(el, el instanceof SVGGraphicsElement && liftable(el, svg) ? (measure(el, toDrawing) ?? null) : null);
    return boxes.get(el)!;
  };
  const holdsPart = (el: Element) => [...parts.keys()].some((p) => el.contains(p));
  const consider = (el: Element, reach: Part["box"]) => {
    // Marks are unseen boxes the stories measure (where the car is parked): they stay put.
    if (lifted.has(el) || el.closest("defs") || el.hasAttribute("data-mark")) return;
    const m = measured(el);
    if (!m || !overlaps(m.box, reach)) return;
    if (holdsPart(el)) {
      for (const child of el.children) consider(child, reach);
      return;
    }
    lifted.add(el);
    const piece = { ...m, still: true, children: [] };
    still.push(piece);
    queue.push(piece);
  };
  for (let item = queue.shift(); item; item = queue.shift()) {
    const reach = item.still ? item.box : sweep(item);
    for (let node: Element = item.el; node !== scope && node.parentElement; node = node.parentElement)
      for (let sib = node.nextElementSibling; sib; sib = sib.nextElementSibling) consider(sib, reach);
  }
  for (const { el } of still) el.setAttribute("data-lm-part", "");
  return [...movers, ...still].sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}

function build(part: Part, ctx: Ctx, offset: { x: number; y: number }): HTMLDivElement {
  const { svg } = ctx;
  const { el, box, origin } = part;
  // Plan this part's own moving parts first, so the copy below leaves out what they take.
  const inner = part.still ? [] : plan(el, part.children, ctx);
  const layer = document.createElement("div");
  // The animation, its timing and its variables move to the layer.
  if (!part.still) layer.className = [...el.classList].filter((c) => c !== "lm-light").join(" ");
  const style = part.still ? document.createElement("div").style : el.style;
  layer.style.cssText = [
    "position:absolute",
    `left:${px(box.x - offset.x)}`,
    `top:${px(box.y - offset.y)}`,
    `width:${px(box.w)}`,
    `height:${px(box.h)}`,
    `transform-origin:${px(origin.x - box.x)} ${px(origin.y - box.y)}`,
    part.still ? "" : "will-change:transform,opacity",
    style.animationDelay ? `animation-delay:${style.animationDelay}` : "",
    style.animationDuration ? `animation-duration:${style.animationDuration}` : "",
    ...[...Array(style.length)].map((_, i) => style.item(i)).filter((p) => p.startsWith("--")).map((p) => `${p}:${style.getPropertyValue(p)}`),
  ]
    .filter(Boolean)
    .join(";");
  const { attrs, opacity, light, poke } = inherited(el, svg);
  const poked = el.getAttribute("data-poke") ?? poke;
  if (poked) layer.dataset.poke = poked;
  if (!part.still && actor(el)) layer.dataset.actor = el.getAttribute("data-actor")!;

  const sprite = document.createElementNS(SVG_NS, "svg");
  sprite.setAttribute("viewBox", `${box.x} ${box.y} ${box.w} ${box.h}`);
  sprite.setAttribute("width", String(box.w));
  sprite.setAttribute("height", String(box.h));
  sprite.style.cssText = "position:absolute;inset:0;overflow:visible;display:block";
  const g = document.createElementNS(SVG_NS, "g");
  const p = part.parent;
  g.setAttribute("transform", `matrix(${p.a} ${p.b} ${p.c} ${p.d} ${p.e} ${p.f})`);
  for (const [k, v] of Object.entries(attrs)) g.setAttribute(k, v);
  if (opacity !== 1) g.setAttribute("opacity", String(opacity));
  if (light) g.setAttribute("class", "lm-light");

  const clone = el.cloneNode(true) as SVGGraphicsElement;
  // What moves on its own, or sits over something that does, gets its own layer.
  for (const sub of clone.querySelectorAll("[data-lm-part]")) sub.remove();
  clone.removeAttribute("style");
  clone.removeAttribute("data-poke");
  clone.removeAttribute("data-lm-part");
  const keep = [...el.classList].filter((c) => STILL_CLASSES.has(c));
  if (keep.length) clone.setAttribute("class", keep.join(" "));
  else clone.removeAttribute("class");
  g.appendChild(clone);
  sprite.appendChild(g);
  layer.appendChild(sprite);
  for (const child of inner) layer.appendChild(build(child, ctx, box));
  return layer;
}

/**
 * Lifts the moving parts of the SVG inside `host` onto compositor layers. Returns a function that
 * takes the layers away and puts the drawing back as it was.
 */
export function liftMovingParts(host: HTMLElement): () => void {
  try {
    return lift(host);
  } catch (e) {
    // The drawing keeps its SVG animations: slower, but never a broken window.
    host.classList.remove("lm-measuring");
    console.error("Couldn't lift the drawing's moving parts", e);
    return () => {};
  }
}

function lift(host: HTMLElement): () => void {
  // Layers left from an earlier lift of this drawing go first; they are rebuilt below.
  for (const old of host.querySelectorAll(":scope > .lm-stage")) old.remove();
  const svg = host.querySelector(":scope > svg") as SVGSVGElement | null;
  if (!svg || typeof DOMMatrix === "undefined") return () => {};
  const vb = svg.viewBox.baseVal;
  if (!vb || !vb.width || !vb.height) return () => {};
  const ctm = svg.getScreenCTM();
  if (!ctm) return () => {};

  host.classList.add("lm-measuring"); // freezes every animation inside while measuring
  const ctx: Ctx = { svg, toDrawing: dm(ctm).inverse(), parts: new Map(), boxes: new Map() };
  for (const el of svg.querySelectorAll("[class*='lm-'], [data-actor]")) {
    if (!(moves(el) || actor(el)) || !liftable(el, svg)) continue;
    const part = measure(el, ctx.toDrawing);
    if (part) ctx.parts.set(el, part);
  }
  if (!ctx.parts.size) {
    host.classList.remove("lm-measuring");
    return () => {};
  }

  // Parts inside moving parts ride along on their parent's layer.
  const top: Part[] = [];
  for (const [el, part] of ctx.parts) {
    el.setAttribute("data-lm-part", "");
    let up: Element | null = el.parentElement;
    while (up && up !== svg && !ctx.parts.has(up)) up = up.parentElement;
    if (up && up !== svg) ctx.parts.get(up)!.children.push(part);
    else top.push(part);
  }
  const order = plan(svg, top, ctx);
  const stage = document.createElement("div");
  stage.className = "lm-stage";
  stage.style.cssText = `position:absolute;left:0;top:0;width:${vb.width}px;height:${vb.height}px;transform-origin:0 0;pointer-events:none`;
  for (const part of order) stage.appendChild(build(part, ctx, { x: 0, y: 0 }));
  host.classList.remove("lm-measuring");

  // The originals stay in the drawing, hidden and still, so nothing else in it moves. What they
  // were is kept, to put back when the layers go.
  const restore: [Element, string, string | null][] = [];
  const change = (el: Element, name: string, value: string) => {
    restore.push([el, name, el.getAttribute(name)]);
    el.setAttribute(name, value);
  };
  for (const { el } of order) change(el, "style", "display:none");
  for (const el of ctx.parts.keys()) change(el, "class", [...el.classList].filter((c) => !c.startsWith("lm-") || STILL_CLASSES.has(c)).join(" "));
  if (getComputedStyle(host).position === "static") host.style.position = "relative";
  host.appendChild(stage);

  // Keep the stage over the drawing as it's resized. The stage's own units are the drawing's, so
  // it takes the SVG's screen matrix, measured from the host's corner (both on screen, so a host
  // that is itself moving, as in its entrance, doesn't throw it off).
  const place = () => {
    const m = svg.getScreenCTM();
    if (!m) return;
    const r = host.getBoundingClientRect();
    stage.style.transform = `matrix(${m.a}, ${m.b}, ${m.c}, ${m.d}, ${m.e - r.left - host.clientLeft}, ${m.f - r.top - host.clientTop})`;
  };
  place();
  const observer = new ResizeObserver(place);
  observer.observe(svg);
  return () => {
    observer.disconnect();
    stage.remove();
    // Put the drawing back, so lifting it again (React runs effects twice in development) finds
    // every part. Otherwise the characters, still marked, were copied a second time from their
    // hidden originals, and the dragon seemed to stay put while it flew.
    for (const [el, name, value] of restore.reverse()) {
      if (value === null) el.removeAttribute(name);
      else el.setAttribute(name, value);
    }
    for (const el of svg.querySelectorAll("[data-lm-part]")) el.removeAttribute("data-lm-part");
  };
}
