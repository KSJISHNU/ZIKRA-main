import type {
  DeliveryResult,
  ExportFormat,
  ExtractionAnalysisResult,
  FolderRecord,
  GraphPayload,
  MemoryCandidate,
  MemoryDetailPayload,
  MemoryRecord,
  MemoryRelationship,
  MemoryStatus,
  MemoryVersionRecord,
  OverviewStats,
  DashboardTelemetry,
  PreferenceCandidate,
  PreferenceConfirmationStatus,
  PreferenceRecord,
  ProjectRecord,
  RelationshipType,
  SmartSearchResponse,
  SourceRecord,
} from "../types";

export type { ExportFormat, DeliveryResult };

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export function postJson<T>(url: string, body: unknown): Promise<T> {
  return requestJson<T>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function patchJson<T>(url: string, body: unknown): Promise<T> {
  return requestJson<T>(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function putJson<T>(url: string, body: unknown): Promise<T> {
  return requestJson<T>(url, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function deleteJson<T>(url: string): Promise<T> {
  return requestJson<T>(url, { method: "DELETE" });
}

export const api = {
  getOverview: () => requestJson<OverviewStats>("/api/overview"),
  getOverviewTelemetry: (days = 7) =>
    requestJson<DashboardTelemetry>(`/api/overview/telemetry?days=${days}`),
  restoreMemoryVersion: (memoryId: number, versionId: number) =>
    postJson<{ memory: MemoryRecord }>(`/api/memories/${memoryId}/restore-version`, {
      versionId,
    }),

  // ---------- Memory Delivery ----------
  deliverMemories: (params: {
    topic?: string;
    format?: ExportFormat;
    projectId?: number | null;
    folderId?: number | null;
    category?: string;
    limit?: number;
    includeRelationships?: boolean;
  }) =>
    postJson<DeliveryResult>("/api/memories/deliver", params),

  /**
   * Build a GET download URL for use as an <a href> or window.open().
   * The server will add Content-Disposition: attachment.
   */
  buildDeliveryDownloadUrl: (params: {
    topic?: string;
    format?: ExportFormat;
    projectId?: number | null;
    folderId?: number | null;
    category?: string;
    limit?: number;
    includeRelationships?: boolean;
  }): string => {
    const sp = new URLSearchParams();
    sp.set("download", "true");
    if (params.format) sp.set("format", params.format);
    if (params.topic?.trim()) sp.set("topic", params.topic.trim());
    if (params.projectId) sp.set("projectId", String(params.projectId));
    if (params.folderId) sp.set("folderId", String(params.folderId));
    if (params.category) sp.set("category", params.category);
    if (params.limit) sp.set("limit", String(params.limit));
    if (params.includeRelationships === false) sp.set("includeRelationships", "false");
    return `/api/memories/deliver?${sp.toString()}`;
  },

  migrateLocalMemories: (memories: unknown[]) =>
    postJson<{ migrated: number }>("/api/memories/migrate-local", { memories }),

  queryMemories: (params: {
    status?: "All" | MemoryStatus;
    folderId?: number | "unfiled" | null;
    projectId?: number | null;
    category?: string;
    includeOutdated?: boolean;
    q?: string;
    limit?: number;
    offset?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params.status && params.status !== "All") sp.set("status", params.status);
    if (params.folderId !== null && params.folderId !== undefined) {
      sp.set("folderId", String(params.folderId));
    }
    if (params.projectId) sp.set("projectId", String(params.projectId));
    if (params.category && params.category !== "All") sp.set("category", params.category);
    if (params.includeOutdated === false) sp.set("includeOutdated", "false");
    if (params.q && params.q.trim()) sp.set("q", params.q.trim());
    if (params.limit) sp.set("limit", String(params.limit));
    if (params.offset) sp.set("offset", String(params.offset));
    return requestJson<{ memories: MemoryRecord[]; total: number }>(
      `/api/memories?${sp.toString()}`
    );
  },

  getMemoryDetail: (id: number) =>
    requestJson<MemoryDetailPayload>(`/api/memories/${id}`),

  createMemory: (body: {
    content: string;
    category: string;
    memory_type?: string;
    project_id?: number | null;
    folder_id?: number | null;
    folder_ids?: number[];
    status?: MemoryStatus;
    tags?: string[];
  }) => postJson<{ memory: MemoryRecord }>("/api/memories", body),

  updateMemory: (
    id: number,
    body: {
      content?: string;
      category?: string;
      memory_type?: string;
      status?: MemoryStatus;
      project_id?: number | null;
      folder_id?: number | null;
      is_outdated?: number | boolean;
      tags?: string[];
      change_summary?: string;
    }
  ) => patchJson<{ memory: MemoryRecord }>(`/api/memories/${id}`, body),

  assignMemoryFolders: (
    id: number,
    folderIds: number[],
    primaryFolderId: number | null
  ) =>
    putJson<{ memory: MemoryRecord }>(`/api/memories/${id}/folders`, {
      folderIds,
      primaryFolderId,
    }),

  deleteMemory: (id: number) => deleteJson<{ ok: boolean }>(`/api/memories/${id}`),

  autoRelateMemory: (id: number, endpoint: string, model: string) =>
    postJson<{ created_count: number; detail: MemoryDetailPayload }>(
      `/api/memories/${id}/auto-relate`,
      { endpoint, model }
    ),

  listFolders: () => requestJson<{ folders: FolderRecord[] }>("/api/folders"),

  createFolder: (body: {
    name: string;
    parentId?: number | null;
    projectId?: number | null;
    description?: string;
  }) => postJson<{ folder: FolderRecord }>("/api/folders", body),

  updateFolder: (
    id: number,
    body: {
      name: string;
      parentId?: number | null;
      projectId?: number | null;
      description?: string;
    }
  ) => patchJson<{ folder: FolderRecord }>(`/api/folders/${id}`, body),

  deleteFolder: (id: number) => deleteJson<{ ok: boolean }>(`/api/folders/${id}`),

  listProjects: () => requestJson<{ projects: ProjectRecord[] }>("/api/projects"),

  createProject: (name: string, description = "") =>
    postJson<{ project: ProjectRecord }>("/api/projects", { name, description }),

  updateProject: (id: number, body: { name: string; description: string; status: string }) =>
    patchJson<{ project: ProjectRecord }>(`/api/projects/${id}`, body),

  deleteProject: (id: number) => deleteJson<{ ok: boolean }>(`/api/projects/${id}`),

  createRelationship: (body: {
    source_memory_id: number;
    target_memory_id: number;
    relationship_type: RelationshipType;
    reason?: string;
  }) => postJson<{ relationship: MemoryRelationship }>("/api/relationships", body),

  deleteRelationship: (id: number) =>
    deleteJson<{ ok: boolean }>(`/api/relationships/${id}`),

  getGraph: (params: {
    projectId?: number | null;
    relationshipType?: RelationshipType | "All";
    q?: string;
    limit?: number;
  }) => {
    const sp = new URLSearchParams();
    if (params.projectId) sp.set("projectId", String(params.projectId));
    if (params.relationshipType && params.relationshipType !== "All") {
      sp.set("relationshipType", params.relationshipType);
    }
    if (params.q && params.q.trim()) sp.set("q", params.q.trim());
    if (params.limit) sp.set("limit", String(params.limit));
    return requestJson<GraphPayload>(`/api/graph?${sp.toString()}`);
  },

  listPreferences: (params?: { category?: string; confirmationStatus?: string }) => {
    const sp = new URLSearchParams();
    if (params?.category && params.category !== "All") sp.set("category", params.category);
    if (params?.confirmationStatus && params.confirmationStatus !== "All") {
      sp.set("confirmationStatus", params.confirmationStatus);
    }
    return requestJson<{ preferences: PreferenceRecord[] }>(
      `/api/preferences?${sp.toString()}`
    );
  },

  createPreference: (body: {
    statement: string;
    category: string;
    confirmation_status?: PreferenceConfirmationStatus;
  }) => postJson<{ preference: PreferenceRecord }>("/api/preferences", body),

  updatePreference: (
    id: number,
    body: {
      statement?: string;
      category?: string;
      confirmation_status?: PreferenceConfirmationStatus;
      confidence?: number;
      contradiction_note?: string;
    }
  ) => patchJson<{ preference: PreferenceRecord }>(`/api/preferences/${id}`, body),

  deletePreference: (id: number) =>
    deleteJson<{ ok: boolean }>(`/api/preferences/${id}`),

  smartSearch: (params: {
    q: string;
    projectId?: number | null;
    category?: string;
    includeOutdated?: boolean;
    includePending?: boolean;
  }) => {
    const sp = new URLSearchParams();
    sp.set("q", params.q);
    if (params.projectId) sp.set("projectId", String(params.projectId));
    if (params.category && params.category !== "All") sp.set("category", params.category);
    if (params.includeOutdated) sp.set("includeOutdated", "true");
    if (params.includePending) sp.set("includePending", "true");
    return requestJson<SmartSearchResponse>(`/api/search?${sp.toString()}`);
  },

  getHistory: () =>
    requestJson<{ versions: MemoryVersionRecord[]; sources: SourceRecord[] }>(
      "/api/history"
    ),

  analyzeImport: (body: {
    mode: "cloud" | "ollama" | "fallback";
    conversation: string;
    endpoint?: string;
    model?: string;
    ollamaUrl?: string;
    ollamaModel?: string;
  }) => postJson<ExtractionAnalysisResult>("/api/import/analyze", body),

  commitImport: (body: {
    sourceName: string;
    sourceType: "file" | "link" | "manual";
    sourceUrl?: string;
    candidates: Array<MemoryCandidate & { initial_status?: MemoryStatus }>;
    preferences: Array<PreferenceCandidate & { confirmed?: boolean }>;
  }) =>
    postJson<{
      saved_memories: MemoryRecord[];
      saved_preferences_count: number;
      created_relationships_count: number;
    }>("/api/import/commit", body),
};
