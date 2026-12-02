import { useState } from "react";
import { api } from "../lib/api";
import type { ProjectRecord, UiPreferences } from "../types";

interface SettingsPageProps {
  cloudEndpoint: string;
  cloudModel: string;
  cloudApiKey: string;
  hasCloudKey: boolean;
  ollamaUrl: string;
  ollamaModel: string;
  projects: ProjectRecord[];
  newProjectName: string;
  newProjectDesc: string;
  editingProject: ProjectRecord | null;
  uiPrefs: UiPreferences;
  isBusy: boolean;
  onChangeCloudEndpoint: (v: string) => void;
  onChangeCloudModel: (v: string) => void;
  onChangeCloudApiKey: (v: string) => void;
  onFillGeminiPreset: () => void;
  onSaveCloudConfig: () => void;
  onTestCloudConfig: () => void;
  onRemoveCloudKey: () => void;
  onChangeOllamaUrl: (v: string) => void;
  onChangeOllamaModel: (v: string) => void;
  onSaveLocalSettings: () => void;
  onTestLocalAi: () => void;
  onChangeNewProjectName: (v: string) => void;
  onChangeNewProjectDesc: (v: string) => void;
  onCreateProject: () => void;
  onSetEditingProject: (p: ProjectRecord | null) => void;
  onUpdateProject: (p: ProjectRecord) => void;
  onDeleteProject: (p: ProjectRecord) => void;
  onChangeUiPrefs: (patch: Partial<UiPreferences>) => void;
}

export function SettingsPage({
  cloudEndpoint,
  cloudModel,
  cloudApiKey,
  hasCloudKey,
  ollamaUrl,
  ollamaModel,
  projects,
  newProjectName,
  newProjectDesc,
  editingProject,
  uiPrefs,
  isBusy,
  onChangeCloudEndpoint,
  onChangeCloudModel,
  onChangeCloudApiKey,
  onFillGeminiPreset,
  onSaveCloudConfig,
  onTestCloudConfig,
  onRemoveCloudKey,
  onChangeOllamaUrl,
  onChangeOllamaModel,
  onSaveLocalSettings,
  onTestLocalAi,
  onChangeNewProjectName,
  onChangeNewProjectDesc,
  onCreateProject,
  onSetEditingProject,
  onUpdateProject,
  onDeleteProject,
  onChangeUiPrefs,
}: SettingsPageProps) {
  const [subTab, setSubTab] = useState<"AI Providers" | "Projects" | "Appearance" | "Advanced">("AI Providers");
  const [showKey, setShowKey] = useState(false);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Settings - Configuration</h1>
          <p className="muted">
            Configure Cloud AI, local Ollama, projects, appearance, and memory export.
          </p>
        </div>
        <div className="subtab-bar">
          {(["AI Providers", "Projects", "Appearance", "Advanced"] as const).map((t) => (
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
      </div>

      {subTab === "AI Providers" && (
        <>
          <div className="settings-grid">
            <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <strong style={{ fontSize: 16, color: "#c084fc" }}>Cloud AI Configurations</strong>
                <p className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                  Configure your preferred cloud AI provider.
                </p>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="provider-preset">Provider</label>
                <select
                  id="provider-preset"
                  className="select"
                  value={cloudEndpoint.includes("generativelanguage.googleapis.com") ? "gemini" : "custom"}
                  onChange={(e) => {
                    if (e.target.value === "gemini") onFillGeminiPreset();
                  }}
                >
                  <option value="gemini">Google Gemini</option>
                  <option value="custom">Custom OpenAI-Compatible</option>
                </select>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="cloud-endpoint-input">API Base URL (HTTPS)</label>
                <input
                  id="cloud-endpoint-input"
                  className="input"
                  type="url"
                  value={cloudEndpoint}
                  onChange={(e) => onChangeCloudEndpoint(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="cloud-model-input">Model Name</label>
                <input
                  id="cloud-model-input"
                  className="input"
                  type="text"
                  value={cloudModel}
                  onChange={(e) => onChangeCloudModel(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="cloud-key-input">API Key</label>
                <div className="row" style={{ gap: 6 }}>
                  <input
                    id="cloud-key-input"
                    className="input flex-1"
                    type={showKey ? "text" : "password"}
                    placeholder={hasCloudKey ? "API key ready on server" : "Enter API key"}
                    value={cloudApiKey}
                    onChange={(e) => onChangeCloudApiKey(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setShowKey((v) => !v)}
                    title={showKey ? "Hide API key" : "Show API key"}
                  >
                    {showKey ? "🙈" : "👁"}
                  </button>
                </div>
              </div>

              <div className="row" style={{ marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={isBusy}
                  onClick={onTestCloudConfig}
                >
                  ✓ Test Connection
                </button>
                <button type="button" className="btn btn-sm" onClick={onRemoveCloudKey}>
                  Remove Key
                </button>
              </div>
            </div>

            <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <strong style={{ fontSize: 16 }}>Ollama (Local)</strong>
                <p className="muted" style={{ fontSize: 12.5, marginTop: 2 }}>
                  Use local models with Ollama. No cloud API key required.
                </p>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="ollama-url-input">Endpoint</label>
                <input
                  id="ollama-url-input"
                  className="input"
                  type="text"
                  value={ollamaUrl}
                  onChange={(e) => onChangeOllamaUrl(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="ollama-model-input">Model Name</label>
                <input
                  id="ollama-model-input"
                  className="input"
                  type="text"
                  value={ollamaModel}
                  onChange={(e) => onChangeOllamaModel(e.target.value)}
                />
              </div>

              <div className="row" style={{ marginTop: 4 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={isBusy}
                  onClick={onTestLocalAi}
                >
                  ✓ Test Connection
                </button>
              </div>
            </div>
          </div>

          <div className="glass-card row-between">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={uiPrefs.useBothLocalAndCloud}
                onChange={(e) => onChangeUiPrefs({ useBothLocalAndCloud: e.target.checked })}
              />
              <div>
                <div style={{ fontWeight: 600, color: "var(--text-primary)" }}>
                  Use both local and cloud
                </div>
                <div className="muted" style={{ fontSize: 12 }}>
                  Automatically fall back to local extraction if Cloud AI is unavailable.
                </div>
              </div>
            </label>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onSaveCloudConfig();
                onSaveLocalSettings();
              }}
            >
              Save Changes
            </button>
          </div>
        </>
      )}

      {subTab === "Projects" && (
        <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <strong style={{ fontSize: 15 }}>Projects Management</strong>
          <div className="row">
            <input
              className="input"
              style={{ width: 210 }}
              placeholder="Project name (e.g. ZIKRA)"
              value={newProjectName}
              onChange={(e) => onChangeNewProjectName(e.target.value)}
            />
            <input
              className="input flex-1"
              placeholder="Optional description"
              value={newProjectDesc}
              onChange={(e) => onChangeNewProjectDesc(e.target.value)}
            />
            <button type="button" className="btn btn-primary" onClick={onCreateProject}>
              Create Project
            </button>
          </div>

          <div className="list-widget" style={{ maxHeight: 360 }}>
            {projects.length === 0 ? (
              <div className="list-item muted">No projects yet.</div>
            ) : (
              projects.map((p) => (
                <div key={p.id} className="list-item row-between" style={{ cursor: "default" }}>
                  {editingProject?.id === p.id ? (
                    <div className="row flex-1" style={{ gap: 8 }}>
                      <input
                        className="input"
                        style={{ width: 170 }}
                        value={editingProject.name}
                        onChange={(e) => onSetEditingProject({ ...editingProject, name: e.target.value })}
                      />
                      <input
                        className="input flex-1"
                        value={editingProject.description}
                        onChange={(e) =>
                          onSetEditingProject({ ...editingProject, description: e.target.value })
                        }
                      />
                      <select
                        className="select"
                        style={{ width: 110 }}
                        value={editingProject.status}
                        onChange={(e) => onSetEditingProject({ ...editingProject, status: e.target.value })}
                      >
                        <option value="Active">Active</option>
                        <option value="Archived">Archived</option>
                      </select>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => onUpdateProject(editingProject)}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => onSetEditingProject(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <div>
                        <strong>{p.name}</strong>{" "}
                        <span className="pill muted-pill">{p.status}</span>{" "}
                        <span className="muted" style={{ fontSize: 12 }}>
                          · {p.memory_count ?? 0} memories
                        </span>
                        {p.description && (
                          <div className="muted" style={{ fontSize: 12 }}>{p.description}</div>
                        )}
                      </div>
                      <div className="row" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => onSetEditingProject(p)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm danger-btn"
                          onClick={() => onDeleteProject(p)}
                        >
                          Delete
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {subTab === "Appearance" && (
        <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 560 }}>
          <strong style={{ fontSize: 15 }}>Appearance & Profile</strong>
          <div className="field-group">
            <label className="field-label" htmlFor="display-name-input">Display Name</label>
            <input
              id="display-name-input"
              className="input"
              value={uiPrefs.displayName}
              onChange={(e) => onChangeUiPrefs({ displayName: e.target.value })}
            />
          </div>
          <div className="field-group">
            <label className="field-label">Dark Theme Variant</label>
            <div className="radio-pill-group">
              <label className={`radio-pill ${uiPrefs.themeVariant === "obsidian" ? "active" : ""}`}>
                <input
                  type="radio"
                  name="theme-var"
                  checked={uiPrefs.themeVariant === "obsidian"}
                  onChange={() => onChangeUiPrefs({ themeVariant: "obsidian" })}
                />
                <span>Neon Obsidian</span>
              </label>
              <label className={`radio-pill ${uiPrefs.themeVariant === "midnight" ? "active" : ""}`}>
                <input
                  type="radio"
                  name="theme-var"
                  checked={uiPrefs.themeVariant === "midnight"}
                  onChange={() => onChangeUiPrefs({ themeVariant: "midnight" })}
                />
                <span>Midnight Slate</span>
              </label>
            </div>
          </div>
        </div>
      )}

      {subTab === "Advanced" && (
        <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <strong style={{ fontSize: 15 }}>Memory Delivery & Export</strong>
          <p className="muted" style={{ fontSize: 12.5 }}>
            Download approved, non-outdated memories for use in external AI assistants.
          </p>
          <div className="row">
            <a
              className="btn btn-primary btn-sm"
              href={api.buildDeliveryDownloadUrl({ format: "md" })}
              download
            >
              Download Markdown (.md)
            </a>
            <a
              className="btn btn-sm"
              href={api.buildDeliveryDownloadUrl({ format: "json" })}
              download
            >
              Download JSON (.json)
            </a>
            <a
              className="btn btn-sm"
              href={api.buildDeliveryDownloadUrl({ format: "txt" })}
              download
            >
              Download Text (.txt)
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
