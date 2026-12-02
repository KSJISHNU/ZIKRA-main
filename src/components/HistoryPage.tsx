import { useMemo, useState } from "react";
import type { MemoryVersionRecord, SourceRecord } from "../types";

interface HistoryPageProps {
  versions: MemoryVersionRecord[];
  sources: SourceRecord[];
  isBusy: boolean;
  onRefresh: () => void;
  onOpenMemory: (id: number) => void;
  onRestoreVersion: (memoryId: number, versionId: number) => void;
}

export function HistoryPage({
  versions,
  sources,
  isBusy,
  onRefresh,
  onOpenMemory,
  onRestoreVersion,
}: HistoryPageProps) {
  const [selectedVersionId, setSelectedVersionId] = useState<number | null>(null);

  const selectedVersion = useMemo(
    () => versions.find((v) => v.id === selectedVersionId) ?? versions[0] ?? null,
    [versions, selectedVersionId]
  );

  const previousVersion = useMemo(() => {
    if (!selectedVersion) return null;
    const sameMem = versions.filter(
      (v) => v.memory_id === selectedVersion.memory_id && v.version_number < selectedVersion.version_number
    );
    return sameMem[0] ?? null;
  }, [versions, selectedVersion]);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Memory History - Version Timeline</h1>
          <p className="muted">
            Audit trail of memory edits, approvals, version diffs, and imported conversation sources.
          </p>
        </div>
        <button type="button" className="btn btn-sm" onClick={onRefresh}>
          ↻ Refresh
        </button>
      </div>

      <div className="history-split">
        {/* Left: Version Timeline */}
        <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 12, maxHeight: 460, overflowY: "auto" }}>
          <strong style={{ fontSize: 15 }}>Timeline ({versions.length})</strong>
          {versions.length === 0 ? (
            <p className="muted" style={{ fontSize: 12.5 }}>No version history recorded yet.</p>
          ) : (
            <div className="timeline-list">
              {versions.map((v) => {
                const active = selectedVersion?.id === v.id;
                return (
                  <div
                    key={v.id}
                    className="timeline-item"
                    style={{
                      cursor: "pointer",
                      padding: "8px 10px",
                      borderRadius: 10,
                      background: active ? "rgba(139,92,246,0.16)" : "transparent",
                      border: active ? "1px solid var(--border-glow)" : "1px solid transparent",
                    }}
                    onClick={() => setSelectedVersionId(v.id)}
                  >
                    <span className="timeline-dot" />
                    <div className="row-between">
                      <strong style={{ fontSize: 13.5 }}>
                        v{v.version_number}.0 · #{v.memory_id}
                      </strong>
                      <span className="pill muted-pill">{v.status}</span>
                    </div>
                    <div className="muted" style={{ fontSize: 11.5 }}>{v.changed_at}</div>
                    <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                      {v.change_summary}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Previous vs Current Version + Restore */}
        <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {!selectedVersion ? (
            <p className="muted">Select a version from the timeline to inspect and restore.</p>
          ) : (
            <>
              <div className="row-between">
                <div className="row" style={{ gap: 8 }}>
                  <strong style={{ fontSize: 15 }}>
                    Memory #{selectedVersion.memory_id} · v{selectedVersion.version_number}.0
                  </strong>
                  <span className="pill">{selectedVersion.category}</span>
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => onOpenMemory(selectedVersion.memory_id)}
                >
                  Open Memory ↗
                </button>
              </div>

              <div className="diff-grid">
                <div className="glass-card" style={{ background: "rgba(10,8,22,0.7)", padding: 14 }}>
                  <div className="pill muted-pill" style={{ marginBottom: 10 }}>
                    Previous Version {previousVersion ? `(v${previousVersion.version_number}.0)` : ""}
                  </div>
                  <div style={{ fontSize: 13.5, lineHeight: 1.5, color: "var(--text-secondary)" }}>
                    {previousVersion ? previousVersion.content : "Initial version (no prior snapshot)."}
                  </div>
                </div>

                <div
                  className="glass-card"
                  style={{
                    background: "rgba(139,92,246,0.08)",
                    borderColor: "var(--border-glow)",
                    padding: 14,
                  }}
                >
                  <div className="pill accent-pill" style={{ marginBottom: 10 }}>
                    Selected Version (v{selectedVersion.version_number}.0)
                  </div>
                  <div style={{ fontSize: 13.5, lineHeight: 1.5 }}>
                    {selectedVersion.content}
                  </div>
                </div>
              </div>

              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={isBusy}
                  onClick={() =>
                    onRestoreVersion(selectedVersion.memory_id, selectedVersion.id)
                  }
                >
                  ↺ Restore This Version
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Imported Sources Table */}
      <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <strong style={{ fontSize: 15 }}>Imported Sources ({sources.length})</strong>
        <div className="table-wrap">
          <table className="memory-table">
            <thead>
              <tr>
                <th style={{ width: 60 }}>ID</th>
                <th>Source Name</th>
                <th style={{ width: 95 }}>Type</th>
                <th style={{ width: 95 }}>Memories</th>
                <th style={{ width: 165 }}>Imported At</th>
              </tr>
            </thead>
            <tbody>
              {sources.length === 0 ? (
                <tr>
                  <td colSpan={5} className="muted" style={{ textAlign: "center", padding: 20 }}>
                    No conversation sources imported yet.
                  </td>
                </tr>
              ) : (
                sources.map((s) => (
                  <tr key={s.id}>
                    <td>#{s.id}</td>
                    <td>
                      <div>{s.name}</div>
                      {s.url && s.url !== s.name && (
                        <div className="muted" style={{ fontSize: 11.5 }}>{s.url}</div>
                      )}
                    </td>
                    <td>{s.source_type}</td>
                    <td>{s.memory_count ?? 0}</td>
                    <td>{s.created_at}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
