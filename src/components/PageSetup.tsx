// Page setup: turns a page into a Word-style document shown as paper (page view), with its size,
// margins, line spacing, default font, header, footer and page numbers. Exports and printing
// use the same settings.

import { useState } from "react";
import { createPortal } from "react-dom";
import { DEFAULT_LAYOUT, PAGE_SIZES, readLayout, type PageLayout } from "@lumen/shared/compile";
import { FONT_CHOICES, SIZE_CHOICES } from "@lumen/shared/editor/blocknote";
import type { Block } from "@lumen/shared/schema/client";
import { lumen } from "../db/client";
import { ScenePerch } from "../ambient/Scene";
import { Segmented, Select, TextInput, Toggle } from "./ui";

/** Saves a page's layout (null turns page view off). */
export const setLayout = (pageId: string, layout: PageLayout | null) =>
  lumen.store.write([{ table: "block", id: pageId, changes: [{ path: ["format", "layout"], value: layout as never }, { path: ["last_edited_time"], value: Date.now() }] }]);

const MARGINS: { label: string; value: PageLayout["margins"] }[] = [
  { label: "Normal", value: { top: 1, right: 1, bottom: 1, left: 1 } },
  { label: "Narrow", value: { top: 0.5, right: 0.5, bottom: 0.5, left: 0.5 } },
  { label: "Wide", value: { top: 1, right: 2, bottom: 1, left: 2 } },
];

export function PageSetup({ page, onClose }: { page: Block; onClose: () => void }) {
  const current = readLayout(page.format);
  const [l, setL] = useState<PageLayout>(current ?? DEFAULT_LAYOUT);
  const set = (patch: Partial<PageLayout>) => setL((x) => ({ ...x, ...patch }));
  const margin = (side: keyof PageLayout["margins"], v: string) => set({ margins: { ...l.margins, [side]: Math.max(0, Math.min(3, Number(v) || 0)) } });
  const preset = MARGINS.find((m) => JSON.stringify(m.value) === JSON.stringify(l.margins))?.label ?? "Custom";

  return createPortal(
    <div className="animate-fade fixed inset-0 z-50 grid place-items-center p-6" style={{ background: "var(--scrim)" }} onMouseDown={onClose}>
      <ScenePerch />
      <div className="surface animate-pop max-h-[90vh] w-[min(560px,94vw)] overflow-y-auto rounded-[28px] p-7" onMouseDown={(e) => e.stopPropagation()}>
        <h2 className="font-serif text-[26px] font-semibold tracking-tight">Page setup</h2>
        <p className="mt-1 mb-5 text-[13.5px] text-muted">Show this page as paper, the way it prints and exports to Word or PDF.</p>

        <Row label="Paper size">
          <Select value={l.size} options={Object.entries(PAGE_SIZES).map(([v, s]) => ({ value: v as PageLayout["size"], label: s.name }))} onChange={(v) => set({ size: v })} />
        </Row>
        <Row label="Orientation">
          <Segmented
            value={l.landscape ? "landscape" : "portrait"}
            onChange={(v) => set({ landscape: v === "landscape" })}
            options={[
              { value: "portrait", label: "Portrait", icon: "rectangle-vertical" },
              { value: "landscape", label: "Landscape", icon: "rectangle-horizontal" },
            ]}
          />
        </Row>
        <Row label="Margins">
          <Segmented
            value={preset}
            onChange={(v) => {
              const m = MARGINS.find((x) => x.label === v);
              if (m) set({ margins: m.value });
            }}
            options={[...MARGINS.map((m) => ({ value: m.label, label: m.label })), ...(preset === "Custom" ? [{ value: "Custom", label: "Custom" }] : [])]}
          />
        </Row>
        <div className="mb-4 grid grid-cols-4 gap-2">
          {(["top", "bottom", "left", "right"] as const).map((side) => (
            <label key={side} className="block">
              <span className="mb-1 block text-[11.5px] text-faint capitalize">{side} (in)</span>
              <TextInput type="number" min={0} max={3} step={0.1} value={l.margins[side]} onChange={(e) => margin(side, e.target.value)} />
            </label>
          ))}
        </div>
        <Row label="Line spacing">
          <Segmented
            value={String(l.lineHeight)}
            onChange={(v) => set({ lineHeight: Number(v) })}
            options={["1", "1.15", "1.5", "2"].map((v) => ({ value: v, label: v }))}
          />
        </Row>
        <div className="mb-4 grid grid-cols-2 gap-3">
          <label className="block">
            <span className="mb-1 block text-[12px] text-faint">Font</span>
            <Select value={l.font} options={FONT_CHOICES.map((f) => ({ value: f, label: f }))} onChange={(v) => set({ font: v })} />
          </label>
          <label className="block">
            <span className="mb-1 block text-[12px] text-faint">Size (pt)</span>
            <Select value={l.fontSize} options={SIZE_CHOICES.map((s) => ({ value: s, label: String(s) }))} onChange={(v) => set({ fontSize: v })} />
          </label>
        </div>
        <label className="mb-3 block">
          <span className="mb-1 block text-[12px] text-faint">Header (type {"{page}"} for the page number)</span>
          <TextInput value={l.header} placeholder="Nothing" onChange={(e) => set({ header: e.target.value })} />
        </label>
        <label className="mb-4 block">
          <span className="mb-1 block text-[12px] text-faint">Footer</span>
          <TextInput value={l.footer} placeholder="Nothing" onChange={(e) => set({ footer: e.target.value })} />
        </label>
        <Switch label="Page numbers" checked={l.pageNumbers} onChange={(v) => set({ pageNumbers: v })} />
        <Switch label="Print the title" checked={l.showTitle} onChange={(v) => set({ showTitle: v })} />

        <div className="mt-6 flex items-center gap-2">
          {current && (
            <button
              onClick={() => {
                void setLayout(page.id, null);
                onClose();
              }}
              className="rounded-xl px-3 py-2 text-[13px] text-muted hover:bg-hover hover:text-fg"
            >
              Turn off page view
            </button>
          )}
          <span className="flex-1" />
          <button onClick={onClose} className="rounded-xl px-4 py-2 text-[13.5px] text-muted hover:bg-hover hover:text-fg">
            Cancel
          </button>
          <button
            onClick={() => {
              void setLayout(page.id, l);
              onClose();
            }}
            className="rounded-xl bg-accent px-4 py-2 text-[13.5px] font-medium text-accent-fg hover:brightness-110"
          >
            {current ? "Save" : "Show as pages"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-4">
      <span className="text-[13.5px]">{label}</span>
      <div className="min-w-[180px]">{children}</div>
    </div>
  );
}

function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between py-1.5">
      <span className="text-[13.5px]">{label}</span>
      <Toggle checked={checked} onChange={onChange} label={label} />
    </div>
  );
}
