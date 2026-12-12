// The first-run question: "What do you need Lumen for?" Tick any of Tasks, Notes, Writing,
// Documents and Reading; Lumen shows only what's ticked. Asked once per account (it syncs), and
// changeable in Settings.

import { useState } from "react";
import { modeOn, type Mode, type Modes } from "@lumen/shared/client";
import type { IconName } from "@lumen/shared/icons";
import { Icon } from "../Icon";

export const MODE_INFO: { id: Mode; icon: IconName; title: string; promise: string; points: string[] }[] = [
  {
    id: "tasks",
    icon: "circle-check-big",
    title: "Tasks",
    promise: "A calm to-do list that remembers for you.",
    points: ["Today and upcoming", "Reminders and repeats", "Type “call mum fri 5pm”"],
  },
  {
    id: "notes",
    icon: "notebook-pen",
    title: "Notes",
    promise: "Pages for everything you want to keep.",
    points: ["Nested pages and groups", "Share with friends", "Search it all"],
  },
  {
    id: "writing",
    icon: "feather",
    title: "Writing",
    promise: "A studio for books, scripts, theses and posts.",
    points: ["Binder, corkboard, outliner", "Goals, snapshots, focus mode", "Export to Word, PDF and ePub"],
  },
  {
    id: "documents",
    icon: "file-text",
    title: "Documents",
    promise: "Edit Word documents, like in a word processor.",
    points: ["Ribbon, ruler, page setup", "Open .docx and PDF files", "Save as Word or PDF"],
  },
  {
    id: "reading",
    icon: "library",
    title: "Reading",
    promise: "Read novels, PDFs and papers over your theme.",
    points: ["ePub, PDF and Word", "Remembers your page", "Words that fit your theme"],
  },
];

/** A small drawing of what each mode looks like, in the theme's own colors. */
function Preview({ id }: { id: Mode }) {
  const line = (x: number, y: number, w: number, o = 0.5) => <rect x={x} y={y} width={w} height={4} rx={2} fill="currentColor" opacity={o} />;
  if (id === "tasks")
    return (
      <svg viewBox="0 0 120 64" className="h-16 w-full text-fg" aria-hidden>
        {[10, 26, 42].map((y, i) => (
          <g key={y}>
            <circle cx={12} cy={y + 2} r={5} fill="none" stroke="var(--accent)" strokeWidth={1.6} opacity={i === 0 ? 1 : 0.55} />
            {i === 0 && <path d={`M9.5 ${y + 2} l2 2 l3.5 -4`} fill="none" stroke="var(--accent)" strokeWidth={1.6} strokeLinecap="round" />}
            {line(24, y, [62, 78, 50][i]!, i === 0 ? 0.25 : 0.5)}
          </g>
        ))}
      </svg>
    );
  if (id === "notes")
    return (
      <svg viewBox="0 0 120 64" className="h-16 w-full text-fg" aria-hidden>
        <rect x={8} y={6} width={104} height={52} rx={8} fill="currentColor" opacity={0.06} />
        <rect x={16} y={14} width={44} height={6} rx={3} fill="currentColor" opacity={0.7} />
        {line(16, 28, 84)}
        {line(16, 37, 72)}
        {line(16, 46, 54)}
      </svg>
    );
  if (id === "documents")
    return (
      <svg viewBox="0 0 120 64" className="h-16 w-full text-fg" aria-hidden>
        <rect x={8} y={4} width={104} height={9} rx={3} fill="currentColor" opacity={0.08} />
        {[14, 24, 34, 44].map((x) => (
          <rect key={x} x={x} y={7} width={6} height={3} rx={1.5} fill="var(--accent)" opacity={0.85} />
        ))}
        <rect x={38} y={17} width={44} height={45} rx={2} fill="#fff" opacity={0.92} />
        <rect x={44} y={23} width={22} height={4} rx={2} fill="#2b2d33" />
        {[31, 37, 43, 49].map((y, i) => (
          <rect key={y} x={44} y={y} width={[32, 30, 32, 20][i]} height={2.5} rx={1.25} fill="#9aa0aa" />
        ))}
      </svg>
    );
  if (id === "reading")
    return (
      <svg viewBox="0 0 120 64" className="h-16 w-full text-fg" aria-hidden>
        <path d="M60 12c-10-6-26-7-38-3v48c12-4 28-3 38 3 10-6 26-7 38-3V9c-12-4-28-3-38 3z" fill="currentColor" opacity={0.08} />
        <path d="M60 12v48" stroke="var(--accent)" strokeWidth={1.4} opacity={0.7} />
        {[20, 27, 34, 41, 48].map((y) => (
          <g key={y}>
            {line(28, y, 24, 0.4)}
            {line(68, y, 24, 0.4)}
          </g>
        ))}
      </svg>
    );
  return (
    <svg viewBox="0 0 120 64" className="h-16 w-full text-fg" aria-hidden>
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${8 + i * 37} ${8 + (i % 2) * 4}) rotate(${[-3, 2, -1][i]})`}>
          <rect width={32} height={40} rx={4} fill="currentColor" opacity={0.08} />
          <rect x={4} y={5} width={18} height={4} rx={2} fill="var(--accent)" opacity={0.85} />
          <rect x={4} y={14} width={24} height={3} rx={1.5} fill="currentColor" opacity={0.4} />
          <rect x={4} y={20} width={20} height={3} rx={1.5} fill="currentColor" opacity={0.4} />
          <rect x={4} y={26} width={22} height={3} rx={1.5} fill="currentColor" opacity={0.4} />
        </g>
      ))}
    </svg>
  );
}

export function ModeCards({ value, onChange }: { value: Modes; onChange: (m: Modes) => void }) {
  return (
    <div className="@container">
    <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-3 @5xl:grid-cols-5">
      {MODE_INFO.map((m) => {
        const on = modeOn(value, m.id);
        return (
          <button
            key={m.id}
            role="checkbox"
            aria-checked={on}
            onClick={() => onChange({ ...value, [m.id]: !on })}
            className={`group relative flex flex-col rounded-[22px] p-4 text-left transition-all duration-200 ${
              on ? "bg-accent-soft shadow-[0_14px_40px_-18px_var(--shadow)]" : "bg-hover hover:bg-active"
            }`}
          >
            <span
              className={`absolute top-3.5 right-3.5 grid h-6 w-6 place-items-center rounded-full transition-all ${on ? "scale-100 bg-accent text-accent-fg" : "scale-90 bg-active text-transparent"}`}
            >
              <Icon name="check" size={14} strokeWidth={2.6} />
            </span>
            <span className={`mb-3 grid h-10 w-10 place-items-center rounded-2xl transition-colors ${on ? "bg-accent text-accent-fg" : "bg-active text-muted"}`}>
              <Icon name={m.icon} size={20} />
            </span>
            <span className="font-serif text-[19px] font-semibold">{m.title}</span>
            <span className="mt-1 text-[13px] leading-snug text-muted">{m.promise}</span>
            <span className="my-3 block">
              <Preview id={m.id} />
            </span>
            <ul className="space-y-1 text-[12.5px] text-muted">
              {m.points.map((p) => (
                <li key={p} className="flex items-center gap-1.5">
                  <span className={`h-1 w-1 rounded-full ${on ? "bg-accent" : "bg-faint"}`} />
                  {p}
                </li>
              ))}
            </ul>
          </button>
        );
      })}
    </div>
    </div>
  );
}

export function ModePicker({ initial, returning, onDone }: { initial: Modes; returning: boolean; onDone: (m: Modes) => void | Promise<void> }) {
  const [value, setValue] = useState<Modes>(initial);
  const [busy, setBusy] = useState(false);
  const any = MODE_INFO.some((m) => modeOn(value, m.id));
  return (
    <div className="animate-fade relative z-10 grid h-full place-items-center overflow-y-auto px-6 pt-12 pb-6">
      <div className="glass animate-pop w-[min(1180px,100%)] rounded-[30px] px-8 py-8">
        <div className="mb-1 text-[11px] font-medium tracking-[0.16em] text-faint uppercase">{returning ? "Lumen 2.0" : "Welcome"}</div>
        <h1 className="font-serif text-[32px] leading-tight font-semibold tracking-tight">What do you need Lumen for?</h1>
        <p className="mt-1.5 mb-6 max-w-[60ch] text-[14px] text-muted">
          {returning
            ? "Lumen can now do more than notes. Tick what you'd like; your pages stay exactly where they are."
            : "Tick as many as you like. Lumen shows only what you pick, and you can change it any time in Settings."}
        </p>
        <ModeCards value={value} onChange={setValue} />
        <div className="mt-7 flex items-center justify-between gap-4">
          <span className="text-[12.5px] text-faint">{any ? "You can change this any time in Settings." : "Pick at least one."}</span>
          <button
            disabled={!any || busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onDone(value);
              } finally {
                setBusy(false);
              }
            }}
            className="flex items-center gap-2 rounded-2xl bg-accent px-5 py-2.5 text-[14px] font-medium text-accent-fg transition-all hover:brightness-110 disabled:opacity-40"
          >
            Continue <Icon name="arrow-right" size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
