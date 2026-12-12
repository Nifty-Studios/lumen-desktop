// Documents: Word-style pages, worked on in the Documents section (sections/documents). A
// document is an ordinary page with `format.document` and a page layout (`format.layout`), so it
// syncs, shares and exports like any page; the Notes list leaves documents out, as it does
// writing projects. Opened Word files can be moved here too.

import type { PartialBlock } from "@blocknote/core";
import type { Block, Space } from "@lumen/shared/schema/client";
import { DEFAULT_LAYOUT, type PageLayout } from "@lumen/shared/compile";
import { lumen } from "../db/client";
import { fullBlocks } from "./openFile";

export const isDocument = (format: Record<string, unknown>) => !!format.document;
/** A file opened to read: it lives in the Reading section's library, not in Notes. */
export const isLibrary = (format: Record<string, unknown>) => !!format.library;

/** The workspace's reading library (files opened to read), last opened first. */
export async function listLibrary(space: Space): Promise<Block[]> {
  const books: Block[] = [];
  for (const id of space.pages) {
    const b = await lumen.getBlock(id);
    if (b?.alive && b.format.library) books.push(b);
  }
  return books.sort((a, b) => b.created_time - a.created_time);
}

/** The workspace's documents, last edited first. */
export async function listDocuments(space: Space): Promise<Block[]> {
  const docs: Block[] = [];
  for (const id of space.pages) {
    const b = await lumen.getBlock(id);
    if (b?.alive && b.format.document) docs.push(b);
  }
  return docs.sort((a, b) => b.last_edited_time - a.last_edited_time);
}

export interface DocTemplate {
  id: string;
  name: string;
  hint: string;
  layout?: Partial<PageLayout>;
  blocks: () => PartialBlock[];
}

const p = (text: string, styles: Record<string, unknown> = {}): PartialBlock => ({ type: "paragraph", content: text ? [{ type: "text", text, styles }] : [] }) as PartialBlock;
const h = (level: 1 | 2 | 3, text: string): PartialBlock => ({ type: "heading", props: { level }, content: text }) as PartialBlock;
const right = (text: string): PartialBlock => ({ type: "paragraph", props: { textAlignment: "right" }, content: text }) as PartialBlock;
const center = (text: string, styles: Record<string, unknown> = {}): PartialBlock => ({ type: "paragraph", props: { textAlignment: "center" }, content: [{ type: "text", text, styles }] }) as PartialBlock;
const bullet = (text: string): PartialBlock => ({ type: "bulletListItem", content: text }) as PartialBlock;
const today = () => new Date().toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

/** Starting points, like Word's: each is a few lines to write over. */
export const DOC_TEMPLATES: DocTemplate[] = [
  { id: "blank", name: "Blank document", hint: "An empty page", blocks: () => [] },
  {
    id: "letter",
    name: "Letter",
    hint: "Addresses, date, greeting",
    blocks: () => [right("Your name"), right("Street and number"), right("Town, postcode"), p(""), p(today()), p(""), p("Recipient's name"), p("Their address"), p(""), p("Dear …,"), p("Write your letter here."), p(""), p("Yours sincerely,"), p(""), p("Your name")],
  },
  {
    id: "report",
    name: "Report",
    hint: "Title, summary, sections",
    layout: { pageNumbers: true },
    blocks: () => [h(1, "Report title"), p("Prepared by · " + today(), { italic: true }), h(2, "Summary"), p("The findings in a few sentences."), h(2, "Background"), p(""), h(2, "Findings"), bullet("First finding"), bullet("Second finding"), h(2, "Recommendations"), p(""), h(2, "Conclusion"), p("")],
  },
  {
    id: "essay",
    name: "Essay",
    hint: "Double spaced, Times, header",
    layout: { lineHeight: 2, font: "Times New Roman", fontSize: 12, header: "Surname {page}" },
    blocks: () => [p("Your name"), p("Teacher's name"), p("Course"), p(today()), center("Title of the essay"), p("Start writing here.")],
  },
  {
    id: "resume",
    name: "Résumé",
    hint: "Experience, education, skills",
    layout: { margins: { top: 0.7, right: 0.8, bottom: 0.7, left: 0.8 }, pageNumbers: false },
    blocks: () => [h(1, "Your Name"), p("Job title · email@example.com · phone · town"), h(2, "Profile"), p("Two lines about what you do best."), h(2, "Experience"), h(3, "Role · Company"), p("Year to year", { italic: true }), bullet("What you achieved"), h(2, "Education"), h(3, "Degree · School"), p("Year", { italic: true }), h(2, "Skills"), bullet("Skill")],
  },
  {
    id: "memo",
    name: "Memo",
    hint: "To, from, date, subject",
    blocks: () => [h(1, "Memo"), p("To: "), p("From: "), p("Date: " + today()), p("Subject: "), p(""), p("Write the memo here.")],
  },
  {
    id: "minutes",
    name: "Meeting minutes",
    hint: "Attendees, agenda, actions",
    blocks: () => [h(1, "Meeting minutes"), p(today(), { italic: true }), h(2, "Attendees"), bullet(""), h(2, "Agenda"), { type: "numberedListItem", content: "" } as PartialBlock, h(2, "Decisions"), bullet(""), h(2, "Actions"), { type: "checkListItem", content: "" } as PartialBlock],
  },
];

/** A new document from a template. Returns its page id. */
export async function createDocument(space: Space, template: DocTemplate = DOC_TEMPLATES[0]!, title = "Untitled document"): Promise<string> {
  const id = await lumen.createPage(space, null);
  await lumen.store.write([
    {
      table: "block",
      id,
      changes: [
        { path: ["properties"], value: { title: [{ text: template.id === "blank" ? title : template.name }] } },
        {
          path: ["format"],
          value: {
            document: true,
            reading: "paper",
            icon: { type: "icon", name: "file-text", color: "blue" },
            layout: { ...DEFAULT_LAYOUT, showTitle: false, ...template.layout, margins: { ...DEFAULT_LAYOUT.margins, ...template.layout?.margins } },
          } as never,
        },
      ],
    },
  ]);
  const blocks = template.blocks();
  if (blocks.length) {
    const session = await lumen.openPage(id);
    try {
      await session.save(fullBlocks(blocks));
    } finally {
      session.close();
    }
  }
  return id;
}

/** Makes a page a document (an opened Word file, say), with page layout if it had none. */
export async function makeDocument(page: Block) {
  const changes: { path: string[]; value: never }[] = [{ path: ["format", "document"], value: true as never }];
  if (!page.format.layout) changes.push({ path: ["format", "layout"], value: { ...DEFAULT_LAYOUT, showTitle: false } as never });
  await lumen.store.write([{ table: "block", id: page.id, changes }]);
}
