import type { CloudAiSettings, LocalAiSettings } from "../types";

const LOCAL_AI_KEY = "zikra_local_ai_settings_v1";
const CLOUD_AI_KEY = "zikra_cloud_ai_settings_v1";

export const DEFAULT_LOCAL_SETTINGS: LocalAiSettings = {
  ollamaUrl: "http://localhost:11434",
  ollamaModel: "gemma3:1b",
};

export const DEFAULT_CLOUD_SETTINGS: CloudAiSettings = {
  endpoint: "https://generativelanguage.googleapis.com/v1beta/openai",
  model: "gemini-3.1-flash-lite",
};

export function loadLocalAiSettings(): LocalAiSettings {
  try {
    const raw = window.localStorage.getItem(LOCAL_AI_KEY);
    if (!raw) return { ...DEFAULT_LOCAL_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<LocalAiSettings>;
    return {
      ollamaUrl: String(parsed.ollamaUrl || DEFAULT_LOCAL_SETTINGS.ollamaUrl),
      ollamaModel: String(parsed.ollamaModel || DEFAULT_LOCAL_SETTINGS.ollamaModel),
    };
  } catch {
    return { ...DEFAULT_LOCAL_SETTINGS };
  }
}

export function saveLocalAiSettings(ollamaUrl: string, ollamaModel: string): void {
  const payload: LocalAiSettings = {
    ollamaUrl: ollamaUrl.trim(),
    ollamaModel: ollamaModel.trim(),
  };
  window.localStorage.setItem(LOCAL_AI_KEY, JSON.stringify(payload));
}

export function loadCloudSettings(): CloudAiSettings {
  try {
    const raw = window.localStorage.getItem(CLOUD_AI_KEY);
    if (!raw) return { ...DEFAULT_CLOUD_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<CloudAiSettings>;
    return {
      endpoint: String(parsed.endpoint || DEFAULT_CLOUD_SETTINGS.endpoint),
      model: String(parsed.model || DEFAULT_CLOUD_SETTINGS.model),
    };
  } catch {
    return { ...DEFAULT_CLOUD_SETTINGS };
  }
}

export function saveCloudSettings(endpoint: string, model: string): void {
  const payload: CloudAiSettings = {
    endpoint: endpoint.trim().replace(/\/+$/, ""),
    model: model.trim(),
  };
  window.localStorage.setItem(CLOUD_AI_KEY, JSON.stringify(payload));
}
