import { useMemo, useState } from "react";
import type { PreferenceConfirmationStatus, PreferenceRecord } from "../types";

interface PreferencesPageProps {
  preferences: PreferenceRecord[];
  categories: string[];
  categoryFilter: string;
  statusFilter: string;
  onChangeCategoryFilter: (cat: string) => void;
  onChangeStatusFilter: (status: string) => void;
  onAddPreference: () => void;
  onEditPreference: (pref: PreferenceRecord) => void;
  onDeletePreference: (id: number) => void;
  onSetStatus: (id: number, status: PreferenceConfirmationStatus) => void;
}

export function PreferencesPage({
  preferences,
  categories,
  categoryFilter,
  statusFilter,
  onChangeCategoryFilter,
  onChangeStatusFilter,
  onAddPreference,
  onEditPreference,
  onDeletePreference,
  onSetStatus,
}: PreferencesPageProps) {
  const [subTab, setSubTab] = useState<"Overview" | "Detailed" | "Insights">("Overview");

  const stats = useMemo(() => {
    const uniqueCats = new Set(preferences.map((p) => p.category)).size;
    const confirmed = preferences.filter((p) => p.confirmation_status === "Confirmed").length;
    const conflicts = preferences.filter((p) => Boolean(p.contradiction_note)).length;
    return {
      interests: uniqueCats,
      total: preferences.length,
      confirmed,
      conflicts,
    };
  }, [preferences]);

  const topInterests = useMemo(() => {
    const map = new Map<string, { sumConf: number; count: number }>();
    for (const p of preferences) {
      const prev = map.get(p.category) ?? { sumConf: 0, count: 0 };
      map.set(p.category, { sumConf: prev.sumConf + p.confidence, count: prev.count + 1 });
    }
    return Array.from(map.entries())
      .map(([cat, v]) => ({
        category: cat,
        count: v.count,
        score: Math.round((v.sumConf / v.count) * 100),
      }))
      .sort((a, b) => b.count - a.count || b.score - a.score)
      .slice(0, 5);
  }, [preferences]);

  const recentSuggestions = useMemo(
    () => preferences.filter((p) => p.confirmation_status === "Suggested").slice(0, 4),
    [preferences]
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">My Preferences - AI Insights</h1>
          <p className="muted">
            User preferences discovered across imported conversations with evidence tracking.
          </p>
        </div>
        <div className="row">
          <div className="subtab-bar">
            {(["Overview", "Detailed", "Insights"] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={`subtab-btn ${subTab === t ? "active" : ""}`}
                onClick={() => setSubTab(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={onAddPreference}>
            ＋ Add Preference
          </button>
        </div>
      </div>

      {subTab === "Overview" && (
        <>
          <div className="kpi-grid">
            <div className="glass-card kpi-card" onClick={() => setSubTab("Insights")}>
              <div className="kpi-top">
                <div className="kpi-icon-box" style={{ background: "rgba(168,85,247,0.18)", color: "#c084fc" }}>
                  ♥
                </div>
                <span className="muted" style={{ fontSize: 12.5 }}>Interests</span>
              </div>
              <div className="kpi-value">{stats.interests}</div>
            </div>
            <div className="glass-card kpi-card" onClick={() => setSubTab("Detailed")}>
              <div className="kpi-top">
                <div className="kpi-icon-box" style={{ background: "rgba(139,92,246,0.18)", color: "#a78bfa" }}>
                  ⚙
                </div>
                <span className="muted" style={{ fontSize: 12.5 }}>Preferences</span>
              </div>
              <div className="kpi-value">{stats.total}</div>
            </div>
            <div className="glass-card kpi-card" onClick={() => setSubTab("Detailed")}>
              <div className="kpi-top">
                <div className="kpi-icon-box" style={{ background: "rgba(52,211,153,0.16)", color: "#34d399" }}>
                  ✓
                </div>
                <span className="muted" style={{ fontSize: 12.5 }}>Confirmed</span>
              </div>
              <div className="kpi-value">{stats.confirmed}</div>
            </div>
            <div className="glass-card kpi-card" onClick={() => setSubTab("Insights")}>
              <div className="kpi-top">
                <div className="kpi-icon-box" style={{ background: "rgba(248,113,113,0.16)", color: "#f87171" }}>
                  ⚠
                </div>
                <span className="muted" style={{ fontSize: 12.5 }}>Conflicts</span>
              </div>
              <div className="kpi-value">{stats.conflicts}</div>
            </div>
          </div>

          <div className="grid-2">
            <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <strong style={{ fontSize: 15 }}>Top Interests</strong>
              {topInterests.length === 0 ? (
                <p className="muted" style={{ fontSize: 12.5 }}>
                  No preference categories discovered yet.
                </p>
              ) : (
                topInterests.map((item) => (
                  <div key={item.category} style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ width: 175, fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {item.category}
                    </span>
                    <div className="progress-track">
                      <div className="progress-fill" style={{ width: `${item.score}%` }} />
                    </div>
                    <span style={{ fontSize: 12, width: 38, textAlign: "right" }}>
                      {item.score}%
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="row-between">
                <strong style={{ fontSize: 15 }}>Recent Suggestions</strong>
                <button type="button" className="btn btn-sm" onClick={() => setSubTab("Detailed")}>
                  View All →
                </button>
              </div>
              {recentSuggestions.length === 0 ? (
                <p className="muted" style={{ fontSize: 12.5 }}>
                  No pending preference suggestions right now.
                </p>
              ) : (
                recentSuggestions.map((pref) => (
                  <div key={pref.id} className="list-item row-between" style={{ cursor: "default" }}>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{pref.statement}</div>
                      <div className="muted" style={{ fontSize: 11.5 }}>
                        {Math.round(pref.confidence * 100)}% confidence · {pref.category}
                      </div>
                    </div>
                    <div className="row" style={{ gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => onSetStatus(pref.id, "Confirmed")}
                      >
                        Confirm
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onSetStatus(pref.id, "Rejected")}
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </>
      )}

      {subTab === "Detailed" && (
        <>
          <div className="row">
            <select
              aria-label="Filter preferences by category"
              className="select"
              style={{ width: 240 }}
              value={categoryFilter}
              onChange={(e) => onChangeCategoryFilter(e.target.value)}
            >
              <option value="All">All Preference Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              aria-label="Filter preferences by confirmation status"
              className="select"
              style={{ width: 190 }}
              value={statusFilter}
              onChange={(e) => onChangeStatusFilter(e.target.value)}
            >
              <option value="All">All Statuses</option>
              <option value="Suggested">Suggested</option>
              <option value="Confirmed">Confirmed</option>
              <option value="Rejected">Rejected</option>
              <option value="Outdated">Outdated</option>
            </select>
          </div>

          {preferences.length === 0 ? (
            <div className="graph-empty">
              No user preferences stored for this filter yet.
            </div>
          ) : (
            <div className="pref-grid">
              {preferences.map((pref) => (
                <div key={pref.id} className="pref-card">
                  <div className="row-between">
                    <span className="pill">{pref.category}</span>
                    <span
                      className={`pill ${
                        pref.confirmation_status === "Confirmed"
                          ? "green-pill"
                          : pref.confirmation_status === "Rejected"
                            ? "danger-pill"
                            : pref.confirmation_status === "Outdated"
                              ? "muted-pill"
                              : "warn-pill"
                      }`}
                    >
                      {pref.confirmation_status}
                    </span>
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 500 }}>{pref.statement}</div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    Confidence: {Math.round(pref.confidence * 100)}% · Evidence: {pref.evidence_count}x · Source: {pref.source_label || "Imported"}
                  </div>
                  {pref.contradiction_note && (
                    <div className="pill danger-pill" style={{ whiteSpace: "normal", lineHeight: 1.35 }}>
                      Conflict note: {pref.contradiction_note}
                    </div>
                  )}
                  <div className="row" style={{ marginTop: "auto", paddingTop: 4 }}>
                    {pref.confirmation_status !== "Confirmed" && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => onSetStatus(pref.id, "Confirmed")}
                      >
                        Confirm
                      </button>
                    )}
                    {pref.confirmation_status !== "Rejected" && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onSetStatus(pref.id, "Rejected")}
                      >
                        Reject
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onEditPreference(pref)}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm danger-btn"
                      onClick={() => onDeletePreference(pref.id)}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {subTab === "Insights" && (
        <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <strong style={{ fontSize: 15 }}>Preference Conflicts & High-Confidence Signals</strong>
          {preferences.filter((p) => p.contradiction_note).length === 0 ? (
            <p className="muted" style={{ fontSize: 13 }}>
              No preference contradictions detected. Your preference profile is consistent.
            </p>
          ) : (
            preferences
              .filter((p) => p.contradiction_note)
              .map((p) => (
                <div key={p.id} className="list-item" onClick={() => onEditPreference(p)}>
                  <div className="row-between">
                    <strong>{p.statement}</strong>
                    <span className="pill danger-pill">Conflict</span>
                  </div>
                  <div className="muted" style={{ fontSize: 12, marginTop: 4 }}>
                    {p.contradiction_note}
                  </div>
                </div>
              ))
          )}
        </div>
      )}
    </div>
  );
}
