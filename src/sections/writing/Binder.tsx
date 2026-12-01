// The binder: the project's tree of folders and documents, in manuscript order. Drag to
// reorder or nest; each row shows its label color, status, words and whether it's compiled.

import { useEffect, useState } from "react";
import type { Binder as BinderData, BinderNode } from "@lumen/shared/client";
import { iconColor, type IconName } from "@lumen/shared/icons";
import { lumen } from "../../db/client";
import { useAmbient } from "../../ambient/AmbientProvider";
import { Icon } from "../../components/Icon";
import { SmallButton } from "../../components/Panels";
import { MenuItem, Popover } from "../../components/ui";
import { DropMarker, dropAt, useDragRow } from "../../shell/dnd";

interface Props {
  binder: BinderData;
  selected: string | undefined;
  onSelect: (id: string) => void;
}

const ROOT_ORDER = ["draft", "research", "notes"] as const;

/** Is `id` inside `node` (or the node itself)? Moving a folder into its own child is refused. */
function contains(node: BinderNode, id: string): boolean {
  return node.id === id || node.children.some((c) => contains(c, id));
}

export function BinderTree({ binder, selected, onSelect }: Props) {
  const editable = binder.project.editable;
  return (
    <div className="pb-3">
      {ROOT_ORDER.map((r) => {
        const root = binder.roots[r];
        if (!root) return null;
        return <RootItem key={r} node={root} binder={binder} selected={selected} onSelect={onSelect} editable={editable} />;
      })}
    </div>
  );
}

function RootItem({ node, binder, selected, onSelect, editable }: { node: BinderNode; binder: BinderData; selected: string | undefined; onSelect: (id: string) => void; editable: boolean }) {
  const [open, setOpen] = useState(true);
  const { props, over } = useDragRow({
    id: node.id,
    kind: "binder",
    nest: true,
    draggable: false,
    accept: (_d, where) => editable && where === "inside",
    onDrop: (d) => void lumen.writing.moveNode(d, node.id),
  });
  const active = selected === node.id;
  return (
    <div className="mt-2 first:mt-0">
      <div
        {...props}
        onClick={() => onSelect(node.id)}
        className={`group relative flex h-8 items-center gap-1 rounded-xl pr-1 transition-colors ${active ? "bg-active text-fg" : "text-faint hover:bg-hover hover:text-muted"}`}
      >
        <DropMarker where={over} />
        <button
          className="relative grid h-6 w-6 place-items-center"
          onClick={(e) => {
            e.stopPropagation();
            setOpen((v) => !v);
          }}
          aria-label={open ? "Collapse" : "Expand"}
        >
          <Icon name="chevron-right" size={13} style={{ transform: open ? "rotate(90deg)" : undefined, transition: "transform 150ms" }} />
        </button>
        <Icon name={(node.icon as IconName) ?? "folder"} size={14} className="relative" />
        <span className="relative flex-1 truncate text-[11.5px] font-medium tracking-[0.12em] uppercase">{node.title}</span>
        {node.root === "draft" && <span className="relative text-[11px] tabular-nums opacity-80">{binder.draftWords.toLocaleString()}</span>}
        {editable && (
          <span className="relative hidden gap-0.5 group-hover:flex">
            <SmallButton label="New document" icon="file-plus" onClick={() => void lumen.writing.addDocument(node.id).then(onSelect)} />
            <SmallButton label="New folder" icon="folder-plus" onClick={() => void lumen.writing.addDocument(node.id, { folder: true }).then(onSelect)} />
          </span>
        )}
      </div>
      {open &&
        (node.children.length ? (
          node.children.map((c) => <NodeItem key={c.id} node={c} parent={node} depth={0} binder={binder} selected={selected} onSelect={onSelect} editable={editable} />)
        ) : (
          <div className="py-1 pl-8 text-[12px] text-faint">Empty</div>
        ))}
    </div>
  );
}

function NodeItem({
  node,
  parent,
  depth,
  binder,
  selected,
  onSelect,
  editable,
}: {
  node: BinderNode;
  parent: BinderNode;
  depth: number;
  binder: BinderData;
  selected: string | undefined;
  onSelect: (id: string) => void;
  editable: boolean;
}) {
  const { theme } = useAmbient();
  const [open, setOpen] = useState(() => depth < 1 || (!!selected && selected !== node.id && contains(node, selected)));
  // Opening a document deep inside (from search, a card, a link) unfolds the folders above it.
  useEffect(() => {
    if (selected && selected !== node.id && contains(node, selected)) setOpen(true);
  }, [selected, node]);
  const [menu, setMenu] = useState<HTMLElement | null>(null);
  const [renaming, setRenaming] = useState(false);
  const active = selected === node.id;
  const label = binder.project.meta.labels.find((l) => l.id === node.details.label);
  const status = binder.project.meta.statuses.find((s) => s.id === node.details.status);
  const { props, over } = useDragRow({
    id: node.id,
    kind: "binder",
    nest: true,
    draggable: editable && !renaming,
    accept: (d) => editable && !contains(binder.byId.get(d) ?? node, node.id),
    onDrop: (d, where) => {
      if (where === "inside") {
        void lumen.writing.moveNode(d, node.id).catch(() => {});
        setOpen(true);
      } else void lumen.writing.moveNode(d, parent.id, dropAt(node.id, where)).catch(() => {});
    },
  });
  const icon: IconName = (node.icon as IconName) ?? (node.folder ? (open && node.children.length ? "folder-open" : "folder") : node.words ? "file-text" : "file");

  return (
    <div>
      <div
        {...props}
        onClick={() => onSelect(node.id)}
        onDoubleClick={() => editable && setRenaming(true)}
        onContextMenu={(e) => {
          e.preventDefault();
          setMenu(e.currentTarget);
        }}
        className={`group relative flex h-8 cursor-default items-center gap-1 rounded-xl pr-1.5 transition-colors ${active ? "bg-active text-fg" : "text-muted hover:bg-hover hover:text-fg"} ${node.details.include ? "" : "opacity-60"}`}
        style={{ paddingLeft: 4 + depth * 14 }}
      >
        <DropMarker where={over} indent={depth * 14} />
        <button
          className={`relative grid h-6 w-6 place-items-center rounded-md text-faint transition-opacity hover:bg-hover ${node.children.length ? "" : "pointer-events-none opacity-0"}`}
          onClick={(e) => {
            e.stopPropagation();
            setOpen((v) => !v);
          }}
          aria-label={open ? "Collapse" : "Expand"}
        >
          <Icon name="chevron-right" size={13} style={{ transform: open ? "rotate(90deg)" : undefined, transition: "transform 150ms" }} />
        </button>
        <span className="relative">
          <Icon name={icon} size={15} className={node.folder ? "text-faint" : ""} />
          {label && <span className="absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full ring-2 ring-[var(--glass)]" style={{ background: iconColor(label.color, theme.dark) }} />}
        </span>
        {renaming ? (
          <input
            autoFocus
            defaultValue={node.title === "Untitled" ? "" : node.title}
            placeholder="Title"
            onClick={(e) => e.stopPropagation()}
            onBlur={(e) => {
              if (e.target.value.trim()) void lumen.renamePage(node.id, e.target.value.trim());
              setRenaming(false);
            }}
            onKeyDown={(e) => (e.key === "Enter" || e.key === "Escape") && e.currentTarget.blur()}
            className="relative ml-1 min-w-0 flex-1 rounded-md bg-hover px-1.5 py-0.5 text-[13px] text-fg"
          />
        ) : (
          <span className={`relative ml-1 flex-1 truncate ${active ? "font-medium" : ""}`}>{node.title}</span>
        )}
        {status && !renaming && <span className="relative hidden max-w-[70px] truncate rounded-md bg-hover px-1.5 text-[10.5px] text-faint group-hover:inline">{status.name}</span>}
        {!renaming && (node.folder ? node.totalWords : node.words) > 0 && (
          <span className="relative text-[11px] text-faint tabular-nums group-hover:hidden">{(node.folder ? node.totalWords : node.words).toLocaleString()}</span>
        )}
      </div>
      {menu && (
        <Popover anchor={menu} onClose={() => setMenu(null)} width={230}>
          {editable ? (
            <>
              <MenuItem icon="file-plus" label="New document after" onClick={() => (setMenu(null), void lumen.writing.addDocument(parent.id, {}, { after: node.id }).then(onSelect))} />
              <MenuItem icon="file-plus" label="New document inside" onClick={() => (setMenu(null), setOpen(true), void lumen.writing.addDocument(node.id).then(onSelect))} />
              <MenuItem icon="folder-plus" label="New folder after" onClick={() => (setMenu(null), void lumen.writing.addDocument(parent.id, { folder: true }, { after: node.id }).then(onSelect))} />
              <MenuItem icon="pencil" label="Rename" onClick={() => (setMenu(null), setRenaming(true))} />
              <MenuItem icon={node.folder ? "file-text" : "folder"} label={node.folder ? "Make it a document" : "Make it a folder"} onClick={() => (setMenu(null), void lumen.writing.setFolder(node.id, !node.folder))} />
              <MenuItem
                icon={node.details.include ? "eye-off" : "eye"}
                label={node.details.include ? "Leave out of the manuscript" : "Include in the manuscript"}
                onClick={() => (setMenu(null), void lumen.writing.setDetails(node.id, { include: !node.details.include }))}
              />
              <MenuItem icon="camera" label="Take a snapshot" onClick={() => (setMenu(null), void lumen.writing.takeSnapshot(node.id))} />
              <MenuItem icon="trash" label="Move to trash" danger onClick={() => (setMenu(null), void lumen.setPageAlive(node.id, false))} />
            </>
          ) : (
            <div className="px-2.5 py-2 text-[13px] text-muted">You can view this project, not change it.</div>
          )}
        </Popover>
      )}
      {open &&
        node.children.map((c) => <NodeItem key={c.id} node={c} parent={node} depth={depth + 1} binder={binder} selected={selected} onSelect={onSelect} editable={editable} />)}
    </div>
  );
}
