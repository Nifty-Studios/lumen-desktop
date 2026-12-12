// Reading mode, in the Reading section: the document over the theme, inside the page's glass
// (left of the theme's art and above its floor), with the section's panel beside it; Full screen
// empties the window to the sky, the theme and the document, nothing else. Paged like a book
// (two pages side by side when there's room), turned with the arrow keys, a click on either
// side, the wheel or the slider. The controls fade while reading and come back with the mouse;
// the settings button in the corner stays (look, text size, spacing, typeface, pages, theme,
// light or dark), so nothing needs leaving the book to change.
//
// Two looks, the same as the page's own (`format.reading`):
// - Lumen: the words on soft glass in the theme's colours, at a size the reader picks (a PDF is
//   converted into text first, with the loader, if it wasn't yet);
// - Original: white pages; a PDF's own pages drawn by pdf.js.
//
// Where the reader stops is kept on this device (`lumen.reading`) and the document goes to the
// top of the recent list; opening it again goes back there.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { lumen } from "../../db/client";
import { useLive } from "../../data/hooks";
import { getBlock, pageTitle } from "../../data/workspace";
import { convertPdfPage, documentKind } from "../../lib/openFile";
import { openPdfDoc } from "../../lib/pdf";
import { pageHtml } from "../../lib/reader";
import { readingOf, setReading } from "../../lib/reading";
import type { ConvertProgress } from "../../lib/pdfConvert";
import { Icon } from "../Icon";
import { Popover, Segmented } from "../ui";
import { SCENES, type SceneId } from "@lumen/shared/scenes";
import { useAmbient } from "../../ambient/AmbientProvider";
import { LiftingStatus } from "./LiftingWords";
import { channelFor, followedLook, lookNow, memberOf, sharesTheme } from "@lumen/shared/client";
import { useChannels } from "../friends/data";
import { Face, ReadTogether } from "../friends/ReadTogether";
import "./reader.css";

const SIZE_KEY = "lumen.readerSize";
const LEADING_KEY = "lumen.readerLeading";
const FONT_KEY = "lumen.readerFont";
/** Line spacing for Lumen's text. */
const LEADINGS = { snug: 1.45, comfy: 1.66, airy: 1.9 } as const;
type Leading = keyof typeof LEADINGS;
/** Typefaces for Lumen's text. */
const FONTS = { serif: "var(--font-serif)", sans: "var(--font-sans)" } as const;
type Face = keyof typeof FONTS;
/** The theme's floor along the bottom of the page (Scene.tsx SCENE_FLOOR_HEIGHT), kept clear. */
const FLOOR = 64;

/**
 * Where the reading pages go: inside the page's glass (`sheet`, the pane the reader is in), left
 * of the theme's art on its right and above its floor, so the theme stays whole around the words.
 * The whole window if there's no page.
 */
function useFrame(anchor: HTMLElement | null) {
  const measure = () => {
    const sheet = anchor?.closest<HTMLElement>("main.sheet") ?? document.querySelector<HTMLElement>("main.sheet");
    if (!sheet) return { left: 0, top: 48, width: window.innerWidth, height: window.innerHeight - 48 };
    const r = sheet.getBoundingClientRect();
    const rail = parseFloat(sheet.style.getPropertyValue("--scene-rail")) || 0;
    const floor = sheet.querySelector(".scene-floor") ? FLOOR : 0;
    return { left: r.left, top: r.top, width: Math.max(320, r.width - rail), height: Math.max(320, r.height - floor) };
  };
  const [frame, setFrame] = useState(measure);
  useLayoutEffect(() => {
    const update = () =>
      setFrame((f) => {
        const n = measure();
        return n.left === f.left && n.top === f.top && n.width === f.width && n.height === f.height ? f : n;
      });
    update();
    const ro = new ResizeObserver(update);
    const sheet = anchor?.closest("main.sheet") ?? document.querySelector("main.sheet");
    if (sheet) ro.observe(sheet);
    window.addEventListener("resize", update);
    // The theme's art sets its width a moment after it draws.
    const t = window.setInterval(update, 1000);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", update);
      window.clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anchor]);
  return frame;
}
const SIZES = [15, 16.5, 18, 19.5, 21, 23, 25.5, 28];
/** How the pages are laid out: side by side, turned like a book, or one long scroll downwards. */
type Flowing = "pages" | "scroll";
const FLOW_KEY = "lumen.readerFlow";
/** A PDF on white: its printed pages, or Lumen's remade text set on white paper. */
const PAPER_TEXT_KEY = "lumen.readerPaperText";

interface Props {
  pageId: string;
  /** Back to the Reading section's start. */
  onClose: () => void;
  onEdit: () => void;
}

/** Where the reader is: page `view` of `views` (a view is one page, or two side by side). */
interface Spot {
  view: number;
  views: number;
  /** The page shown first (from 0) and the page count: the same as the view for text, not for a PDF two pages at a time. */
  page: number;
  pages: number;
  /** Pages shown at once (1, or 2 side by side). */
  per: number;
}

export function Reader(props: Props) {
  // The reader is drawn over the window (fixed, from the shell) and placed on its pane's glass:
  // this empty box in the pane says which pane that is.
  const [anchor, setAnchor] = useState<HTMLDivElement | null>(null);
  const shell = anchor?.closest<HTMLElement>(".shell") ?? null;
  return (
    <div ref={setAnchor} className="absolute inset-0" aria-hidden>
      {anchor && shell && createPortal(<ReaderOver {...props} anchor={anchor} shell={shell} />, shell)}
    </div>
  );
}

function ReaderOver({ pageId, onClose, onEdit, anchor, shell }: Props & { anchor: HTMLElement; shell: HTMLElement }) {
  const page = useLive(() => getBlock(pageId), [pageId]);
  const saved = useLive(async () => (await lumen.reading.get(pageId)) ?? null, [pageId]);
  const format = (page?.format ?? {}) as Record<string, unknown>;
  const look = readingOf(format) === "theme" ? "lumen" : "paper";
  const kind = documentKind(format);
  const isPdf = kind === "pdf";
  const converted = !!(format.converted as { failed?: boolean } | undefined) && !(format.converted as { failed?: boolean }).failed;
  const [sizeIndex, setSizeIndex] = useState(() => Math.max(0, Math.min(SIZES.length - 1, Number(localStorage.getItem(SIZE_KEY) ?? 3))));
  const [spot, setSpot] = useState<Spot | null>(null);
  const [idle, setIdle] = useState(false);
  const [contents, setContents] = useState<HTMLElement | null>(null);
  const [headings, setHeadings] = useState<{ text: string; level: number; view: number }[]>([]);
  const jump = useRef<(view: number) => void>(() => {});
  const frame = useFrame(anchor);
  // Full screen: the app's controls and words step aside, the theme stays (reader.css).
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!full) return;
    shell.dataset.reading = "";
    return () => void delete shell.dataset.reading;
  }, [full, shell]);
  const [flow, setFlowState] = useState<Flowing>(() => (localStorage.getItem(FLOW_KEY) === "scroll" ? "scroll" : "pages"));
  const [paperText, setPaperTextState] = useState(() => localStorage.getItem(PAPER_TEXT_KEY) === "1");
  const [settings, setSettings] = useState<HTMLElement | null>(null);
  const [leading, setLeadingState] = useState<Leading>(() => {
    const v = localStorage.getItem(LEADING_KEY);
    return v === "snug" || v === "airy" ? v : "comfy";
  });
  const [face, setFaceState] = useState<Face>(() => (localStorage.getItem(FONT_KEY) === "sans" ? "sans" : "serif"));
  const setLeading = (v: Leading) => {
    setLeadingState(v);
    localStorage.setItem(LEADING_KEY, v);
  };
  const setFace = (v: Face) => {
    setFaceState(v);
    localStorage.setItem(FONT_KEY, v);
  };
  /** What the text's pages depend on besides its size: counted again when it changes. */
  const typo = `${leading}|${face}`;
  const setFlow = (f: Flowing) => {
    setFlowState(f);
    localStorage.setItem(FLOW_KEY, f);
  };
  const setPaperText = (on: boolean) => {
    setPaperTextState(on);
    localStorage.setItem(PAPER_TEXT_KEY, on ? "1" : "0");
  };
  const title = page ? pageTitle(page) : "";

  // Reading together: the channel for this book, a friend's theme while it's followed, this
  // person's own look sent out while it's the channel's, and their progress.
  const { channels, me } = useChannels();
  const channel = useMemo(() => channelFor(channels, pageId, me), [channels, pageId, me]);
  const joined = !!channel && !channel.closed_at && memberOf(channel, me)?.status === "joined";
  const [together, setTogether] = useState<HTMLElement | null>(null);
  const { borrow, own, sky } = useAmbient();
  const followKey = JSON.stringify(followedLook(channel, me) ?? null);
  useEffect(() => borrow(JSON.parse(followKey)), [followKey, borrow]);
  useEffect(() => () => borrow(null), [borrow]);
  const sharing = channel && sharesTheme(channel, me) ? channel.id : null;
  const outKey = JSON.stringify(lookNow(own, sky));
  useEffect(() => {
    if (sharing) lumen.channels.shareLook(sharing, JSON.parse(outKey));
  }, [sharing, outKey]);
  const friendsHere = channel ? channel.members.filter((m) => m.user.id !== me && m.status === "joined") : [];

  // The controls hide a moment after the mouse stops.
  useEffect(() => {
    let t = 0;
    const wake = () => {
      setIdle(false);
      window.clearTimeout(t);
      t = window.setTimeout(() => setIdle(true), 2600);
    };
    wake();
    window.addEventListener("mousemove", wake);
    window.addEventListener("mousedown", wake);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("mousedown", wake);
    };
  }, []);

  // A new look lays the pages out again: its spot comes from it.
  useEffect(() => setSpot(null), [look, flow, paperText]);

  // Remember the spot (a moment after the page stops turning).
  useEffect(() => {
    if (!page || !spot) return;
    const t = window.setTimeout(() => {
      void lumen.reading.remember({
        pageId,
        title,
        kind,
        look,
        progress: spot.views > 1 ? spot.view / (spot.views - 1) : 0,
        page: spot.page,
        pages: spot.pages,
      });
      if (joined && channel)
        lumen.channels.progress(channel.id, {
          progress: spot.views > 1 ? spot.view / (spot.views - 1) : 0,
          position: spot.pages > 1 ? `Page ${spot.page + 1} of ${spot.pages}` : undefined,
          finished: spot.views > 1 && spot.view >= spot.views - 1,
        });
    }, 500);
    return () => window.clearTimeout(t);
  }, [spot, page, pageId, title, kind, look, joined, channel?.id]);

  const at: Spot = spot ?? { view: 0, views: 1, page: 0, pages: 1, per: 1 };
  const turn = useCallback((by: number) => jump.current(Math.max(0, Math.min(at.views - 1, at.view + by))), [at.view, at.views]);

  useEffect(() => {
    let wheelAt = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof Element && e.target.closest("input,textarea,[contenteditable=true]")) return;
      if (e.key === "Escape") {
        // An open panel closes first (its own Esc), then full screen, then the book.
        if (settings || contents) return;
        return void (full ? setFull(false) : onClose());
      }
      // Keys typed in the side panel (a search box, a list) are theirs.
      if (!full && e.target instanceof Element && e.target.closest("aside") ) return;
      else if (e.key === "ArrowRight" || e.key === "PageDown" || (e.key === " " && !e.shiftKey)) turn(1);
      else if (e.key === "ArrowLeft" || e.key === "PageUp" || (e.key === " " && e.shiftKey)) turn(-1);
      else if (e.key === "Home") jump.current(0);
      else if (e.key === "End") jump.current(at.views - 1);
      else if ((e.key === "+" || e.key === "=") && (look === "lumen" || !isPdf || paperText)) setSize(sizeIndex + 1);
      else if (e.key === "-" && (look === "lumen" || !isPdf || paperText)) setSize(sizeIndex - 1);
      else return;
      e.preventDefault();
    };
    const onWheel = (e: WheelEvent) => {
      if (e.target instanceof Element && e.target.closest(".reader-scroll")) return;
      // Only the wheel over the pages turns them (the side panel scrolls itself).
      if (!(e.target instanceof Element && e.target.closest(".reader-frame"))) return;
      const now = Date.now();
      if (now - wheelAt < 380 || Math.abs(e.deltaY) < 8) return;
      wheelAt = now;
      turn(e.deltaY > 0 ? 1 : -1);
    };
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("wheel", onWheel, { passive: true });
    return () => {
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("wheel", onWheel);
    };
  });

  const setSize = (i: number) => {
    const next = Math.max(0, Math.min(SIZES.length - 1, i));
    setSizeIndex(next);
    localStorage.setItem(SIZE_KEY, String(next));
  };

  if (!page || saved === undefined) return <div className="reader" data-full={full || undefined} />;

  // Words laid out by Lumen (on the theme, or on white): everything but a PDF's printed pages.
  const asText = look === "lumen" || !isPdf || paperText;
  // A PDF read as Lumen text that hasn't been converted yet: convert it first.
  const needsConverting = asText && isPdf && !converted && !(format.converted as { failed?: boolean } | undefined)?.failed;
  const toOriginal = () => {
    setPaperText(false);
    void setReading(pageId, "paper");
  };
  // Start where the reader stopped, in the same look; otherwise from the beginning.
  const start = saved && saved.look === look ? saved : null;

  return (
    <div
      className={`reader reader-${look}`}
      data-idle={idle || undefined}
      data-full={full || undefined}
      style={{ ["--reader-leading" as string]: String(LEADINGS[leading]), ["--reader-font" as string]: FONTS[face] }}
    >
      <div className="reader-frame absolute" style={frame}>
      {needsConverting ? (
        <Converting pageId={pageId} onBack={onClose} onOriginal={toOriginal} />
      ) : !asText ? (
        flow === "scroll" ? (
          <PdfScroll key="pdf-scroll" page={page.format.pdf as unknown as { id: string }} start={start} onSpot={setSpot} jumpRef={jump} />
        ) : (
          <PdfPages key="pdf-pages" page={page.format.pdf as unknown as { id: string }} start={start} onSpot={setSpot} jumpRef={jump} />
        )
      ) : flow === "scroll" ? (
        <TextScroll key="text-scroll" pageId={pageId} version={page.last_edited_time} size={SIZES[sizeIndex]!} typo={typo} start={start} onSpot={setSpot} jumpRef={jump} onHeadings={setHeadings} />
      ) : (
        <Flow key="text-pages" pageId={pageId} version={page.last_edited_time} size={SIZES[sizeIndex]!} typo={typo} start={start} onSpot={setSpot} jumpRef={jump} onHeadings={setHeadings} />
      )}

      {/* Turning by clicking either side (not while scrolling). */}
      {!needsConverting && flow === "pages" && (
        <>
          <button className="reader-side reader-chrome absolute top-16 bottom-20 left-0 grid w-[6vw] min-w-[48px] place-items-center text-muted" onClick={() => turn(-1)} aria-label="Previous page" disabled={at.view === 0}>
            <Icon name="chevron-left" size={30} />
          </button>
          <button className="reader-side reader-chrome absolute top-16 right-0 bottom-20 grid w-[6vw] min-w-[48px] place-items-center text-muted" onClick={() => turn(1)} aria-label="Next page" disabled={at.view >= at.views - 1}>
            <Icon name="chevron-right" size={30} />
          </button>
        </>
      )}

      {/* The controls. */}
      <div className="reader-chrome reader-chrome-top absolute inset-x-0 top-3 flex items-center gap-2 px-4">
        <button onClick={() => (full ? setFull(false) : onClose())} className="glass flex h-9 items-center gap-1.5 rounded-xl px-3 text-[13.5px] hover:brightness-110" title={full ? "Leave full screen (Esc)" : "Back to Reading (Esc)"}>
          <Icon name="arrow-left" size={16} /> {full ? "Back" : "Library"}
        </button>
        <div className="min-w-0 flex-1 px-3 text-center">
          <div className="truncate font-serif text-[15px] font-semibold">{title}</div>
          {!needsConverting && (
            <div className="text-[12px] text-muted">
              {flow === "scroll" && asText ? `${Math.round((at.view / Math.max(1, at.views - 1)) * 100)}% read` : at.pages <= 1 ? "One page" : at.per > 1 && at.page + 1 < at.pages ? `Pages ${at.page + 1}–${at.page + 2} of ${at.pages}` : `Page ${at.page + 1} of ${at.pages}`}
            </div>
          )}
        </div>
        {headings.length > 0 && asText && !needsConverting && (
          <button onClick={(e) => setContents(contents ? null : e.currentTarget)} className="glass grid h-9 w-9 place-items-center rounded-xl hover:brightness-110" title="Contents">
            <Icon name="list" size={16} />
          </button>
        )}
        <button
          onClick={(e) => setTogether(together ? null : e.currentTarget)}
          className="glass flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-[13px] hover:brightness-110"
          title="Read together"
          aria-label="Read together"
        >
          {friendsHere.length ? (
            <span className="flex -space-x-1.5">
              {friendsHere.slice(0, 3).map((m) => (
                <Face key={m.user.id} name={m.user.name} id={m.user.id} size={20} ring />
              ))}
            </span>
          ) : (
            <Icon name="users" size={16} />
          )}
          {channel && memberOf(channel, me)?.status === "invited" ? <span className="h-2 w-2 rounded-full bg-accent" /> : !friendsHere.length && <span>Together</span>}
        </button>
        <button onClick={() => setFull(!full)} className="glass grid h-9 w-9 place-items-center rounded-xl hover:brightness-110" title={full ? "Leave full screen (Esc)" : "Full screen"}>
          <Icon name={full ? "minimize-2" : "maximize-2"} size={16} />
        </button>
        <button onClick={onEdit} className="flex h-9 items-center gap-1.5 rounded-xl bg-accent px-3.5 text-[13.5px] font-medium text-accent-fg hover:brightness-110" title="Open it to edit">
          <Icon name="pencil" size={15} /> Edit
        </button>
      </div>

      {!needsConverting && at.views > 1 && (
        <div className="reader-chrome reader-chrome-bottom absolute inset-x-0 bottom-5 flex justify-center px-6">
          <div className="glass flex w-[min(560px,80vw)] items-center gap-3 rounded-2xl px-4 py-2.5">
            <div className="relative flex flex-1">
            {/* Friends in the channel, where they are in the book. */}
            {joined &&
              friendsHere.map((m) => (
                <span
                  key={m.user.id}
                  className="reader-friend pointer-events-auto absolute -top-6 -translate-x-1/2"
                  style={{ left: `${Math.round(m.progress * 100)}%` }}
                  title={`${m.user.name} · ${m.finished_at ? "finished" : m.position ?? `${Math.round(m.progress * 100)}%`}`}
                >
                  <Face name={m.user.name} id={m.user.id} size={18} ring />
                </span>
              ))}
            <input
              type="range"
              className="reader-range flex-1"
              min={0}
              max={at.views - 1}
              value={at.view}
              style={{ ["--fill" as string]: `${(at.view / Math.max(1, at.views - 1)) * 100}%` }}
              onChange={(e) => jump.current(Number(e.target.value))}
              aria-label="Go to page"
            />
            </div>
            <span className="w-11 text-right text-[12px] text-muted tabular-nums">{Math.round((at.view / Math.max(1, at.views - 1)) * 100)}%</span>
          </div>
        </div>
      )}

      {/* Settings in the corner: it stays while the rest fades, so changes never mean leaving the book. */}
      <button
        onClick={(e) => setSettings(settings ? null : e.currentTarget)}
        className="reader-corner glass absolute right-4 bottom-4 grid h-10 w-10 place-items-center rounded-xl hover:brightness-110"
        data-open={settings ? "" : undefined}
        title="Reading settings"
        aria-label="Reading settings"
      >
        <Icon name="settings" size={17} />
      </button>
      </div>

      {settings && (
        <Popover anchor={settings} onClose={() => setSettings(null)} align="end" width={320}>
          <ReadingSettings
            look={look}
            onLook={(v) => void setReading(pageId, v === "lumen" ? "theme" : "paper")}
            pdf={isPdf}
            paperText={paperText}
            onPaperText={setPaperText}
            text={asText && !needsConverting}
            sizeIndex={sizeIndex}
            onSize={setSize}
            leading={leading}
            onLeading={setLeading}
            face={face}
            onFace={setFace}
            flow={flow}
            onFlow={setFlow}
          />
        </Popover>
      )}

      {together && (
        <Popover anchor={together} onClose={() => setTogether(null)} align="end" width={340}>
          <div className="reader-scroll max-h-[70vh] overflow-y-auto p-1">
            <ReadTogether pageId={pageId} title={title} />
          </div>
        </Popover>
      )}

      {contents && (
        <Popover anchor={contents} onClose={() => setContents(null)} align="end" width={300}>
          <div className="reader-scroll max-h-[60vh] overflow-y-auto">
            {headings.map((h, i) => (
              <button
                key={i}
                onClick={() => {
                  jump.current(h.view);
                  setContents(null);
                }}
                className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-[13.5px] hover:bg-hover"
                style={{ paddingLeft: 10 + (h.level - 1) * 14 }}
              >
                <span className="flex-1 truncate">{h.text}</span>
                <span className="text-[11.5px] text-faint tabular-nums">{h.view + 1}</span>
              </button>
            ))}
          </div>
        </Popover>
      )}
    </div>
  );
}

const Label = ({ children }: { children: React.ReactNode }) => <div className="mt-4 mb-1.5 text-[11.5px] font-medium tracking-[0.12em] text-faint uppercase first:mt-0.5">{children}</div>;

/** The reading settings in the corner: how the book looks, and the room around it. */
function ReadingSettings(props: {
  look: "lumen" | "paper";
  onLook: (v: "lumen" | "paper") => void;
  pdf: boolean;
  paperText: boolean;
  onPaperText: (on: boolean) => void;
  text: boolean;
  sizeIndex: number;
  onSize: (i: number) => void;
  leading: Leading;
  onLeading: (v: Leading) => void;
  face: Face;
  onFace: (v: Face) => void;
  flow: Flowing;
  onFlow: (v: Flowing) => void;
}) {
  const { settings, update, borrowed } = useAmbient();
  const chip = (on: boolean, label: string, icon: Parameters<typeof Icon>[0]["name"], onClick: () => void) => (
    <button key={label} onClick={onClick} className={`flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[12.5px] ${on ? "bg-accent-soft text-text" : "bg-hover text-muted hover:text-text"}`}>
      <Icon name={icon} size={14} /> {label}
    </button>
  );
  return (
    <div className="reader-scroll max-h-[70vh] overflow-y-auto p-1.5">
      <Label>Look</Label>
      <Segmented
        value={props.look}
        onChange={props.onLook}
        options={[
          { value: "lumen", label: "Lumen", icon: "sparkles" },
          { value: "paper", label: "Original", icon: "file" },
        ]}
      />
      {props.look === "paper" && props.pdf && (
        <>
          <Label>On white</Label>
          <Segmented
            value={props.paperText ? "text" : "printed"}
            onChange={(v) => props.onPaperText(v === "text")}
            options={[
              { value: "printed", label: "As printed", icon: "file" },
              { value: "text", label: "Lumen's text", icon: "sparkles" },
            ]}
          />
        </>
      )}
      {props.text && (
        <>
          <Label>Text size</Label>
          <div className="flex items-center gap-2">
            <button onClick={() => props.onSize(props.sizeIndex - 1)} disabled={props.sizeIndex === 0} className="grid h-8 w-8 place-items-center rounded-lg bg-hover text-[13px] disabled:opacity-40" title="Smaller text (-)">
              A
            </button>
            <div className="flex flex-1 items-center justify-between px-1">
              {SIZES.map((px, i) => (
                <button key={px} onClick={() => props.onSize(i)} className="grid h-6 w-6 place-items-center" title={`${px} px`} aria-label={`Text size ${px}`}>
                  <span className={`block rounded-full ${i === props.sizeIndex ? "bg-accent" : "bg-faint/50"}`} style={{ width: 5 + i * 1.6, height: 5 + i * 1.6 }} />
                </button>
              ))}
            </div>
            <button onClick={() => props.onSize(props.sizeIndex + 1)} disabled={props.sizeIndex === SIZES.length - 1} className="grid h-8 w-8 place-items-center rounded-lg bg-hover text-[17px] disabled:opacity-40" title="Bigger text (+)">
              A
            </button>
          </div>
          <Label>Line spacing</Label>
          <Segmented
            value={props.leading}
            onChange={props.onLeading}
            options={[
              { value: "snug", label: "Snug" },
              { value: "comfy", label: "Comfy" },
              { value: "airy", label: "Airy" },
            ]}
          />
          <Label>Typeface</Label>
          <Segmented
            value={props.face}
            onChange={props.onFace}
            options={[
              { value: "serif", label: "Book" },
              { value: "sans", label: "Clean" },
            ]}
          />
        </>
      )}
      <Label>Pages</Label>
      <Segmented
        value={props.flow}
        onChange={props.onFlow}
        options={[
          { value: "pages", label: "Side by side", icon: "book-open" },
          { value: "scroll", label: "Scroll down", icon: "rows-3" },
        ]}
      />
      <Label>Theme</Label>
      {borrowed && (
        <div className="mb-2 rounded-xl bg-accent-soft px-3 py-2 text-[12px] text-muted">
          A friend's theme is showing for this book. To see yours here, pick Keep mine under Read together.
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        {chip(!settings.shuffle && settings.scene === null, "Just the sky", "cloud-sun", () => void update({ scene: null, shuffle: false }))}
        {SCENES.map((sc) => chip(!settings.shuffle && settings.scene === sc.id, sc.name, sc.icon, () => void update({ scene: sc.id as SceneId, shuffle: false })))}
        {chip(settings.shuffle, "Shuffle", "shuffle", () => void update({ shuffle: true }))}
      </div>
      <Label>Light or dark</Label>
      <Segmented
        value={settings.theme}
        onChange={(theme) => void update({ theme })}
        options={[
          { value: "system", label: "System", icon: "monitor" },
          { value: "light", label: "Light", icon: "sun" },
          { value: "dark", label: "Dark", icon: "moon" },
        ]}
      />
    </div>
  );
}

// ---- converting a PDF before reading it as Lumen text -----------------------------------------

function Converting({ pageId, onBack, onOriginal }: { pageId: string; onBack: () => void; onOriginal: () => void }) {
  const [progress, setProgress] = useState<ConvertProgress>();
  const [error, setError] = useState<string>();
  useEffect(() => {
    let live = true;
    convertPdfPage(pageId, (p) => live && setProgress(p)).catch(async (e) => {
      if (!live) return;
      setError(e instanceof Error ? e.message : String(e));
    });
    return () => {
      live = false;
    };
  }, [pageId]);
  return (
    <div className="grid h-full place-items-center">
      {error ? (
        <div className="glass max-w-[420px] rounded-[24px] p-6 text-center">
          <Icon name="file-text" size={28} className="mx-auto mb-2 text-muted" />
          <div className="text-[14px]">{error}</div>
          <div className="mt-4 flex justify-center gap-2">
            <button onClick={onOriginal} className="rounded-xl bg-accent px-4 py-2 text-[13.5px] font-medium text-accent-fg">
              Read the original
            </button>
            <button onClick={onBack} className="rounded-xl bg-hover px-4 py-2 text-[13.5px]">
              Back
            </button>
          </div>
        </div>
      ) : (
        <div className="glass rounded-[28px] px-10 py-8">
          <LiftingStatus title="Lifting the words off the page" done={progress?.done} pages={progress?.pages} />
        </div>
      )}
    </div>
  );
}

// ---- Lumen text (and Word/ePub originals) as pages -------------------------------------------

/** Measures an element's size, live. */
function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

interface PagedProps {
  start: { progress: number; page: number } | null;
  onSpot: (s: Spot) => void;
  jumpRef: React.MutableRefObject<(view: number) => void>;
}

function Flow({ pageId, version, size, typo, start, onSpot, jumpRef, onHeadings }: PagedProps & { pageId: string; version: number; size: number; typo: string; onHeadings: (h: { text: string; level: number; view: number }[]) => void }) {
  const [html, setHtml] = useState<string>();
  // The words load once, and again only after an edit somewhere else (not on every render).
  useEffect(() => {
    let live = true;
    void pageHtml(pageId).then((h) => live && setHtml(h));
    return () => {
      live = false;
    };
  }, [pageId, version]);

  const [box, area] = useSize<HTMLDivElement>();
  const flow = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLSpanElement>(null);
  const [views, setViews] = useState(1);
  const [cols, setCols] = useState(1);
  // Nothing is reported before the pages are counted (that would overwrite the remembered spot).
  const [counted, setCounted] = useState(false);
  const [view, setView] = useState(0);
  const progress = useRef<number | null>(start ? start.progress : null);

  // Page geometry: one page, or two side by side when the window is wide enough.
  const geo = useMemo(() => {
    const W = area.w;
    const H = area.h;
    const usable = W - Math.max(104, W * 0.1);
    const spread = usable >= 1080 ? 2 : 1;
    const pad = Math.round(Math.min(64, Math.max(28, W * 0.03)));
    const cardGap = spread === 2 ? 36 : 0;
    const col = Math.max(260, Math.min(spread === 2 ? 560 : 700, Math.floor((usable - (spread - 1) * (cardGap + 2 * pad)) / spread) - 2 * pad));
    const gap = 2 * pad + cardGap;
    const inner = spread * col + (spread - 1) * gap;
    const top = 60;
    const bottom = 76;
    const h = Math.max(200, H - top - bottom - 2 * pad);
    return { spread, pad, col, gap, inner, h, top, left: Math.round((W - inner) / 2) };
  }, [area.w, area.h]);

  // Count the pages once the words are laid out (and after every change of size).
  useLayoutEffect(() => {
    const el = flow.current;
    const marker = end.current;
    if (!el || !marker || !html || !area.w) return;
    const count = () => {
      const step = geo.col + geo.gap;
      const cols = Math.floor((marker.offsetLeft + 1) / step) + 1;
      const v = Math.max(1, Math.ceil(cols / geo.spread));
      setViews(v);
      setCols(cols);
      setCounted(true);
      const at = progress.current === null ? 0 : Math.round(progress.current * (v - 1));
      setView(Math.min(v - 1, Math.max(0, at)));
      // The contents, with the page each heading falls on.
      onHeadings(
        Array.from(el.querySelectorAll("h1, h2, h3")).map((h) => ({
          text: (h.textContent ?? "").trim(),
          level: Number(h.tagName[1]),
          view: Math.floor(Math.floor(((h as HTMLElement).offsetLeft + 1) / step) / geo.spread),
        })).filter((h) => h.text),
      );
    };
    count();
    // Pictures change the count when they arrive.
    const imgs = Array.from(el.querySelectorAll("img"));
    imgs.forEach((img) => img.complete || img.addEventListener("load", count, { once: true }));
    return () => imgs.forEach((img) => img.removeEventListener("load", count));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, geo, size, typo]);

  useEffect(() => {
    if (!counted) return;
    onSpot({ view, views, page: view * geo.spread, pages: cols, per: geo.spread });
    progress.current = views > 1 ? view / (views - 1) : 0;
  }, [view, views, onSpot, cols, geo.spread, counted]);
  jumpRef.current = (v) => setView(Math.max(0, Math.min(views - 1, v)));

  const shift = view * geo.spread * (geo.col + geo.gap);
  const inner = useMemo(() => ({ __html: html ?? "" }), [html]);

  return (
    <div ref={box} className="absolute inset-0 overflow-hidden">
      {html === undefined ? null : !html.trim() ? (
        <div className="grid h-full place-items-center text-muted">This page has no words yet.</div>
      ) : (
        <>
          {/* The pages behind the words. */}
          {Array.from({ length: geo.spread }, (_, k) => (
            <div key={k} className="reader-card" style={{ left: geo.left + k * (geo.col + geo.gap) - geo.pad, width: geo.col + 2 * geo.pad, top: geo.top, bottom: "auto", height: geo.h + 2 * geo.pad }} />
          ))}
          <div className="absolute overflow-hidden" style={{ left: geo.left - geo.pad, top: geo.top + geo.pad, width: geo.inner + 2 * geo.pad, height: geo.h }}>
            <div
              ref={flow}
              className="reader-flow reader-turn"
              style={{
                marginLeft: geo.pad,
                width: geo.inner,
                height: geo.h,
                columnWidth: geo.col,
                columnGap: geo.gap,
                transform: `translateX(${-shift}px)`,
                ["--reader-size" as string]: `${size}px`,
                ["--reader-h" as string]: `${geo.h}px`,
              }}
            >
              <div dangerouslySetInnerHTML={inner} />
              <span ref={end} style={{ display: "inline-block", width: 1, height: 1 }} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ---- a PDF's own pages ----------------------------------------------------------------------

/** The PDF behind a page (null if it isn't on this device). */
function usePdfDoc(id: string) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>();
  useEffect(() => {
    let live = true;
    void lumen.files.get(id).then(async (b) => {
      if (!live) return;
      if (!b) return setDoc(null);
      const d = await openPdfDoc(b);
      if (live) setDoc(d);
    });
    return () => {
      live = false;
    };
  }, [id]);
  return doc;
}

/** Width over height of the PDF's first page. */
function usePdfRatio(doc: PDFDocumentProxy | null | undefined) {
  const [ratio, setRatio] = useState(1.294);
  useEffect(() => {
    if (!doc) return;
    void doc.getPage(1).then((p) => {
      const v = p.getViewport({ scale: 1 });
      setRatio(v.height / v.width);
    });
  }, [doc]);
  return ratio;
}

const NOT_HERE = "This PDF isn't on this device yet. It downloads when you're online and signed in.";

function PdfPages({ page: ref, start, onSpot, jumpRef }: PagedProps & { page: { id: string } }) {
  const doc = usePdfDoc(ref.id);

  const [box, area] = useSize<HTMLDivElement>();
  const ratio = usePdfRatio(doc);
  const top = 60;
  const bottom = 72;
  const h = Math.max(200, area.h - top - bottom);
  const w = h / ratio;
  const spread = area.w - 200 >= w * 2 + 24 ? 2 : 1;
  const n = doc?.numPages ?? 1;
  const views = Math.max(1, Math.ceil(n / spread));
  const [view, setView] = useState(() => (start ? Math.max(0, start.page) : 0));
  // A remembered page is a page; with two side by side, the view holding it.
  const startPage = useRef(start ? start.page : 0);
  const [placed, setPlaced] = useState(false);
  useEffect(() => {
    if (!doc || placed) return;
    setView(Math.min(views - 1, Math.floor(Math.min(startPage.current, n - 1) / spread)));
    setPlaced(true);
  }, [doc, placed, views, n, spread]);

  useEffect(() => {
    if (!doc || !placed) return;
    // Stored as the page number, so it survives the window changing between one and two pages.
    onSpot({ view, views, page: view * spread, pages: n, per: spread });
  }, [view, views, doc, onSpot, spread, n, placed]);
  jumpRef.current = (v) => setView(Math.max(0, Math.min(views - 1, v)));

  if (doc === null)
    return (
      <div ref={box} className="grid h-full place-items-center text-muted">
        {NOT_HERE}
      </div>
    );
  const first = view * spread;
  return (
    <div ref={box} className="absolute inset-0">
      {doc && area.w > 0 && (
        <div className="absolute inset-x-0 flex justify-center gap-6" style={{ top, height: h }}>
          {Array.from({ length: spread }, (_, k) => first + k)
            .filter((i) => i < n)
            .map((i) => (
              <PdfSheet key={i} doc={doc} index={i} width={w} height={h} />
            ))}
        </div>
      )}
    </div>
  );
}

function PdfSheet({ doc, index, width, height }: { doc: PDFDocumentProxy; index: number; width: number; height: number }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let task: { cancel: () => void; promise: Promise<unknown> } | undefined;
    let live = true;
    void doc.getPage(index + 1).then((p) => {
      const c = canvas.current;
      if (!live || !c) return;
      const base = p.getViewport({ scale: 1 });
      const scale = (height / base.height) * Math.min(2, window.devicePixelRatio || 1);
      const view = p.getViewport({ scale });
      c.width = Math.ceil(view.width);
      c.height = Math.ceil(view.height);
      const ctx = c.getContext("2d");
      if (!ctx) return;
      task = p.render({ canvas: c, canvasContext: ctx, viewport: view } as Parameters<typeof p.render>[0]);
      task.promise.catch(() => {});
    });
    return () => {
      live = false;
      task?.cancel();
    };
  }, [doc, index, height]);
  return (
    <div className="reader-card relative overflow-hidden" style={{ position: "relative", width, height }}>
      <canvas ref={canvas} style={{ width: "100%", height: "100%" }} />
    </div>
  );
}

// ---- one long scroll downwards ----------------------------------------------------------------

/** The words on one tall sheet, scrolled; the spot is how far down. */
function TextScroll({ pageId, version, size, typo, start, onSpot, jumpRef, onHeadings }: PagedProps & { pageId: string; version: number; size: number; typo: string; onHeadings: (h: { text: string; level: number; view: number }[]) => void }) {
  const [html, setHtml] = useState<string>();
  useEffect(() => {
    let live = true;
    void pageHtml(pageId).then((h) => live && setHtml(h));
    return () => {
      live = false;
    };
  }, [pageId, version]);
  const box = useRef<HTMLDivElement>(null);
  const placed = useRef(false);
  const frameReq = useRef(0);
  const inner = useMemo(() => ({ __html: html ?? "" }), [html]);

  const views = () => {
    const el = box.current!;
    return Math.max(1, Math.ceil(el.scrollHeight / Math.max(1, el.clientHeight)));
  };
  const report = useCallback(() => {
    const el = box.current;
    if (!el || !placed.current) return;
    const max = el.scrollHeight - el.clientHeight;
    const n = views();
    const view = Math.round((max > 0 ? el.scrollTop / max : 0) * (n - 1));
    onSpot({ view, views: n, page: view, pages: n, per: 1 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onSpot]);

  // Back to where the reader stopped, once the words are in; the contents after every layout.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !html) return;
    if (!placed.current) {
      const max = el.scrollHeight - el.clientHeight;
      el.scrollTop = (start?.progress ?? 0) * max;
      placed.current = true;
    }
    const max = Math.max(1, el.scrollHeight - el.clientHeight);
    const n = views();
    onHeadings(
      Array.from(el.querySelectorAll(".reader-flow h1, .reader-flow h2, .reader-flow h3"))
        .map((h) => ({ text: (h.textContent ?? "").trim(), level: Number(h.tagName[1]), view: Math.round((Math.min(max, (h as HTMLElement).offsetTop) / max) * (n - 1)) }))
        .filter((h) => h.text),
    );
    report();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [html, size, typo]);

  jumpRef.current = (v) => {
    const el = box.current;
    if (!el) return;
    const n = views();
    el.scrollTo({ top: n > 1 ? (v / (n - 1)) * (el.scrollHeight - el.clientHeight) : 0, behavior: "smooth" });
  };

  return (
    <div
      ref={box}
      className="reader-scroll absolute inset-0 overflow-y-auto"
      onScroll={() => {
        cancelAnimationFrame(frameReq.current);
        frameReq.current = requestAnimationFrame(report);
      }}
    >
      {html === undefined ? null : !html.trim() ? (
        <div className="grid h-full place-items-center text-muted">This page has no words yet.</div>
      ) : (
        <div className="reader-card mx-auto" style={{ position: "relative", maxWidth: 820, width: "calc(100% - 96px)", margin: "64px auto 84px", padding: "clamp(28px, 4vw, 64px)" }}>
          <div className="reader-flow" style={{ ["--reader-size" as string]: `${size}px`, ["--reader-h" as string]: "70vh" }} dangerouslySetInnerHTML={inner} />
        </div>
      )}
    </div>
  );
}

/** A PDF's own pages one under another, drawn as they come near. */
function PdfScroll({ page: ref, start, onSpot, jumpRef }: PagedProps & { page: { id: string } }) {
  const doc = usePdfDoc(ref.id);
  const ratio = usePdfRatio(doc);
  const [box, area] = useSize<HTMLDivElement>();
  const sheets = useRef<(HTMLDivElement | null)[]>([]);
  const placed = useRef(false);
  const frameReq = useRef(0);
  const n = doc?.numPages ?? 0;
  const width = Math.max(260, Math.min(area.w - 120, 900));
  const height = Math.round(width * ratio);

  const report = () => {
    const el = box.current;
    if (!el || !n || !placed.current) return;
    const line = el.scrollTop + el.clientHeight / 3;
    let current = 0;
    sheets.current.forEach((s, i) => {
      if (s && s.offsetTop <= line) current = i;
    });
    onSpot({ view: current, views: n, page: current, pages: n, per: 1 });
  };

  useLayoutEffect(() => {
    const el = box.current;
    if (!el || !n || !area.w || placed.current) return;
    const target = sheets.current[Math.min(n - 1, Math.max(0, start?.page ?? 0))];
    if (target) el.scrollTop = target.offsetTop - 64;
    placed.current = true;
    report();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, area.w, ratio]);

  jumpRef.current = (v) => {
    const target = sheets.current[Math.max(0, Math.min(n - 1, v))];
    if (target) box.current?.scrollTo({ top: target.offsetTop - 64, behavior: "smooth" });
  };

  if (doc === null)
    return (
      <div ref={box} className="grid h-full place-items-center text-muted">
        {NOT_HERE}
      </div>
    );
  return (
    <div
      ref={box}
      className="reader-scroll absolute inset-0 overflow-y-auto"
      onScroll={() => {
        cancelAnimationFrame(frameReq.current);
        frameReq.current = requestAnimationFrame(report);
      }}
    >
      <div className="flex flex-col items-center gap-6" style={{ padding: "64px 0 84px" }}>
        {doc &&
          area.w > 0 &&
          Array.from({ length: n }, (_, i) => (
            <div key={i} ref={(el) => void (sheets.current[i] = el)}>
              <LazySheet doc={doc} index={i} width={width} height={height} root={box} />
            </div>
          ))}
      </div>
    </div>
  );
}

/** A PDF page that's only drawn once it scrolls near (a long PDF stays light). */
function LazySheet({ doc, index, width, height, root }: { doc: PDFDocumentProxy; index: number; width: number; height: number; root: React.RefObject<HTMLDivElement | null> }) {
  const holder = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = holder.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && setNear(true), { root: root.current, rootMargin: "800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [root]);
  return (
    <div ref={holder} style={{ width, height }}>
      {near ? <PdfSheet doc={doc} index={index} width={width} height={height} /> : <div className="reader-card" style={{ position: "relative", width, height }} />}
    </div>
  );
}
