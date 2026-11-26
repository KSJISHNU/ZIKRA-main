import { useMemo, useState } from "react";
import type { FolderRecord } from "../types";

interface TreeNode extends FolderRecord {
  children: TreeNode[];
}

function buildFolderTree(folders: FolderRecord[]): TreeNode[] {
  const map = new Map<number, TreeNode>();
  for (const f of folders) {
    map.set(f.id, { ...f, children: [] });
  }
  const roots: TreeNode[] = [];
  for (const node of map.values()) {
    if (node.parent_id !== null && map.has(node.parent_id)) {
      map.get(node.parent_id)!.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

export function FolderTree({
  folders,
  selectedFolderId,
  onSelectFolder,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
}: {
  folders: FolderRecord[];
  selectedFolderId: number | "unfiled" | null;
  onSelectFolder: (folderId: number | "unfiled" | null) => void;
  onCreateFolder: (parentId: number | null) => void;
  onRenameFolder: (folder: FolderRecord) => void;
  onDeleteFolder: (folder: FolderRecord) => void;
}) {
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const tree = useMemo(() => buildFolderTree(folders), [folders]);

  const toggleCollapse = (id: number) => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const renderNode = (node: TreeNode, depth = 0) => {
    const hasChildren = node.children.length > 0;
    const isCollapsed = collapsed.has(node.id);
    const isSelected = selectedFolderId === node.id;

    return (
      <div key={node.id}>
        <div
          className={`folder-row ${isSelected ? "active" : ""}`}
          style={{ paddingLeft: 8 + depth * 14 }}
          onClick={() => onSelectFolder(node.id)}
        >
          <button
            type="button"
            className="folder-caret"
            onClick={(e) => {
              e.stopPropagation();
              if (hasChildren) toggleCollapse(node.id);
            }}
            aria-label={hasChildren ? "Toggle folder" : undefined}
          >
            {hasChildren ? (isCollapsed ? "▸" : "▾") : "·"}
          </button>
          <span className="folder-name" title={node.path || node.name}>
            {node.name}
          </span>
          <span className="folder-count">{node.memory_count ?? 0}</span>
          <span className="folder-actions" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="mini-icon-btn"
              title="New subfolder"
              onClick={() => onCreateFolder(node.id)}
            >
              +
            </button>
            <button
              type="button"
              className="mini-icon-btn"
              title="Rename / Edit folder"
              onClick={() => onRenameFolder(node)}
            >
              ✎
            </button>
            {!node.is_system && (
              <button
                type="button"
                className="mini-icon-btn danger"
                title="Delete folder"
                onClick={() => onDeleteFolder(node)}
              >
                ×
              </button>
            )}
          </span>
        </div>
        {hasChildren &&
          !isCollapsed &&
          node.children.map((child) => renderNode(child, depth + 1))}
      </div>
    );
  };

  return (
    <aside className="folder-sidebar">
      <div className="row-between" style={{ marginBottom: 8 }}>
        <strong style={{ fontSize: 13 }}>Folders</strong>
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => onCreateFolder(null)}
        >
          + New
        </button>
      </div>

      <div
        className={`folder-row ${selectedFolderId === null ? "active" : ""}`}
        onClick={() => onSelectFolder(null)}
      >
        <span className="folder-caret">◈</span>
        <span className="folder-name">All Memories</span>
      </div>

      <div
        className={`folder-row ${selectedFolderId === "unfiled" ? "active" : ""}`}
        onClick={() => onSelectFolder("unfiled")}
      >
        <span className="folder-caret">○</span>
        <span className="folder-name">Unfiled</span>
      </div>

      <div className="folder-tree-list">{tree.map((n) => renderNode(n, 0))}</div>
    </aside>
  );
}
