import { memo, useEffect, useMemo, useRef, useState } from "react";
import { SuggestionMenuController, useCreateBlockNote } from "@blocknote/react";
import { BlockNoteView } from "@blocknote/mantine";
import { en } from "@blocknote/core/locales";
import type { BlockNoteEditor, PartialBlock } from "@blocknote/core";
import type { Block } from "@lumen/shared/schema/client";
import { isEditorBlock, toEditorBlock } from "@lumen/shared/editor";
import {
  applyRemoteUpdate,
  attachSpellcheck,
  filterSlashItems,
  lumenSchema,
  SCRIPT_ELEMENTS,
  SCRIPT_NEXT,
  slashItems,
  snapshot,
  type Misspelling,
  type SlashItem,
  type Snapshot,
  type SpellcheckHandle,
} from "@lumen/shared/editor/blocknote";
import { countWords as sharedCountWords } from "@lumen/shared/writing";
import type { PageSession } from "../data/workspace";
import { useAmbient } from "../ambient/AmbientProvider";
import { SlashMenu } from "./SlashMenu";
import { SpellMenu } from "./SpellMenu";
import { useAnnotations } from "./Annotations";
import { WordToolbar } from "./WordToolbar";
import { useCitations } from "./Citations";
import { misspelled, onDictionaryChange } from "../lib/spell";

const SAVE_DELAY = 400;
const MAX_IMAGE_SIDE = 1800;

export type LumenEditor = BlockNoteEditor<typeof lumenSchema.blockSchema, typeof lumenSchema.inlineContentSchema, typeof lumenSchema.styleSchema>;

interface Props {
  page: Block;
  session: PageSession;
  /** False for people who can only view the page. */
  editable: boolean;
  onReady?: (editor: LumenEditor) => void;
  onWords?: (words: number) => void;
  /** After each save reaches the database. */
  onSaved?: () => void;
  placeholder?: string;
  /** The formatting bar over selected text. Documents turn it off: their ribbon does that job. */
  toolbar?: boolean;
}

/** Images are stored in the page (no file storage yet), so large photos are scaled down first. */
async function imageToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < 900_000) {
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    });
  }
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(file.type === "image/png" ? "image/png" : "image/webp", 0.86);
}

const countWords = (editor: LumenEditor) => {
  let words = 0;
  const visit = (blocks: LumenEditor["document"]) => {
    for (const b of blocks) {
      if (Array.isArray(b.content)) words += sharedCountWords(b.content.map((c) => (c.type === "text" ? c.text : "")).join(""));
      visit(b.children);
    }
  };
  visit(editor.document);
  return words;
};

/**
 * The page's editor. It only reads `page` for the first render (the editor owns the document
 * afterwards), so a new copy of the same page, which arrives after every save, doesn't re-render it.
 */
export const Editor = memo(EditorInner, (a, b) => {
  for (const key of Object.keys({ ...a, ...b }) as (keyof Props)[]) {
    if (key === "page" ? a.page.id !== b.page.id : a[key] !== b[key]) return false;
  }
  return true;
});

function EditorInner({ page, session, editable, onReady, onWords, onSaved, placeholder, toolbar = true }: Props) {
  const { blocks } = session;
  const { theme, settings } = useAmbient();
  const spell = useRef<SpellcheckHandle>(undefined);
  const [misspelling, setMisspelling] = useState<Misspelling>();
  const initialContent = useMemo(() => {
    const top = page.content
      .map((id) => blocks.get(id))
      .filter((b): b is Block => !!b && isEditorBlock(b.type))
      .map((b) => toEditorBlock(b, blocks));
    return top.length ? (top as PartialBlock[]) : undefined;
    // Only the first render matters: the editor owns the document afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const editor = useCreateBlockNote(
    {
      schema: lumenSchema,
      initialContent: initialContent as never,
      uploadFile: imageToDataUrl,
      // Lumen draws its own squiggles (with the person's dictionary), so the browser's are off.
      domAttributes: { editor: { spellcheck: "false" } },
      dictionary: {
        ...en,
        placeholders: { ...en.placeholders, default: "Write, or press / for blocks", emptyDocument: placeholder ?? "Start writing, or press / for blocks" },
      },
    },
    [],
  );
  const timer = useRef<number>(undefined);
  const dirty = useRef(false);
  // The blocks as last saved or received; anything else in the editor is unsaved typing.
  const known = useRef<Snapshot>(new Map());
  const applyingRemote = useRef(false);

  const flush = () => {
    window.clearTimeout(timer.current);
    if (!dirty.current) return;
    dirty.current = false;
    known.current = snapshot(editor);
    session.save(editor.document as never).then(() => onSaved?.(), console.error);
  };

  useEffect(() => {
    onReady?.(editor);
    onWords?.(countWords(editor));
    known.current = snapshot(editor);
    // Other devices' edits show up as they arrive.
    const offRemote = session.onRemote((update) => {
      applyingRemote.current = true;
      try {
        known.current = applyRemoteUpdate(editor, update, known.current);
      } finally {
        applyingRemote.current = false;
      }
      onWords?.(countWords(editor));
      spell.current?.changed();
    });
    // Save when leaving the page or closing the window.
    window.addEventListener("beforeunload", flush);
    return () => {
      offRemote();
      window.removeEventListener("beforeunload", flush);
      flush();
      session.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!settings.spellcheck || !editable) return;
    const handle = attachSpellcheck({
      root: () => editor.domElement,
      view: () => editor.prosemirrorView,
      check: misspelled,
    });
    spell.current = handle;
    handle.invalidate();
    const off = onDictionaryChange(() => handle.invalidate());
    return () => {
      off();
      handle.destroy();
      spell.current = undefined;
      setMisspelling(undefined);
    };
  }, [editor, settings.spellcheck, editable]);

  const notes = useAnnotations(editor, editable);
  const cites = useCitations(editor, page.id, editable);

  // Screenplays: Tab moves a line through the elements (Shift+Tab back), and Enter starts the
  // element that usually comes next (a character's line is followed by dialogue, and so on).
  const onKeyDownCapture = (e: React.KeyboardEvent) => {
    if (!editable || (e.key !== "Tab" && e.key !== "Enter") || e.ctrlKey || e.altKey || e.metaKey) return;
    const block = editor.getTextCursorPosition().block;
    if ((block.type as string) !== "script") return;
    const element = String((block.props as { element?: string }).element ?? "action") as (typeof SCRIPT_ELEMENTS)[number];
    if (e.key === "Tab") {
      e.preventDefault();
      e.stopPropagation();
      const i = SCRIPT_ELEMENTS.indexOf(element);
      const next = SCRIPT_ELEMENTS[(i + (e.shiftKey ? SCRIPT_ELEMENTS.length - 1 : 1)) % SCRIPT_ELEMENTS.length]!;
      editor.updateBlock(block, { props: { element: next } } as never);
      return;
    }
    if (e.shiftKey) return;
    const before = block.id;
    window.setTimeout(() => {
      const now = editor.getTextCursorPosition().block;
      // BlockNote starts a plain paragraph after a custom block; make it the next script element.
      if (now.id !== before && ((now.type as string) === "script" || now.type === "paragraph"))
        editor.updateBlock(now, { type: "script", props: { element: SCRIPT_NEXT[element] } } as never);
    }, 0);
  };

  return (
    <div
      className="contents"
      onKeyDownCapture={onKeyDownCapture}
      onClick={notes.onClick}
      onContextMenu={(e) => {
        const m = spell.current?.at(e.clientX, e.clientY);
        if (!m) return;
        e.preventDefault();
        setMisspelling(m);
      }}
    >
    <BlockNoteView
      editor={editor}
      editable={editable}
      theme={theme.dark ? "dark" : "light"}
      slashMenu={false}
      emojiPicker={false}
      formattingToolbar={false}
      onChange={() => {
        if (applyingRemote.current) return;
        spell.current?.changed();
        dirty.current = true;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => {
          flush();
          onWords?.(countWords(editor));
        }, SAVE_DELAY);
      }}
    >
      <SuggestionMenuController<(query: string) => Promise<SlashItem[]>>
        triggerCharacter="/"
        getItems={async (query) => filterSlashItems(slashItems(editor), query)}
        suggestionMenuComponent={SlashMenu}
        onItemClick={(item) => item.onItemClick()}
      />
      {toolbar && <WordToolbar />}
    </BlockNoteView>
      {notes.card}
      {cites.picker}
      {misspelling && (
        <SpellMenu
          misspelling={misspelling}
          onReplace={(text) => spell.current?.replace(misspelling, text)}
          onClose={() => {
            setMisspelling(undefined);
            editor.focus();
          }}
        />
      )}
    </div>
  );
}
