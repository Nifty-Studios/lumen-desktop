// The loader while Lumen lifts a document's words off its white page: a little sheet of paper
// melting into glass under a sparkle, its lines left glowing in the accent, letters drifting up.
// Shown while a PDF is converted (with the page count) and while any file is opened.

import "./reader.css";

const LINES = [
  [86, 46, 62],
  [86, 56, 70],
  [86, 66, 54],
  [86, 76, 66],
  [86, 90, 70],
  [86, 100, 48],
  [86, 110, 64],
  [86, 120, 40],
] as const;

const LETTERS = [
  { ch: "a", x: 98, y: 70, dx: "-14px", delay: "0.5s" },
  { ch: "g", x: 128, y: 92, dx: "10px", delay: "0.9s" },
  { ch: "R", x: 150, y: 62, dx: "18px", delay: "1.3s" },
  { ch: "¶", x: 112, y: 112, dx: "-6px", delay: "1.7s" },
  { ch: "e", x: 140, y: 118, dx: "12px", delay: "2.1s" },
];

export function LiftingWords({ size = 200, still = false }: { size?: number; still?: boolean }) {
  return (
    <svg className={`lw${still ? " lw-still" : ""}`} width={size} height={size * 0.78} viewBox="0 0 240 186" aria-hidden>
      <defs>
        <radialGradient id="lw-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.38" />
          <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="lw-paper" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="100%" stopColor="#eef0f4" />
        </linearGradient>
        <clipPath id="lw-clip">
          <rect x="72" y="30" width="112" height="124" rx="7" />
        </clipPath>
      </defs>
      <ellipse className="lw-glow" cx="128" cy="94" rx="100" ry="78" fill="url(#lw-glow)" />
      <g className="lw-sheet">
        {/* The shadow it casts, then the white page with its grey lines. */}
        <rect x="76" y="38" width="112" height="124" rx="7" fill="var(--shadow)" opacity="0.35" />
        <rect x="72" y="30" width="112" height="124" rx="7" fill="url(#lw-paper)" />
        {LINES.map(([x, y, w], i) => (
          <rect key={i} x={x} y={y} width={w} height="4" rx="2" fill="#c9ccd4" />
        ))}
        {/* The part already lifted: the paper gone to glass, the words glowing. */}
        <g clipPath="url(#lw-clip)">
          <g className="lw-sweep">
            <rect x="72" y="30" width="112" height="124" fill="var(--solid)" opacity="0.96" />
            <rect x="72" y="30" width="112" height="124" fill="var(--accent)" opacity="0.1" />
            {LINES.map(([x, y, w], i) => (
              <rect key={i} className="lw-line" style={{ animationDelay: `${i * 0.08}s` }} x={x} y={y} width={w} height="4" rx="2" fill="var(--accent)" />
            ))}
          </g>
        </g>
        {/* The sparkle doing it, riding the edge. */}
        <g className="lw-spark">
          <rect x="71" y="30" width="2" height="124" rx="1" fill="var(--accent)" opacity="0.5" />
          <g transform="translate(72 26)">
            <path className="lw-spark-core" d="M0 -9 C1 -2 2 -1 9 0 C2 1 1 2 0 9 C-1 2 -2 1 -9 0 C-2 -1 -1 -2 0 -9 Z" fill="var(--accent)" />
            <circle r="3" fill="#fff" opacity="0.85" />
          </g>
        </g>
      </g>
      {LETTERS.map((l) => (
        <text
          key={l.ch}
          className="lw-letter"
          x={l.x}
          y={l.y}
          fill="var(--accent)"
          fontFamily="var(--font-serif)"
          fontSize="15"
          fontWeight="600"
          style={{ animationDelay: l.delay, ["--dx" as string]: l.dx }}
        >
          {l.ch}
        </text>
      ))}
    </svg>
  );
}

/** The loader with what's happening under it, and how far along. */
export function LiftingStatus({ title, detail, done, pages }: { title: string; detail?: string; done?: number; pages?: number }) {
  const known = !!pages && done !== undefined;
  const pct = known ? Math.round((done! / pages!) * 100) : 0;
  return (
    <div className="flex flex-col items-center text-center" role="status" aria-live="polite">
      <LiftingWords />
      <div className="mt-3 font-serif text-[21px] font-semibold tracking-tight">{title}</div>
      <div className="mt-1 min-h-[20px] text-[13.5px] text-muted">{detail ?? (known ? `Page ${Math.min(done! + 1, pages!)} of ${pages}` : "Getting it ready…")}</div>
      <div className={`lw-bar mt-4 w-[240px]${known ? "" : " lw-bar-wait"}`}>
        <span style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
