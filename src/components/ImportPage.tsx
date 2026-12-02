import { useState, type RefObject } from "react";
import type { ExtractionMode } from "../types";

interface ImportPageProps {
  sharedUrl: string;
  onChangeSharedUrl: (url: string) => void;
  extractionMode: ExtractionMode;
  onChangeExtractionMode: (mode: ExtractionMode) => void;
  consentChecked: boolean;
  onChangeConsentChecked: (checked: boolean) => void;
  filePathLabel: string;
  isBusy: boolean;
  fileInputRef: RefObject<HTMLInputElement>;
  onImportSharedLink: () => void;
  onFileChosen: (file: File | null) => void;
}

export function ImportPage({
  sharedUrl,
  onChangeSharedUrl,
  extractionMode,
  onChangeExtractionMode,
  consentChecked,
  onChangeConsentChecked,
  filePathLabel,
  isBusy,
  fileInputRef,
  onImportSharedLink,
  onFileChosen,
}: ImportPageProps) {
  const [dragging, setDragging] = useState(false);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Import Memory</h1>
          <p className="muted">
            Import conversations from files or public shared links into the intelligent ZIKRA pipeline.
          </p>
        </div>
      </div>

      <div className="glass-card import-hero">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.json,.md"
            style={{ display: "none" }}
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null;
              onFileChosen(file);
              e.target.value = "";
            }}
          />

          <div
            className={`dropzone ${dragging ? "dragging" : ""}`}
            onClick={() => !isBusy && fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files?.[0] ?? null;
              if (file && !isBusy) onFileChosen(file);
            }}
          >
            <div
              style={{
                width: 54,
                height: 54,
                borderRadius: 14,
                background: "rgba(139, 92, 246, 0.2)",
                border: "1px solid var(--border-glow)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontSize: 24,
                color: "#c084fc",
              }}
            >
              ☁
            </div>
            <div style={{ fontSize: 17, fontWeight: 700 }}>
              {isBusy ? "Analyzing conversation..." : "Drag & drop files here"}
            </div>
            <div className="muted" style={{ fontSize: 13 }}>
              or click to browse · Supported: .txt, .md, .json
            </div>
            {filePathLabel && (
              <span className="pill muted-pill" style={{ marginTop: 4 }}>
                {filePathLabel}
              </span>
            )}
          </div>

          <div className="or-divider">OR</div>

          <div className="row">
            <input
              id="shared-link-input"
              className="input flex-1"
              type="url"
              placeholder="Paste ChatGPT, Claude, or Gemini shared link..."
              value={sharedUrl}
              onChange={(e) => onChangeSharedUrl(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-primary"
              disabled={isBusy}
              onClick={onImportSharedLink}
            >
              {isBusy ? "Analyzing..." : "Import"}
            </button>
          </div>
        </div>

        {/* Glowing neon document-orbit illustration */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            padding: 16,
          }}
        >
          <svg width="210" height="210" viewBox="0 0 210 210" fill="none" aria-hidden="true">
            <defs>
              <linearGradient id="docGrad" x1="50" y1="30" x2="160" y2="170" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#a855f7" stopOpacity="0.55" />
                <stop offset="100%" stopColor="#6366f1" stopOpacity="0.25" />
              </linearGradient>
            </defs>
            <circle cx="105" cy="105" r="78" fill="rgba(139,92,246,0.08)" />
            <ellipse
              cx="105"
              cy="112"
              rx="86"
              ry="28"
              transform="rotate(-18 105 112)"
              stroke="#c084fc"
              strokeWidth="2"
              strokeOpacity="0.65"
            />
            <rect
              x="64"
              y="46"
              width="82"
              height="108"
              rx="12"
              fill="url(#docGrad)"
              stroke="#c084fc"
              strokeWidth="1.8"
            />
            <rect x="78" y="68" width="54" height="8" rx="4" fill="#e9d5ff" fillOpacity="0.7" />
            <rect x="78" y="86" width="44" height="6" rx="3" fill="#c4b5fd" fillOpacity="0.55" />
            <rect x="78" y="100" width="50" height="6" rx="3" fill="#c4b5fd" fillOpacity="0.45" />
            <rect x="78" y="114" width="36" height="6" rx="3" fill="#c4b5fd" fillOpacity="0.35" />
            <circle cx="152" cy="52" r="5" fill="#e879f9" />
            <circle cx="52" cy="148" r="3.5" fill="#38bdf8" />
          </svg>
        </div>
      </div>

      {/* Extraction Mode Card */}
      <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <strong style={{ fontSize: 14 }}>Extraction Mode:</strong>
        <div className="radio-pill-group">
          {(
            [
              {
                value: "Cloud AI (custom endpoint)" as ExtractionMode,
                label: "Auto (Cloud AI)",
              },
              {
                value: "Local AI with Ollama" as ExtractionMode,
                label: "Local (Ollama)",
              },
              {
                value: "Local rule-based fallback" as ExtractionMode,
                label: "Rule-based (Offline)",
              },
            ] as const
          ).map((opt) => (
            <label
              key={opt.value}
              className={`radio-pill ${extractionMode === opt.value ? "active" : ""}`}
            >
              <input
                type="radio"
                name="extraction-mode"
                checked={extractionMode === opt.value}
                onChange={() => onChangeExtractionMode(opt.value)}
                style={{ accentColor: "#a855f7" }}
              />
              <span>{opt.label}</span>
            </label>
          ))}
        </div>

        <label className="checkbox-row" style={{ marginTop: 2 }}>
          <input
            type="checkbox"
            checked={consentChecked}
            onChange={(e) => onChangeConsentChecked(e.target.checked)}
          />
          <span>
            I understand the selected AI service will process this conversation (Cloud mode sends text to your configured provider).
          </span>
        </label>
      </div>
    </div>
  );
}
