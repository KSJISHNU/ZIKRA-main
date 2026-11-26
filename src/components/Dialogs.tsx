import { useEffect, useState } from "react";
import type {
  ExtractionAnalysisResult,
  FolderRecord,
  MemoryCandidate,
  MemoryDetailPayload,
  MemoryRecord,
  MemoryStatus,
  PreferenceCandidate,
  PreferenceRecord,
  ProjectRecord,
  RelationshipType,
} from "../types";

export interface AlertState {
  title: string;
  message: string;
  variant: "info" | "warning" | "error" | "confirm";
  onConfirm?: () => void;
}

const MEMORY_CATEGORIES = [
  "Projects",
  "Personal Profile",
  "Preferences",
  "Knowledge",
  "Technical Information",
  "Decisions",
  "Important Context",
  "General Memories",
  "Personal",
  "General",
];

const MEMORY_TYPES = [
  "fact",
  "preference",
  "decision",
  "project",
  "architecture",
  "context",
  "knowledge",
];

const RELATIONSHIP_TYPES: RelationshipType[] = [
  "BELONGS_TO",
  "RELATED_TO",
  "DEPENDS_ON",
  "SUPPORTS",
  "REPLACES",
  "CONTRADICTS",
  "DERIVED_FROM",
];

const PREFERENCE_CATEGORIES = [
  "Communication Preferences",
  "Learning Preferences",
  "Programming Preferences",
  "Development Preferences",
  "Technology Preferences",
  "Project Preferences",
  "General Preferences",
];

export function MessageDialog({
  alert,
  onClose,
}: {
  alert: AlertState | null;
  onClose: () => void;
}) {
  if (!alert) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-box small">
        <h3 className="modal-title">{alert.title}</h3>
        <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{alert.message}</p>
        <div className="row" style={{ justifyContent: "flex-end", marginTop: 6 }}>
          {alert.variant === "confirm" ? (
            <>
              <button type="button" className="btn" onClick={onClose}>
                No
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const cb = alert.onConfirm;
                  onClose();
                  cb?.();
                }}
              >
                Yes
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-primary" onClick={onClose}>
              OK
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function ReviewDialog({
  analysis,
  onSave,
  onCancel,
}: {
  analysis: ExtractionAnalysisResult | null;
  onSave: (
    selectedMemories: Array<MemoryCandidate & { initial_status: MemoryStatus }>,
    selectedPreferences: Array<PreferenceCandidate & { confirmed: boolean }>
  ) => void;
  onCancel: () => void;
}) {
  const [checkedMemories, setCheckedMemories] = useState<Set<number>>(new Set());
  const [approveDirectly, setApproveDirectly] = useState(false);
  const [checkedPrefs, setCheckedPrefs] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (!analysis) return;
    // Uncheck exact duplicates by default so user explicitly decides
    const defaultMem = new Set<number>();
    analysis.candidates.forEach((c, idx) => {
      if (!c.duplicate_match || c.duplicate_match.similarity < 0.85) {
        defaultMem.add(idx);
      }
    });
    setCheckedMemories(defaultMem);
    setCheckedPrefs(new Set(analysis.preferences.map((_, idx) => idx)));
    setApproveDirectly(false);
  }, [analysis]);

  if (!analysis) return null;

  const toggleMem = (idx: number) => {
    setCheckedMemories((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  const togglePref = (idx: number) => {
    setCheckedPrefs((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-box large">
        <div className="row-between">
          <h3 className="modal-title">Review extracted memories & preferences</h3>
          <span className="muted" style={{ fontSize: 12 }}>
            Batches: {analysis.batches_processed}
            {analysis.detected_projects.length > 0
              ? ` · Projects: ${analysis.detected_projects.join(", ")}`
              : ""}
          </span>
        </div>

        {analysis.suggested_new_folders.length > 0 && (
          <div className="note-box" style={{ fontSize: 12.5 }}>
            <strong>New dynamic folders to be created if saved:</strong>{" "}
            {analysis.suggested_new_folders.join(", ")}
          </div>
        )}

        <p style={{ margin: 0 }}>
          Select the memory candidates you want ZIKRA to save ({checkedMemories.size}/
          {analysis.candidates.length} selected):
        </p>

        <div className="list-widget" style={{ maxHeight: 260 }}>
          {analysis.candidates.map((item, idx) => (
            <label key={`${idx}-${item.content}`} className="review-item">
              <input
                type="checkbox"
                checked={checkedMemories.has(idx)}
                onChange={() => toggleMem(idx)}
              />
              <div style={{ flex: 1 }}>
                <div className="row" style={{ gap: 6, marginBottom: 3 }}>
                  <span className="pill">{item.category}</span>
                  {item.memory_type && <span className="pill muted-pill">{item.memory_type}</span>}
                  {item.project_name && <span className="pill accent-pill">{item.project_name}</span>}
                  {item.folder_path && (
                    <span className="pill folder-pill">📁 {item.folder_path}</span>
                  )}
                  {item.duplicate_match && (
                    <span className="pill warn-pill">
                      Possible duplicate ({Math.round(item.duplicate_match.similarity * 100)}% of #{item.duplicate_match.existing_memory_id})
                    </span>
                  )}
                  {item.conflict_match && (
                    <span className="pill danger-pill">
                      {item.conflict_match.conflict_type} #{item.conflict_match.existing_memory_id}
                    </span>
                  )}
                </div>
                <div>{item.content}</div>
                <div className="review-meta">
                  {typeof item.confidence === "number"
                    ? `Confidence: ${Math.round(item.confidence * 100)}%`
                    : ""}
                  {item.reason ? ` · ${item.reason}` : ""}
                  {item.suggested_relationships && item.suggested_relationships.length > 0
                    ? ` · Links: ${item.suggested_relationships
                        .map((r) => `${r.relationship_type}→#${r.target_memory_id}`)
                        .join(", ")}`
                    : ""}
                </div>
              </div>
            </label>
          ))}
        </div>

        {analysis.preferences.length > 0 && (
          <>
            <p style={{ margin: "4px 0 0" }}>
              Discovered user preferences (saved as <strong>Suggested</strong> for confirmation):
            </p>
            <div className="list-widget" style={{ maxHeight: 150, minHeight: 80 }}>
              {analysis.preferences.map((pref, idx) => (
                <label key={`${idx}-${pref.statement}`} className="review-item">
                  <input
                    type="checkbox"
                    checked={checkedPrefs.has(idx)}
                    onChange={() => togglePref(idx)}
                  />
                  <div style={{ flex: 1 }}>
                    <div className="row" style={{ gap: 6, marginBottom: 2 }}>
                      <span className="pill green-pill">{pref.category}</span>
                      <span className="muted" style={{ fontSize: 12 }}>
                        Confidence: {Math.round(pref.confidence * 100)}%
                      </span>
                      {pref.contradicts_preference_id && (
                        <span className="pill danger-pill">
                          Conflicts with #{pref.contradicts_preference_id}
                        </span>
                      )}
                    </div>
                    <div>{pref.statement}</div>
                    <div className="review-meta">{pref.reason}</div>
                  </div>
                </label>
              ))}
            </div>
          </>
        )}

        <div className="row-between">
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={approveDirectly}
              onChange={(e) => setApproveDirectly(e.target.checked)}
            />
            <span>Mark saved memories as Approved immediately</span>
          </label>
          <div className="row">
            <button type="button" className="btn" onClick={onCancel}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                onSave(
                  analysis.candidates
                    .filter((_, idx) => checkedMemories.has(idx))
                    .map((c) => ({
                      ...c,
                      initial_status: approveDirectly ? "Approved" : "Pending",
                    })),
                  analysis.preferences
                    .filter((_, idx) => checkedPrefs.has(idx))
                    .map((p) => ({ ...p, confirmed: false }))
                )
              }
            >
              Save to SQLite
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function EditMemoryDialog({
  memory,
  projects,
  folders,
  onSave,
  onCancel,
}: {
  memory: MemoryRecord | null;
  projects: ProjectRecord[];
  folders: FolderRecord[];
  onSave: (
    id: number,
    patch: {
      content: string;
      category: string;
      memory_type: string;
      project_id: number | null;
      folder_id: number | null;
      is_outdated: number;
      tags: string[];
    }
  ) => void;
  onCancel: () => void;
}) {
  const [content, setContent] = useState("");
  const [category, setCategory] = useState("General Memories");
  const [memoryType, setMemoryType] = useState("fact");
  const [projectId, setProjectId] = useState<string>("");
  const [folderId, setFolderId] = useState<string>("");
  const [isOutdated, setIsOutdated] = useState(false);
  const [tagsText, setTagsText] = useState("");

  useEffect(() => {
    if (!memory) return;
    setContent(memory.content);
    setCategory(MEMORY_CATEGORIES.includes(memory.category) ? memory.category : "General Memories");
    setMemoryType(MEMORY_TYPES.includes(memory.memory_type) ? memory.memory_type : "fact");
    setProjectId(memory.project_id ? String(memory.project_id) : "");
    setFolderId(memory.folder_id ? String(memory.folder_id) : "");
    setIsOutdated(Boolean(memory.is_outdated));
    setTagsText((memory.tags || []).join(", "));
  }, [memory]);

  if (!memory) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-box">
        <h3 className="modal-title">Edit memory #{memory.id}</h3>
        <div className="field-group">
          <label className="field-label" htmlFor="edit-memory-content">
            Memory
          </label>
          <textarea
            id="edit-memory-content"
            className="textarea"
            value={content}
            onChange={(e) => setContent(e.target.value)}
          />
        </div>

        <div className="grid-2">
          <div className="field-group">
            <label className="field-label" htmlFor="edit-memory-category">
              Category
            </label>
            <select
              id="edit-memory-category"
              className="select"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {MEMORY_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="edit-memory-type">
              Memory Type
            </label>
            <select
              id="edit-memory-type"
              className="select"
              value={memoryType}
              onChange={(e) => setMemoryType(e.target.value)}
            >
              {MEMORY_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="edit-memory-project">
              Project
            </label>
            <select
              id="edit-memory-project"
              className="select"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
            >
              <option value="">None</option>
              {projects.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="field-group">
            <label className="field-label" htmlFor="edit-memory-folder">
              Primary Folder
            </label>
            <select
              id="edit-memory-folder"
              className="select"
              value={folderId}
              onChange={(e) => setFolderId(e.target.value)}
            >
              <option value="">Unfiled</option>
              {folders.map((f) => (
                <option key={f.id} value={String(f.id)}>
                  {f.path || f.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field-group">
          <label className="field-label" htmlFor="edit-memory-tags">
            Tags (comma-separated)
          </label>
          <input
            id="edit-memory-tags"
            className="input"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            placeholder="sqlite, cloud-ai, architecture"
          />
        </div>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={isOutdated}
            onChange={(e) => setIsOutdated(e.target.checked)}
          />
          <span>Mark as outdated / superseded</span>
        </label>

        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              onSave(memory.id, {
                content: content.trim(),
                category,
                memory_type: memoryType,
                project_id: projectId ? Number(projectId) : null,
                folder_id: folderId ? Number(folderId) : null,
                is_outdated: isOutdated ? 1 : 0,
                tags: tagsText
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              })
            }
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

export function FolderPickerDialog({
  memory,
  folders,
  onSave,
  onCancel,
}: {
  memory: MemoryRecord | null;
  folders: FolderRecord[];
  onSave: (memoryId: number, folderIds: number[], primaryFolderId: number | null) => void;
  onCancel: () => void;
}) {
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [primaryId, setPrimaryId] = useState<number | null>(null);

  useEffect(() => {
    if (!memory) return;
    const ids = new Set<number>((memory.folders || []).map((f) => f.id));
    if (memory.folder_id) ids.add(memory.folder_id);
    setSelectedIds(ids);
    setPrimaryId(memory.folder_id || Array.from(ids)[0] || null);
  }, [memory]);

  if (!memory) return null;

  const toggle = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
        if (primaryId === id) {
          setPrimaryId(Array.from(next)[0] ?? null);
        }
      } else {
        next.add(id);
        if (primaryId === null) setPrimaryId(id);
      }
      return next;
    });
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-box small">
        <h3 className="modal-title">Assign folders for memory #{memory.id}</h3>
        <p className="muted" style={{ fontSize: 12.5 }}>
          A memory can belong to multiple relevant folders without duplicating the record.
        </p>
        <div className="list-widget" style={{ maxHeight: 280 }}>
          {folders.map((f) => (
            <div key={f.id} className="review-item" style={{ justifyContent: "space-between" }}>
              <label className="checkbox-row" style={{ flex: 1 }}>
                <input
                  type="checkbox"
                  checked={selectedIds.has(f.id)}
                  onChange={() => toggle(f.id)}
                />
                <span>{f.path || f.name}</span>
              </label>
              {selectedIds.has(f.id) && (
                <button
                  type="button"
                  className={`btn btn-sm ${primaryId === f.id ? "btn-primary" : ""}`}
                  onClick={() => setPrimaryId(f.id)}
                >
                  {primaryId === f.id ? "Primary" : "Set Primary"}
                </button>
              )}
            </div>
          ))}
        </div>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => onSave(memory.id, Array.from(selectedIds), primaryId)}
          >
            Save Folders
          </button>
        </div>
      </div>
    </div>
  );
}

export function FolderEditorDialog({
  state,
  folders,
  projects,
  onSave,
  onCancel,
}: {
  state: { mode: "create"; parentId: number | null } | { mode: "edit"; folder: FolderRecord } | null;
  folders: FolderRecord[];
  projects: ProjectRecord[];
  onSave: (payload: {
    id?: number;
    name: string;
    parentId: number | null;
    projectId: number | null;
    description: string;
  }) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState<string>("");
  const [projectId, setProjectId] = useState<string>("");
  const [description, setDescription] = useState("");

  useEffect(() => {
    if (!state) return;
    if (state.mode === "create") {
      setName("");
      setParentId(state.parentId ? String(state.parentId) : "");
      setProjectId("");
      setDescription("");
    } else {
      setName(state.folder.name);
      setParentId(state.folder.parent_id ? String(state.folder.parent_id) : "");
      setProjectId(state.folder.project_id ? String(state.folder.project_id) : "");
      setDescription(state.folder.description || "");
    }
  }, [state]);

  if (!state) return null;

  const editingId = state.mode === "edit" ? state.folder.id : undefined;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-box small">
        <h3 className="modal-title">
          {state.mode === "create" ? "Create folder" : "Edit folder"}
        </h3>
        <div className="field-group">
          <label className="field-label" htmlFor="folder-name-input">
            Folder name
          </label>
          <input
            id="folder-name-input"
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Architecture"
          />
        </div>
        <div className="field-group">
          <label className="field-label" htmlFor="folder-parent-select">
            Parent folder
          </label>
          <select
            id="folder-parent-select"
            className="select"
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
          >
            <option value="">Top-level (Root)</option>
            {folders
              .filter((f) => f.id !== editingId)
              .map((f) => (
                <option key={f.id} value={String(f.id)}>
                  {f.path || f.name}
                </option>
              ))}
          </select>
        </div>
        <div className="field-group">
          <label className="field-label" htmlFor="folder-project-select">
            Linked Project (optional)
          </label>
          <select
            id="folder-project-select"
            className="select"
            value={projectId}
            onChange={(e) => setProjectId(e.target.value)}
          >
            <option value="">None</option>
            {projects.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.name}
              </option>
            ))}
          </select>
        </div>
        <div className="field-group">
          <label className="field-label" htmlFor="folder-desc-input">
            Description
          </label>
          <input
            id="folder-desc-input"
            className="input"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional description"
          />
        </div>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              onSave({
                id: editingId,
                name: name.trim(),
                parentId: parentId ? Number(parentId) : null,
                projectId: projectId ? Number(projectId) : null,
                description: description.trim(),
              })
            }
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}

export function MemoryDetailDialog({
  detail,
  allMemories,
  onClose,
  onNavigateMemory,
  onEditMemory,
  onAssignFolders,
  onApproveMemory,
  onDeleteMemory,
  onCreateRelationship,
  onDeleteRelationship,
  onAutoRelate,
  isBusy,
}: {
  detail: MemoryDetailPayload | null;
  allMemories: MemoryRecord[];
  onClose: () => void;
  onNavigateMemory: (id: number) => void;
  onEditMemory: (mem: MemoryRecord) => void;
  onAssignFolders: (mem: MemoryRecord) => void;
  onApproveMemory: (id: number) => void;
  onDeleteMemory: (id: number) => void;
  onCreateRelationship: (
    sourceId: number,
    targetId: number,
    relType: RelationshipType,
    reason: string
  ) => void;
  onDeleteRelationship: (relId: number, memoryId: number) => void;
  onAutoRelate: (memoryId: number) => void;
  isBusy: boolean;
}) {
  const [targetId, setTargetId] = useState<string>("");
  const [relType, setRelType] = useState<RelationshipType>("RELATED_TO");
  const [relReason, setRelReason] = useState("");

  useEffect(() => {
    setTargetId("");
    setRelType("RELATED_TO");
    setRelReason("");
  }, [detail?.memory.id]);

  if (!detail) return null;
  const { memory, relationships, versions } = detail;

  const linkableMemories = allMemories.filter((m) => m.id !== memory.id);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-box large">
        <div className="row-between">
          <h3 className="modal-title">Memory #{memory.id} Details</h3>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="note-box" style={{ whiteSpace: "pre-wrap", fontSize: 14.5 }}>
          {memory.content}
        </div>

        <div className="row" style={{ gap: 6 }}>
          <span className="pill">{memory.category}</span>
          <span className="pill muted-pill">{memory.memory_type}</span>
          <span className={`pill ${memory.status === "Approved" ? "green-pill" : "warn-pill"}`}>
            {memory.status}
          </span>
          {memory.project_name && <span className="pill accent-pill">{memory.project_name}</span>}
          {Boolean(memory.is_outdated) && (
            <span className="pill danger-pill">Outdated</span>
          )}
          {(memory.folders || []).map((f) => (
            <span key={f.id} className="pill folder-pill">
              📁 {f.path}
            </span>
          ))}
        </div>

        <div className="detail-meta-grid">
          <div>
            <span className="muted">Source:</span> {memory.source || "Manual entry"}
          </div>
          <div>
            <span className="muted">Confidence:</span>{" "}
            {Math.round((memory.confidence ?? 0.8) * 100)}%
          </div>
          <div>
            <span className="muted">Created:</span> {memory.created_at}
          </div>
          <div>
            <span className="muted">Updated:</span> {memory.updated_at || memory.created_at}
          </div>
          {memory.reason && (
            <div style={{ gridColumn: "1 / -1" }}>
              <span className="muted">Reason:</span> {memory.reason}
            </div>
          )}
          {memory.tags && memory.tags.length > 0 && (
            <div style={{ gridColumn: "1 / -1" }}>
              <span className="muted">Tags:</span> {memory.tags.join(", ")}
            </div>
          )}
        </div>

        <div className="row">
          {memory.status !== "Approved" && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onApproveMemory(memory.id)}
            >
              Approve
            </button>
          )}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onEditMemory(memory)}
          >
            Edit Memory
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onAssignFolders(memory)}
          >
            Assign Folders
          </button>
          <button
            type="button"
            className="btn btn-sm"
            disabled={isBusy}
            onClick={() => onAutoRelate(memory.id)}
          >
            {isBusy ? "Detecting..." : "Auto-Detect Relationships (Cloud AI)"}
          </button>
          <button
            type="button"
            className="btn btn-sm danger-btn"
            onClick={() => onDeleteMemory(memory.id)}
          >
            Delete
          </button>
        </div>

        <div className="divider-line" />
        <strong style={{ fontSize: 14 }}>
          Connected Memories ({relationships.length})
        </strong>

        <div className="list-widget" style={{ minHeight: 80, maxHeight: 165 }}>
          {relationships.length === 0 ? (
            <div className="list-item muted">No connected memories yet.</div>
          ) : (
            relationships.map((rel) => {
              const isOutgoing = rel.source_memory_id === memory.id;
              const otherId = isOutgoing ? rel.target_memory_id : rel.source_memory_id;
              const otherText = isOutgoing ? rel.target_content : rel.source_content;
              return (
                <div
                  key={rel.id}
                  className="list-item row-between"
                  style={{ cursor: "default" }}
                >
                  <div
                    style={{ flex: 1, cursor: "pointer" }}
                    onClick={() => onNavigateMemory(otherId)}
                  >
                    <div className="row" style={{ gap: 6 }}>
                      <span className="pill accent-pill">
                        {isOutgoing ? "Outgoing →" : "← Incoming"} {rel.relationship_type}
                      </span>
                      <span className="muted" style={{ fontSize: 12 }}>
                        Memory #{otherId}
                      </span>
                    </div>
                    <div style={{ marginTop: 3 }}>{otherText}</div>
                    {rel.reason && <div className="review-meta">{rel.reason}</div>}
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onDeleteRelationship(rel.id, memory.id)}
                  >
                    Unlink
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="row">
          <select
            className="select flex-1"
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            aria-label="Target memory"
          >
            <option value="">Link to another memory...</option>
            {linkableMemories.map((m) => (
              <option key={m.id} value={String(m.id)}>
                #{m.id} [{m.category}] {m.content.slice(0, 65)}
              </option>
            ))}
          </select>
          <select
            className="select"
            style={{ width: 155 }}
            value={relType}
            onChange={(e) => setRelType(e.target.value as RelationshipType)}
            aria-label="Relationship type"
          >
            {RELATIONSHIP_TYPES.map((rt) => (
              <option key={rt} value={rt}>
                {rt}
              </option>
            ))}
          </select>
          <input
            className="input"
            style={{ width: 180 }}
            value={relReason}
            onChange={(e) => setRelReason(e.target.value)}
            placeholder="Reason (optional)"
          />
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={!targetId}
            onClick={() => {
              if (!targetId) return;
              onCreateRelationship(memory.id, Number(targetId), relType, relReason);
              setTargetId("");
              setRelReason("");
            }}
          >
            Connect
          </button>
        </div>

        {versions.length > 0 && (
          <>
            <strong style={{ fontSize: 13.5, marginTop: 4 }}>
              Version History ({versions.length})
            </strong>
            <div className="list-widget" style={{ minHeight: 50, maxHeight: 110 }}>
              {versions.map((v) => (
                <div key={v.id} className="list-item" style={{ cursor: "default", fontSize: 12.5 }}>
                  <strong>v{v.version_number}</strong> · {v.changed_at} ·{" "}
                  <span className="muted">{v.change_summary}</span> — {v.content}
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function EditPreferenceDialog({
  preference,
  isNew,
  onSave,
  onCancel,
}: {
  preference: PreferenceRecord | null;
  isNew: boolean;
  onSave: (payload: {
    id?: number;
    statement: string;
    category: string;
  }) => void;
  onCancel: () => void;
}) {
  const [statement, setStatement] = useState("");
  const [category, setCategory] = useState("General Preferences");

  useEffect(() => {
    if (preference) {
      setStatement(preference.statement);
      setCategory(
        PREFERENCE_CATEGORIES.includes(preference.category)
          ? preference.category
          : "General Preferences"
      );
    } else if (isNew) {
      setStatement("");
      setCategory("General Preferences");
    }
  }, [preference, isNew]);

  if (!preference && !isNew) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-box small">
        <h3 className="modal-title">
          {isNew ? "Add preference" : `Edit preference #${preference?.id}`}
        </h3>
        <div className="field-group">
          <label className="field-label" htmlFor="pref-stmt-input">
            Preference statement
          </label>
          <textarea
            id="pref-stmt-input"
            className="textarea"
            value={statement}
            onChange={(e) => setStatement(e.target.value)}
            placeholder="e.g. Prefers structured, direct technical explanations"
          />
        </div>
        <div className="field-group">
          <label className="field-label" htmlFor="pref-cat-select">
            Category
          </label>
          <select
            id="pref-cat-select"
            className="select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          >
            {PREFERENCE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
        <div className="row" style={{ justifyContent: "flex-end" }}>
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              onSave({
                id: preference?.id,
                statement: statement.trim(),
                category,
              })
            }
          >
            Save
          </button>
        </div>
      </div>
    </div>
  );
}
