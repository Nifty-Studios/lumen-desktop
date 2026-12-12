// Opening a PDF, Word or ePub file: first how it should look (Lumen, the default: the words
// lifted off the white page onto the theme; or the original pages), then whether to read it
// (full screen, reading mode) or work on it (a page to edit). The file starts opening as soon as
// the look is picked, so it's usually ready by the time the second question is answered.

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Space } from "@lumen/shared/schema/client";
import type { IconName } from "@lumen/shared/icons";
import { lumen } from "../../db/client";
import { ScenePerch } from "../../ambient/Scene";
import { openFile, type Look } from "../../lib/openFile";
import type { ConvertProgress } from "../../lib/pdfConvert";
import { Icon } from "../Icon";
import { LiftingStatus } from "./LiftingWords";

export type OpenMode = "read" | "edit";

interface Props {
  space: Space;
  parentId: string | null;
  file: { name: string; bytes: Uint8Array };
  onDone: (pageId: string, mode: OpenMode) => void;
  onError: (message: string) => void;
  onCancel: () => void;
}

const kindOf = (name: string) => (/\.pdf$/i.test(name) ? "PDF" : /\.epub$/i.test(name) ? "book" : "document");

export function OpenDocument({ space, parentId, file, onDone, onError, onCancel }: Props) {
  const [step, setStep] = useState<"look" | "mode" | "working">("look");
  const [look, setLook] = useState<Look>("lumen");
  const [mode, setMode] = useState<OpenMode>("read");
  const [progress, setProgress] = useState<ConvertProgress>();
  const opened = useRef<Promise<string> | null>(null);
  const chosen = useRef<OpenMode | null>(null);
  const kind = kindOf(file.name);
  const isPdf = kind === "PDF";

  const start = (l: Look) => {
    opened.current = openFile(space, parentId, file, l, setProgress);
    // Nothing waits on it yet; failures are told once the person is waiting.
    opened.current.catch(() => {});
  };

  // Cancelling after the file started opening puts what was made in the trash.
  const cancel = () => {
    const made = opened.current;
    opened.current = null;
    void made?.then((id) => lumen.setPageAlive(id, false)).catch(() => {});
    onCancel();
  };

  const finish = async (m: OpenMode) => {
    chosen.current = m;
    setStep("working");
    try {
      const id = await opened.current!;
      // A PDF with no text to lift (scanned pages) stays as the original: say so.
      if (look === "lumen" && isPdf) {
        const page = await lumen.getBlock(id);
        if (page && !page.format.converted) onError("This PDF is pictures of pages (scanned), with no text to lift, so it opened as the original.");
      }
      onDone(id, m);
    } catch (e) {
      onError(e instanceof Error ? e.message : String(e));
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && step !== "working") cancel();
      else if (e.key === "Enter" && step === "look") {
        start(look);
        setStep("mode");
      } else if (e.key === "Enter" && step === "mode") void finish(mode);
      else if ((e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "Tab") && step !== "working") {
        e.preventDefault();
        if (step === "look") setLook((l) => (l === "lumen" ? "paper" : "lumen"));
        else setMode((m) => (m === "read" ? "edit" : "read"));
      } else return;
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const name = file.name.replace(/\.[^.]+$/, "");

  return createPortal(
    <div className="animate-fade fixed inset-0 z-50 grid place-items-center p-6" style={{ background: "var(--scrim)" }} onMouseDown={() => step !== "working" && cancel()}>
      <ScenePerch />
      <div className="surface animate-pop w-[min(640px,94vw)] rounded-[28px] p-7" onMouseDown={(e) => e.stopPropagation()}>
        {step === "working" ? (
          <div className="py-6">
            <LiftingStatus
              title={look === "lumen" ? (isPdf ? "Lifting the words off the page" : "Bringing it into Lumen") : "Opening the original"}
              detail={!isPdf || look === "paper" ? `${name}` : undefined}
              done={isPdf && look === "lumen" ? progress?.done : undefined}
              pages={isPdf && look === "lumen" ? progress?.pages : undefined}
            />
          </div>
        ) : (
          <>
            <div className="mb-1 flex items-center gap-2 text-[12.5px] text-muted">
              <Icon name={isPdf ? "file-text" : kind === "book" ? "book-open" : "file-text"} size={14} />
              <span className="truncate">{file.name}</span>
            </div>
            {step === "look" ? (
              <>
                <h2 className="font-serif text-[26px] font-semibold tracking-tight">How should it look?</h2>
                <p className="mt-1 mb-5 text-[13.5px] text-muted">You can switch any time while it's open.</p>
                <div className="grid grid-cols-2 gap-3">
                  <Choice
                    active={look === "lumen"}
                    onClick={() => setLook("lumen")}
                    icon="sparkles"
                    title="In Lumen"
                    badge="Recommended"
                    art={<LumenArt />}
                  >
                    No white page. The words sit right in Lumen at a comfortable size, on your theme, with pictures, tables and links.
                  </Choice>
                  <Choice active={look === "paper"} onClick={() => setLook("paper")} icon="file" title="Original" art={<PaperArt />}>
                    Exactly as it was made: white pages and the {kind === "PDF" ? "PDF's own" : "original"} layout.
                  </Choice>
                </div>
              </>
            ) : (
              <>
                <h2 className="font-serif text-[26px] font-semibold tracking-tight">Read it, or work on it?</h2>
                <p className="mt-1 mb-5 text-[13.5px] text-muted">{look === "lumen" && isPdf ? "Lumen is lifting the words off the page while you choose." : "It's opening while you choose."}</p>
                <div className="grid grid-cols-2 gap-3">
                  <Choice active={mode === "read"} onClick={() => setMode("read")} icon="book-open" title="Reading">
                    Full screen, just the {kind} and your sky. Lumen remembers the page you stop on.
                  </Choice>
                  <Choice active={mode === "edit"} onClick={() => setMode("edit")} icon="pencil" title="Editing">
                    {isPdf && look === "paper" ? "Mark it up, sign it, fill it in or change its text." : "A page you can change, add to and export."}
                  </Choice>
                </div>
              </>
            )}
            <div className="mt-6 flex items-center justify-end gap-2">
              <button onClick={cancel} className="rounded-xl px-4 py-2 text-[13.5px] text-muted hover:bg-hover">
                Cancel
              </button>
              <button
                autoFocus
                onClick={() => {
                  if (step === "look") {
                    start(look);
                    setStep("mode");
                  } else void finish(mode);
                }}
                className="flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-[13.5px] font-medium text-accent-fg hover:brightness-110"
              >
                {step === "look" ? "Continue" : mode === "read" ? "Start reading" : "Open"}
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
