// Reading: the files opened to read (PDF, ePub, Word). The panel holds what was read lately (each
// entry removable) and the rest of the library; the main area reads one over the theme, with its
// art and characters around the pages (the Reader, on the page's glass).

import type { Block } from "@lumen/shared/schema/client";
import { iconColor, resolveIcon } from "@lumen/shared/icons";
import { useLive } from "../../data/hooks";
import { getBlock, pageTitle, setPageAlive } from "../../data/workspace";
import { useAmbient } from "../../ambient/AmbientProvider";
import { ScenePage } from "../../ambient/Scene";
import { Icon } from "../../components/Icon";
import { PanelHeading } from "../../components/Panels";
import { Reader } from "../../components/reader/Reader";
import { ReadingList, useReadingList } from "../../components/reader/ReadingList";
import { useOpenFile } from "../../components/reader/useOpenFile";
import { listLibrary, makeDocument } from "../../lib/documents";
import { useNav, type View } from "../../shell/nav";
import type { ShellCtx } from "../../shell/Shell";
import "./reading.css";

type ReadingView = Extract<View, { section: "reading" }>;

/** The library, less what's already in "Continue reading". */
function useShelf(ctx: ShellCtx) {
  const recent = useReadingList();
  const books = useLive(() => listLibrary(ctx.space), [ctx.space]);
  if (!books || !recent) return undefined;
  const seen = new Set(recent.map((r) => r.pageId));
  return books.filter((b) => !seen.has(b.id));
}

// ---- the side panel ---------------------------------------------------------------------------

export function ReadingPanel({ view, ctx }: { view: ReadingView; ctx: ShellCtx }) {
  const nav = useNav();
  const { pick, dialog } = useOpenFile(ctx, "read");
  const shelf = useShelf(ctx);
  const { theme } = useAmbient();
  return (
    <div className="flex min-h-0 flex-1 flex-col px-2.5 pb-2">
      <button onClick={() => void pick()} className="mt-1 flex items-center gap-2.5 rounded-xl px-2 py-1.5 text-left text-muted transition-colors hover:bg-hover hover:text-fg">
        <Icon name="folder-open" size={16} /> Open a file to read…
      </button>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <PanelHeading>Continue reading</PanelHeading>
        <ReadingList compact current={view.pageId} empty="Books and files you read show here, with your place in them." />
        {!!shelf?.length && (
          <>
            <PanelHeading>Library</PanelHeading>
            {shelf.map((b) => {
              const icon = resolveIcon(b.format.icon as never, "book-open");
              return (
                <div key={b.id} className={`group relative flex h-8 items-center gap-2 rounded-xl pr-1 pl-2 transition-colors ${b.id === view.pageId ? "bg-active text-fg" : "text-muted hover:bg-hover hover:text-fg"}`}>
                  <button className="absolute inset-0 rounded-xl" aria-label={`Read ${pageTitle(b)}`} onClick={() => nav.go({ section: "reading", pageId: b.id })} />
                  <Icon name={icon.name} size={15} className="pointer-events-none relative" color={iconColor(icon.color, theme.dark)} />
                  <span className="pointer-events-none relative flex-1 truncate">{pageTitle(b)}</span>
                  {ctx.role !== "viewer" && (
                    <button className="relative hidden h-6 w-6 place-items-center rounded-md text-faint group-hover:grid hover:bg-hover hover:text-fg" title="Move to trash" onClick={() => void setPageAlive(b.id, false)}>
                      <Icon name="trash" size={13} />
                    </button>
                  )}
                </div>
              );
            })}
          </>
        )}
      </div>
      {dialog}
    </div>
  );
}

// ---- the main area ----------------------------------------------------------------------------

export function ReadingView({ view, ctx, pane }: { view: ReadingView; ctx: ShellCtx; pane: 0 | 1 }) {
  const nav = useNav();
  const page = useLive(async () => (view.pageId ? ((await getBlock(view.pageId)) ?? null) : null), [view.pageId]);
  // The theme stays whole around the pages, as on a note: its rail, its floor, its view.
  if (view.pageId && page?.alive)
    return (
      <>
        <ScenePage />
        <Reader
          key={view.pageId}
          pageId={view.pageId}
          onClose={() => nav.go({ section: "reading" }, { pane })}
          onEdit={() => void editIt(page, (id) => nav.go({ section: "documents", docId: id }, { pane }))}
        />
      </>
    );
  return (
    <>
      <ScenePage />
      <Start ctx={ctx} />
    </>
  );
}

/** Editing something from the library: it opens in Documents (and stays in the library). */
async function editIt(page: Block, go: (id: string) => void) {
  if (!page.format.document) await makeDocument(page);
  go(page.id);
}

function Start({ ctx }: { ctx: ShellCtx }) {
  const nav = useNav();
  const { pick, dialog } = useOpenFile(ctx, "read");
  const recent = useReadingList();
  const shelf = useShelf(ctx);
  const { theme } = useAmbient();
  return (
    <div className="reading-room h-full overflow-y-auto">
      <div className="scene-pad mx-auto max-w-[860px] px-10 pt-14 pb-24">
        <div className="text-[13px] text-muted">Reading</div>
        <h1 className="font-serif text-[36px] leading-tight font-semibold tracking-tight">Your library</h1>
        <p className="mt-1 max-w-[520px] text-[14px] text-muted">Books, PDFs and Word files to read over your theme. Lumen keeps your place in each one.</p>
        <button onClick={() => void pick()} className="mt-5 flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-[14px] font-medium text-accent-fg shadow-[0_14px_30px_-16px_var(--shadow)] hover:brightness-110">
          <Icon name="folder-open" size={16} /> Open a file to read
        </button>

        {!!recent?.length && (
          <section className="mt-10">
            <h2 className="mb-2 text-[11.5px] font-medium tracking-[0.14em] text-faint uppercase">Continue reading</h2>
            <div className="glass rounded-[22px] p-2">
              <ReadingList />
            </div>
          </section>
        )}

        {!!shelf?.length && (
          <section className="mt-10">
            <h2 className="mb-3 text-[11.5px] font-medium tracking-[0.14em] text-faint uppercase">Library</h2>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-4">
              {shelf.map((b) => {
                const icon = resolveIcon(b.format.icon as never, "book-open");
                const author = (b.format.book as { author?: string } | undefined)?.author;
                return (
                  <button key={b.id} onClick={() => nav.go({ section: "reading", pageId: b.id })} className="reading-cover group text-left">
                    <span className="reading-spine grid aspect-[3/4] place-items-center rounded-[14px]">
                      <Icon name={icon.name} size={30} color={iconColor(icon.color, theme.dark)} />
                    </span>
                    <span className="mt-2 line-clamp-2 block text-[13.5px] font-medium">{pageTitle(b)}</span>
                    {author && <span className="block truncate text-[12px] text-muted">{author}</span>}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {recent?.length === 0 && shelf?.length === 0 && (
          <div className="glass mt-10 flex items-center gap-4 rounded-[22px] p-5 text-[13.5px] text-muted">
            <Icon name="book-open" size={22} className="text-accent" />
            Nothing here yet. Open a PDF, ePub or Word file, choose Read, and it lands in your library.
          </div>
        )}
      </div>
      {dialog}
    </div>
  );
}
