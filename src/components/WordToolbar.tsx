// The formatting toolbar that appears over selected text: BlockNote's own buttons, plus a font
// and a size picker (like Word's Home tab) and buttons for a footnote and a comment.

import { useState } from "react";
import { FormattingToolbar, FormattingToolbarController, getFormattingToolbarItems, useBlockNoteEditor, useEditorState } from "@blocknote/react";
import { FONT_CHOICES, SIZE_CHOICES } from "@lumen/shared/editor/blocknote";
import { Icon } from "./Icon";
import { Popover } from "./ui";

type Styles = Record<string, unknown>;

function Picker({ label, title, options, current, onPick, width = 190, preview }: { label: string; title: string; options: readonly string[]; current: string; onPick: (v: string) => void; width?: number; preview?: (v: string) => React.CSSProperties }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        type="button"
        title={title}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => setAnchor(anchor ? null : e.currentTarget)}
        className="flex h-[30px] items-center gap-1 rounded-md px-2 text-[13px] text-fg transition-colors hover:bg-hover"
      >
        <span className="max-w-[92px] truncate">{label}</span>
        <Icon name="chevron-down" size={12} className="text-faint" />
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)} width={width}>
          <div className="max-h-72 overflow-y-auto" onMouseDown={(e) => e.preventDefault()}>
            {options.map((o) => (
              <button
                key={o}
                type="button"
                onClick={() => {
                  onPick(o);
                  setAnchor(null);
                }}
                style={preview?.(o)}
                className={`flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left text-[13.5px] hover:bg-hover ${o === current ? "text-accent" : ""}`}
              >
                {o}
                {o === current && <Icon name="check" size={14} />}
              </button>
            ))}
          </div>
        </Popover>
      )}
    </>
  );
}

function FontAndSize() {
  const editor = useBlockNoteEditor<any, any, any>();
  const styles = useEditorState({ editor, selector: ({ editor: e }) => (e ? (e.getActiveStyles() as Styles) : {}) }) ?? {};
  const font = typeof styles.font === "string" && styles.font ? styles.font : "Default";
  const size = typeof styles.size === "string" && styles.size ? styles.size : "";
  const set = (key: "font" | "size", value: string) => {
    if ((key === "font" && value === "Default") || !value) editor.removeStyles({ [key]: (styles[key] as string) ?? "" } as never);
    else editor.addStyles({ [key]: value } as never);
    editor.focus();
  };
  return (
    <>
      <Picker
        label={font}
        title="Font"
        options={FONT_CHOICES}
        current={font}
        onPick={(v) => set("font", v)}
        preview={(v) => (v === "Default" ? {} : { fontFamily: `"${v}"` })}
      />
      <Picker label={size || "Size"} title="Text size (pt)" options={["Normal", ...SIZE_CHOICES.map(String)]} current={size || "Normal"} onPick={(v) => set("size", v === "Normal" ? "" : v)} width={110} />
    </>
  );
}

/** Footnote and comment: the same as Ctrl+Alt+F and Ctrl+Alt+M (Annotations.tsx listens for these). */
function NoteButtons() {
  const press = (code: "KeyF" | "KeyM") => window.dispatchEvent(new KeyboardEvent("keydown", { code, key: code.slice(3).toLowerCase(), ctrlKey: true, altKey: true }));
  return (
    <>
      <button type="button" title="Footnote (Ctrl Alt F)" onMouseDown={(e) => e.preventDefault()} onClick={() => press("KeyF")} className="grid h-[30px] w-[30px] place-items-center rounded-md text-fg hover:bg-hover">
        <Icon name="quote" size={15} />
      </button>
      <button type="button" title="Cite a source (Ctrl Alt C)" onMouseDown={(e) => e.preventDefault()} onClick={() => window.dispatchEvent(new Event("lumen:cite"))} className="grid h-[30px] w-[30px] place-items-center rounded-md text-fg hover:bg-hover">
        <Icon name="book-open" size={15} />
      </button>
      <button type="button" title="Comment (Ctrl Alt M)" onMouseDown={(e) => e.preventDefault()} onClick={() => press("KeyM")} className="grid h-[30px] w-[30px] place-items-center rounded-md text-fg hover:bg-hover">
        <Icon name="message-square" size={15} />
      </button>
    </>
  );
}

export function WordToolbar() {
  return (
    <FormattingToolbarController
      formattingToolbar={() => (
        <FormattingToolbar>
          {getFormattingToolbarItems()}
          <FontAndSize key="font" />
          <NoteButtons key="notes" />
        </FormattingToolbar>
      )}
    />
  );
}
