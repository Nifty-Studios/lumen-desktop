// Opening a PDF, Word or ePub file: first what to do with it (read it in the Reading section, or
// edit it in Documents; a PDF can also be marked up as it is), then, for reading, how it should
// look (Lumen, the default: the words lifted off the white page onto the theme; or the original
// pages). A section that already knows the answer passes `intent` and that question is skipped.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Space } from "@lumen/shared/schema/client";
import type { IconName } from "@lumen/shared/icons";
import { lumen } from "../../db/client";
import { ScenePerch } from "../../ambient/Scene";
import { NoTextError, openFile, type Look, type OpenIntent } from "../../lib/openFile";
import type { ConvertProgress } from "../../lib/pdfConvert";
import { Icon } from "../Icon";
import { LiftingStatus } from "./LiftingWords";

export type OpenMode = OpenIntent;

interface Props {
  space: Space;
  parentId: string | null;
  file: { name: string; bytes: Uint8Array };
  /** Skip "what would you like to do?" (Reading opens to read, Documents to edit). */
  intent?: OpenIntent;
  onDone: (pageId: string, mode: OpenMode) => void;
  onError: (message: string) => void;
  onCancel: () => void;
}

const kindOf = (name: string) => (/\.pdf$/i.test(name) ? "PDF" : /\.epub$/i.test(name) ? "book" : "document");

export function OpenDocument({ space, parentId, file, intent: preset, onDone, onError, onCancel }: Props) {
  const kind = kindOf(file.name);
  const isPdf = kind === "PDF";
  // Documents opens to edit: a PDF may still be edited as text or marked up as it is.
  const intents: OpenIntent[] = preset === "edit" || preset === "markup" ? (isPdf ? ["edit", "markup"] : ["edit"]) : isPdf ? ["read", "edit", "markup"] : ["read", "edit"];
  const [step, setStep] = useState<"what" | "look" | "working">(preset === "read" ? "look" : intents.length === 1 ? "working" : "what");
  const [intent, setIntent] = useState<OpenIntent>(preset ?? "read");
  const [look, setLook] = useState<Look>("lumen");
  const [progress, setProgress] = useState<ConvertProgress>();
  const opened = useRef<Promise<string> | null>(null);

  // Cancelling after the file started opening puts what was made in the trash.
  const cancel = () => {
    const made = opened.current;
    opened.current = null;
    void made?.then((id) => lumen.setPageAlive(id, false)).catch(() => {});
    onCancel();
  };

  const run = async (i: OpenIntent, l: Look) => {
    setStep("working");
    const job = (opened.current = openFile(space, parentId, file, { look: l, intent: i, onProgress: setProgress }));
    try {
      const id = await job;
      if (opened.current !== job) return; // cancelled meanwhile
      // A PDF with no text to lift (scanned pages) stays as the original: say so.
      if (i === "read" && l === "lumen" && isPdf) {
        const page = await lumen.getBlock(id);
        if (page && !page.format.converted) onError("This PDF is pictures of pages (scanned), with no text to lift, so it opened as the original.");
      }
      onDone(id, i);
    } catch (e) {
      if (e instanceof NoTextError) {
        // Nothing to edit as text: offer what a scanned PDF can do.
        onError(`${e.message} It opened for marking up instead.`);
        try {
          onDone(await openFile(space, parentId, file, { intent: "markup" }), "markup");
        } catch (again) {
          onError(again instanceof Error ? again.message : String(again));
        }
        return;
      }
      onError(e instanceof Error ? e.message : String(e));
    }
  };

  // Nothing to ask: open it straight away.
  const started = useRef(false);
  useEffect(() => {
    if (step !== "working" || started.current || opened.current) return;
    started.current = true;
    void run(intents[0]!, "paper");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const next = () => {
    if (step === "what") {
      if (intent === "read") setStep("look");
      else void run(intent, "paper");
    } else if (step === "look") void run("read", look);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && step !== "working") cancel();
      else if (e.key === "Enter" && step !== "working") next();
      else if ((e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Tab") && step !== "working") {
        e.preventDefault();
        const dir = e.key === "ArrowLeft" || (e.key === "Tab" && e.shiftKey) ? -1 : 1;
        if (step === "look") setLook((l) => (l === "lumen" ? "paper" : "lumen"));
        else setIntent((m) => intents[(intents.indexOf(m) + dir + intents.length) % intents.length]!);
      } else return;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const name = file.name.replace(/\.[^.]+$/, "");
  const working =
    intent === "edit" ? (isPdf ? "Lifting the words off the page" : "Setting it up in Documents") : intent === "markup" ? "Opening the PDF" : look === "lumen" ? (isPdf ? "Lifting the words off the page" : "Bringing it into Lumen") : "Opening the original";
  const counting = isPdf && (intent === "edit" || (intent === "read" && look === "lumen"));

  return createPortal(
    <div className="animate-fade fixed inset-0 z-50 grid place-items-center p-6" style={{ background: "var(--scrim)" }} onMouseDown={() => step !== "working" && cancel()}>
      <ScenePerch />
      <div className={`surface animate-pop rounded-[28px] p-7 ${step === "what" && intents.length === 3 ? "w-[min(820px,96vw)]" : "w-[min(640px,94vw)]"}`} onMouseDown={(e) => e.stopPropagation()}>
        {step === "working" ? (
          <div className="py-6">
            <LiftingStatus title={working} detail={counting ? undefined : name} done={counting ? progress?.done : undefined} pages={counting ? progress?.pages : undefined} />
          </div>
        ) : (
          <>
            <div className="mb-1 flex items-center gap-2 text-[12.5px] text-muted">
              <Icon name={kind === "book" ? "book-open" : "file-text"} size={14} />
              <span className="truncate">{file.name}</span>
            </div>
            {step === "what" ? (
              <>
                <h2 className="font-serif text-[26px] font-semibold tracking-tight">What would you like to do?</h2>
                <p className="mt-1 mb-5 text-[13.5px] text-muted">You can switch between reading and editing later.</p>
                <div className={`grid gap-3 ${intents.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
                  {intents.includes("read") && <Choice active={intent === "read"} onClick={() => setIntent("read")} icon="book-open" title="Read it" art={<ReadArt />}>
                    In Reading: just the {kind} over your theme. Lumen remembers the page you stop on.
                  </Choice>}
                  <Choice active={intent === "edit"} onClick={() => setIntent("edit")} icon="pencil" title="Edit in Documents" art={<EditArt />}>
                    Open it in Lumen&apos;s word processor to change it, format it and save it as Word or PDF.
                  </Choice>
                  {isPdf && (
                    <Choice active={intent === "markup"} onClick={() => setIntent("markup")} icon="pen-line" title="Mark up the PDF" art={<PaperArt />}>
                      Keep its pages as they are: highlight, add notes, sign it or fill it in.
                    </Choice>
                  )}
                </div>
              </>
            ) : (
              <>
                <h2 className="font-serif text-[26px] font-semibold tracking-tight">How should it look?</h2>
                <p className="mt-1 mb-5 text-[13.5px] text-muted">You can switch any time while you read.</p>
                <div className="grid grid-cols-2 gap-3">
                  <Choice active={look === "lumen"} onClick={() => setLook("lumen")} icon="sparkles" title="In Lumen" badge="Recommended" art={<LumenArt />}>
                    No white page. The words sit right in Lumen at a comfortable size, on your theme, with pictures, tables and links.
                  </Choice>
                  <Choice active={look === "paper"} onClick={() => setLook("paper")} icon="file" title="Original" art={<PaperArt />}>
                    Exactly as it was made: white pages and the {isPdf ? "PDF's own" : "original"} layout.
                  </Choice>
                </div>
              </>
            )}
            <div className="mt-6 flex items-center justify-end gap-2">
              {step === "look" && !preset && (
                <button onClick={() => setStep("what")} className="mr-auto rounded-xl px-3 py-2 text-[13.5px] text-muted hover:bg-hover">
                  Back
                </button>
              )}
              <button onClick={cancel} className="rounded-xl px-4 py-2 text-[13.5px] text-muted hover:bg-hover">
                Cancel
              </button>
              <button autoFocus onClick={next} className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-[13.5px] font-medium text-accent-fg hover:brightness-110">
                {step === "look" ? "Start reading" : intent === "read" ? "Continue" : "Open"}
                <Icon name="arrow-right" size={15} />
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}

function Choice({ active, onClick, icon, title, badge, art, children }: { active: boolean; onClick: () => void; icon: IconName; title: string; badge?: string; art?: ReactNode; children: ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={`flex flex-col rounded-[20px] p-4 text-left transition-all duration-200 ${active ? "-translate-y-0.5 bg-accent-soft shadow-[0_18px_36px_-20px_var(--shadow)]" : "bg-hover hover:bg-active"}`}
    >
      {art && <div className="mb-3 grid h-[104px] place-items-center overflow-hidden rounded-[14px]" style={{ background: "color-mix(in srgb, var(--text) 5%, transparent)" }}>{art}</div>}
      <div className="flex items-center gap-2">
        <Icon name={icon} size={17} className={active ? "text-accent" : "text-muted"} />
        <span className="text-[15px] font-semibold">{title}</span>
        {badge && <span className="ml-auto rounded-full bg-accent px-2 py-0.5 text-[10.5px] font-semibold text-accent-fg">{badge}</span>}
      </div>
      <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{children}</p>
    </button>
  );
}

/** A glimpse of each look: glowing words on glass, or a white page. */
function LumenArt() {
  return (
    <svg width="150" height="86" viewBox="0 0 150 86" aria-hidden>
      <rect x="18" y="6" width="114" height="74" rx="12" fill="var(--solid)" opacity="0.55" />
      <rect x="32" y="18" width="58" height="7" rx="3.5" fill="var(--accent)" />
      {[32, 42, 52, 62].map((y, i) => (
        <rect key={y} x="32" y={y} width={[86, 78, 84, 52][i]} height="4.5" rx="2.25" fill="var(--text)" opacity="0.7" />
      ))}
    </svg>
  );
}
function ReadArt() {
  return (
    <svg width="150" height="86" viewBox="0 0 150 86" aria-hidden>
      <path d="M75 18c-12-7-30-8-44-4v58c14-4 32-3 44 4 12-7 30-8 44-4V14c-14-4-32-3-44 4z" fill="var(--solid)" opacity="0.6" />
      <path d="M75 18v58" stroke="var(--text)" strokeOpacity="0.25" strokeWidth="1.5" />
      {[28, 36, 44, 52, 60].map((y) => (
        <g key={y}>
          <rect x="39" y={y} width="28" height="3" rx="1.5" fill="var(--text)" opacity="0.55" />
          <rect x="83" y={y} width="28" height="3" rx="1.5" fill="var(--text)" opacity="0.55" />
        </g>
      ))}
    </svg>
  );
}
function EditArt() {
  return (
    <svg width="150" height="86" viewBox="0 0 150 86" aria-hidden>
      <rect x="20" y="8" width="110" height="12" rx="4" fill="var(--solid)" opacity="0.6" />
      {[26, 38, 50, 62].map((x) => (
        <rect key={x} x={x} y="12" width="8" height="4" rx="1.5" fill="var(--accent)" opacity="0.8" />
      ))}
      <rect x="50" y="26" width="50" height="56" rx="2" fill="#fff" />
      <rect x="57" y="33" width="26" height="4" rx="2" fill="#2b2d33" />
      {[42, 48, 54, 60, 66].map((y, i) => (
        <rect key={y} x="57" y={y} width={[36, 34, 36, 30, 22][i]} height="2.5" rx="1.25" fill="#9aa0aa" />
      ))}
      <rect x="79" y="65" width="1.5" height="8" fill="var(--accent)" />
    </svg>
  );
}
function PaperArt() {
  return (
    <svg width="150" height="86" viewBox="0 0 150 86" aria-hidden>
      <rect x="47" y="6" width="58" height="76" rx="3" fill="#fff" />
      <rect x="55" y="15" width="30" height="4" rx="2" fill="#2b2d33" />
      {[24, 30, 36, 42, 48, 54, 60, 66].map((y, i) => (
        <rect key={y} x="55" y={y} width={[42, 40, 42, 36, 42, 40, 30, 38][i]} height="2.5" rx="1.25" fill="#9aa0aa" />
      ))}
    </svg>
  );
}
