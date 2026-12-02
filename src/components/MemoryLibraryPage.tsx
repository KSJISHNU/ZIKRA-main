import { useState } from "react";
import { FolderTree } from "./FolderTree";
import type { FolderRecord, MemoryRecord, MemoryStatus, ProjectRecord } from "../types";

interface MemoryLibraryPageProps {
  folders: FolderRecord[];
  projects: ProjectRecord[];
  memories: MemoryRecord[];
  memoriesTotal: number;
  libStatus: "All" | MemoryStatus;
  libFolderId: number | "unfiled" | null;
  libProjectId: number | null;
  libCategory: string;
  libIncludeOutdated: boolean;
  libQuery: string;
  libOffset: number;
  pageLimit: number;
  categories: string[];
  showAddMemory: boolean;
  newMemContent: string;
  newMemCategory: string;
  newMemType: string;
  newMemProjectId: string;
  newMemFolderId: string;
  newMemTags: string;
  newMemApprove: boolean;
  onToggleAddMemory: () => void;
  onChangeNewMem: (patch: Partial<{
    content: string;
    category: string;
    type: string;
    projectId: string;
    folderId: string;
    tags: string;
    approve: boolean;
  }>) => void;
  onCreateManualMemory: () => void;
  onSelectFolder: (fid: number | "unfiled" | null) => void;
  onCreateFolder: (parentId: number | null) => void;
  onRenameFolder: (folder: FolderRecord) => void;
  onDeleteFolder: (folder: FolderRecord) => void;
  onChangeFilter: (patch: Partial<{
    status: "All" | MemoryStatus;
    projectId: number | null;
    category: string;
    includeOutdated: boolean;
    query: string;
    offset: number;
  }>) => void;
  onOpenMemoryDetail: (id: number) => void;
  onEditMemory: (mem: MemoryRecord) => void;
  onAssignFolders: (mem: MemoryRecord) => void;
  onApproveMemory: (id: number) => void;
  onDeleteMemory: (id: number) => void;
  onViewInGraph: (memId: number) => void;
}

export function MemoryLibraryPage({
  folders,
  projects,
  memories,
  memoriesTotal,
  libStatus,
  libFolderId,
  libProjectId,
  libCategory,
  libIncludeOutdated,
  libQuery,
  libOffset,
  pageLimit,
  categories,
  showAddMemory,
  newMemContent,
  newMemCategory,
  newMemType,
  newMemProjectId,
  newMemFolderId,
  newMemTags,
  newMemApprove,
  onToggleAddMemory,
  onChangeNewMem,
  onCreateManualMemory,
  onSelectFolder,
  onCreateFolder,
  onRenameFolder,
  onDeleteFolder,
  onChangeFilter,
  onOpenMemoryDetail,
  onEditMemory,
  onAssignFolders,
  onApproveMemory,
  onDeleteMemory,
  onViewInGraph,
}: MemoryLibraryPageProps) {
  const [viewMode, setViewMode] = useState<"list" | "grid">("list");
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [showMoreMenu, setShowMoreMenu] = useState(false);

  const selectedMemory =
    memories.find((m) => m.id === selectedId) ?? memories[0] ?? null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Memory Library</h1>
          <p className="muted">
            Organize, inspect, and filter {memoriesTotal} stored memories across collections and folders.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          onClick={onToggleAddMemory}
        >
          {showAddMemory ? "Close Add Form" : "＋ Add Memory"}
        </button>
      </div>

      {showAddMemory && (
        <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <strong>Add memory directly</strong>
          <textarea
            className="textarea"
            style={{ minHeight: 68 }}
            placeholder="Enter memory statement..."
            value={newMemContent}
            onChange={(e) => onChangeNewMem({ content: e.target.value })}
          />
          <div className="grid-2">
            <select
              className="select"
              value={newMemCategory}
              onChange={(e) => onChangeNewMem({ category: e.target.value })}
            >
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              className="select"
              value={newMemType}
              onChange={(e) => onChangeNewMem({ type: e.target.value })}
            >
              {["fact", "decision", "architecture", "project", "preference", "context", "knowledge"].map((t) => (
                <option key={t} value={t}>Type: {t}</option>
              ))}
            </select>
            <select
              className="select"
              value={newMemProjectId}
              onChange={(e) => onChangeNewMem({ projectId: e.target.value })}
            >
              <option value="">Project: None</option>
              {projects.map((p) => (
                <option key={p.id} value={String(p.id)}>Project: {p.name}</option>
              ))}
            </select>
            <select
              className="select"
              value={newMemFolderId}
              onChange={(e) => onChangeNewMem({ folderId: e.target.value })}
            >
              <option value="">Folder: Auto / Unfiled</option>
              {folders.map((f) => (
                <option key={f.id} value={String(f.id)}>{f.path || f.name}</option>
              ))}
            </select>
          </div>
          <div className="row-between">
            <input
              className="input flex-1"
              placeholder="Tags (comma-separated, e.g. sqlite, api)"
              value={newMemTags}
              onChange={(e) => onChangeNewMem({ tags: e.target.value })}
            />
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={newMemApprove}
                onChange={(e) => onChangeNewMem({ approve: e.target.checked })}
              />
              <span>Approved</span>
            </label>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={onCreateManualMemory}
            >
              Save Memory
            </button>
          </div>
        </div>
      )}

      <div className="library-3col">
        {/* Left: Collections / Folders */}
        <FolderTree
          folders={folders}
          selectedFolderId={libFolderId}
          onSelectFolder={onSelectFolder}
          onCreateFolder={onCreateFolder}
          onRenameFolder={onRenameFolder}
          onDeleteFolder={onDeleteFolder}
        />

        {/* Center: Filters + Memory Cards */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
          <div className="glass-card" style={{ padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="row">
              <input
                className="input flex-1"
                placeholder="Filter memories by keyword, tag, or phrase..."
                value={libQuery}
                onChange={(e) => onChangeFilter({ query: e.target.value, offset: 0 })}
              />
              <div className="subtab-bar">
                <button
                  type="button"
                  className={`subtab-btn ${viewMode === "list" ? "active" : ""}`}
                  onClick={() => setViewMode("list")}
                  title="List view"
                >
                  ☰
                </button>
                <button
                  type="button"
                  className={`subtab-btn ${viewMode === "grid" ? "active" : ""}`}
                  onClick={() => setViewMode("grid")}
                  title="Grid view"
                >
                  ⊞
                </button>
              </div>
            </div>
            <div className="row">
              <select
                aria-label="Filter by status"
                className="select"
                style={{ width: 125 }}
                value={libStatus}
                onChange={(e) =>
                  onChangeFilter({ status: e.target.value as "All" | MemoryStatus, offset: 0 })
                }
              >
                <option value="All">All Status</option>
                <option value="Pending">Pending</option>
                <option value="Approved">Approved</option>
              </select>
              <select
                aria-label="Filter by project"
                className="select"
                style={{ width: 145 }}
                value={libProjectId ? String(libProjectId) : ""}
                onChange={(e) =>
                  onChangeFilter({
                    projectId: e.target.value ? Number(e.target.value) : null,
                    offset: 0,
                  })
                }
              >
                <option value="">All Projects</option>
                {projects.map((p) => (
                  <option key={p.id} value={String(p.id)}>{p.name}</option>
                ))}
              </select>
              <select
                aria-label="Filter by category"
                className="select"
                style={{ width: 155 }}
                value={libCategory}
                onChange={(e) => onChangeFilter({ category: e.target.value, offset: 0 })}
              >
                <option value="All">All Categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={libIncludeOutdated}
                  onChange={(e) => onChangeFilter({ includeOutdated: e.target.checked, offset: 0 })}
                />
                <span>Include outdated</span>
              </label>
            </div>
          </div>

          {memories.length === 0 ? (
            <div className="graph-empty">
              No memories match your current filters.
            </div>
          ) : (
            <div className={viewMode === "grid" ? "memory-cards-grid" : "memory-cards-list"}>
              {memories.map((mem) => {
                const isSelected = selectedMemory?.id === mem.id;
                return (
                  <div
                    key={mem.id}
                    className={`memory-card ${isSelected ? "selected" : ""}`}
                    onClick={() => {
                      setSelectedId(mem.id);
                      setShowMoreMenu(false);
                    }}
                    onDoubleClick={() => onOpenMemoryDetail(mem.id)}
                  >
                    <div className="row-between">
                      <div className="row" style={{ gap: 6 }}>
                        {mem.project_name && (
                          <span className="pill accent-pill">Project: {mem.project_name}</span>
                        )}
                        <span className="pill">{mem.category}</span>
                        <span
                          className={`pill ${
                            mem.is_outdated
                              ? "danger-pill"
                              : mem.status === "Approved"
                                ? "green-pill"
                                : "warn-pill"
                          }`}
                        >
                          {mem.is_outdated ? "Outdated" : mem.status}
                        </span>
                      </div>
                      <span className="muted" style={{ fontSize: 11.5 }}>
                        #{mem.id}
                      </span>
                    </div>
                    <div style={{ fontSize: 13.5, fontWeight: 500, lineHeight: 1.45 }}>
                      {mem.content}
                    </div>
                    <div className="row-between muted" style={{ fontSize: 11.5 }}>
                      <span>{mem.folder_path ? `📁 ${mem.folder_path}` : "Unfiled"}</span>
                      <span>{mem.updated_at}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {memoriesTotal > pageLimit && (
            <div className="row-between" style={{ paddingTop: 4 }}>
              <span className="muted" style={{ fontSize: 12 }}>
                Showing {libOffset + 1}–{Math.min(libOffset + pageLimit, memoriesTotal)} of {memoriesTotal}
              </span>
              <div className="row">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={libOffset === 0}
                  onClick={() => onChangeFilter({ offset: Math.max(0, libOffset - pageLimit) })}
                >
                  ← Prev
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={libOffset + pageLimit >= memoriesTotal}
                  onClick={() => onChangeFilter({ offset: libOffset + pageLimit })}
                >
                  Next →
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right: Memory Details Inspector */}
        <div className="glass-card inspector-panel">
          <div className="row-between">
            <strong style={{ fontSize: 15 }}>Memory Details</strong>
            {selectedMemory && (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onOpenMemoryDetail(selectedMemory.id)}
              >
                Full View ↗
              </button>
            )}
          </div>

          {!selectedMemory ? (
            <p className="muted" style={{ fontSize: 12.5 }}>
              Select a memory card to inspect its details, confidence, and actions.
            </p>
          ) : (
            <>
              <div style={{ fontSize: 14, fontWeight: 600, lineHeight: 1.5 }}>
                {selectedMemory.content}
              </div>

              <div className="row" style={{ gap: 6 }}>
                {selectedMemory.project_name && (
                  <span className="pill accent-pill">Project: {selectedMemory.project_name}</span>
                )}
                <span className="pill">{selectedMemory.category}</span>
                <span className="pill muted-pill">{selectedMemory.memory_type}</span>
              </div>

              <div className="muted" style={{ fontSize: 12.5 }}>
                Confidence: <strong>{Math.round(selectedMemory.confidence * 100)}%</strong>
              </div>
              <div className="muted" style={{ fontSize: 12.5 }}>
                Updated: {selectedMemory.updated_at}
              </div>
              {selectedMemory.folder_path && (
                <div className="muted" style={{ fontSize: 12.5 }}>
                  Folder: 📁 {selectedMemory.folder_path}
                </div>
              )}

              <div className="row" style={{ marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm flex-1"
                  onClick={() => onEditMemory(selectedMemory)}
                >
                  ✎ Edit
                </button>
                <button
                  type="button"
                  className="btn btn-sm flex-1"
                  onClick={() => onViewInGraph(selectedMemory.id)}
                >
                  ☍ View Graph
                </button>
              </div>

              <div style={{ position: "relative" }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  style={{ width: "100%" }}
                  onClick={() => setShowMoreMenu((v) => !v)}
                >
                  More ▾
                </button>
                {showMoreMenu && (
                  <div
                    className="glass-card"
                    style={{
                      marginTop: 6,
                      padding: 8,
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                  >
                    {selectedMemory.status === "Pending" && (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => {
                          onApproveMemory(selectedMemory.id);
                          setShowMoreMenu(false);
                        }}
                      >
                        ✓ Approve Memory
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        onAssignFolders(selectedMemory);
                        setShowMoreMenu(false);
                      }}
                    >
                      📁 Assign Folders
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm danger-btn"
                      onClick={() => {
                        onDeleteMemory(selectedMemory.id);
                        setShowMoreMenu(false);
                      }}
                    >
                      🗑 Delete Memory
                    </button>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
