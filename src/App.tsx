import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, postJson } from "./lib/api";
import { parseConversationFile } from "./lib/engine";
import {
  loadCloudSettings,
  loadLocalAiSettings,
  saveCloudSettings,
  saveLocalAiSettings,
} from "./lib/settings";
import { FolderTree } from "./components/FolderTree";
import { MemoryGraph } from "./components/MemoryGraph";
import {
  EditMemoryDialog,
  EditPreferenceDialog,
  FolderEditorDialog,
  FolderPickerDialog,
  MemoryDetailDialog,
  MessageDialog,
  ReviewDialog,
  type AlertState,
} from "./components/Dialogs";
import type {
  ExtractionAnalysisResult,
  ExtractionMode,
  FolderRecord,
  GraphPayload,
  MemoryCandidate,
  MemoryDetailPayload,
  MemoryRecord,
  MemoryStatus,
  MemoryVersionRecord,
  OverviewStats,
  PreferenceCandidate,
  PreferenceRecord,
  ProjectRecord,
  RelationshipType,
  SmartSearchResponse,
  SourceRecord,
} from "./types";

type TabKey =
  | "Overview"
  | "Import"
  | "Memory Library"
  | "Memory Connections"
  | "My Preferences"
  | "Smart Memory Search"
  | "Memory History"
  | "Settings"
  | "About";

const TABS: TabKey[] = [
  "Overview",
  "Import",
  "Memory Library",
  "Memory Connections",
  "My Preferences",
  "Smart Memory Search",
  "Memory History",
  "Settings",
  "About",
];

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

const PREFERENCE_CATEGORIES = [
  "Communication Preferences",
  "Learning Preferences",
  "Programming Preferences",
  "Development Preferences",
  "Technology Preferences",
  "Project Preferences",
  "General Preferences",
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

const PAGE_LIMIT = 25;

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>("Overview");
  const [hasCloudKey, setHasCloudKey] = useState(false);
  const [statusBadge, setStatusBadge] = useState("● CLOUD AI READY");
  const [isBusy, setIsBusy] = useState(false);
  const [alert, setAlert] = useState<AlertState | null>(null);

  // Global overview, folders, projects
  const [overview, setOverview] = useState<OverviewStats>({
    total: 0,
    approved: 0,
    pending: 0,
    projects: 0,
    folders: 0,
    relationships: 0,
    preferences: 0,
    confirmed_preferences: 0,
  });
  const [folders, setFolders] = useState<FolderRecord[]>([]);
  const [projects, setProjects] = useState<ProjectRecord[]>([]);

  // Memory Library state
  const [memories, setMemories] = useState<MemoryRecord[]>([]);
  const [memoriesTotal, setMemoriesTotal] = useState(0);
  const [allMemoriesRef, setAllMemoriesRef] = useState<MemoryRecord[]>([]);
  const [libStatus, setLibStatus] = useState<"All" | MemoryStatus>("All");
  const [libFolderId, setLibFolderId] = useState<number | "unfiled" | null>(null);
  const [libProjectId, setLibProjectId] = useState<number | null>(null);
  const [libCategory, setLibCategory] = useState("All");
  const [libIncludeOutdated, setLibIncludeOutdated] = useState(true);
  const [libQuery, setLibQuery] = useState("");
  const [libOffset, setLibOffset] = useState(0);

  // Quick Add Memory inline form state
  const [showAddMemory, setShowAddMemory] = useState(false);
  const [newMemContent, setNewMemContent] = useState("");
  const [newMemCategory, setNewMemCategory] = useState("General Memories");
  const [newMemType, setNewMemType] = useState("fact");
  const [newMemProjectId, setNewMemProjectId] = useState<string>("");
  const [newMemFolderId, setNewMemFolderId] = useState<string>("");
  const [newMemTags, setNewMemTags] = useState("");
  const [newMemApprove, setNewMemApprove] = useState(true);

  // Memory Modals
  const [detailPayload, setDetailPayload] = useState<MemoryDetailPayload | null>(null);
  const [editingMemory, setEditingMemory] = useState<MemoryRecord | null>(null);
  const [folderPickerMemory, setFolderPickerMemory] = useState<MemoryRecord | null>(null);
  const [folderEditorState, setFolderEditorState] = useState<
    | { mode: "create"; parentId: number | null }
    | { mode: "edit"; folder: FolderRecord }
    | null
  >(null);

  // Import state
  const [sharedUrl, setSharedUrl] = useState("");
  const [filePathLabel, setFilePathLabel] = useState("No file selected");
  const [extractionMode, setExtractionMode] =
    useState<ExtractionMode>("Cloud AI (custom endpoint)");
  const [consentChecked, setConsentChecked] = useState(false);
  const [reviewState, setReviewState] = useState<{
    analysis: ExtractionAnalysisResult;
    sourceName: string;
    sourceType: "file" | "link" | "manual";
    sourceUrl: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Memory Connections (Graph) state
  const [graphData, setGraphData] = useState<GraphPayload>({
    nodes: [],
    edges: [],
    total_memories_in_db: 0,
  });
  const [graphProjectId, setGraphProjectId] = useState<number | null>(null);
  const [graphRelType, setGraphRelType] = useState<RelationshipType | "All">("All");
  const [graphQuery, setGraphQuery] = useState("");
  const [graphLimit, setGraphLimit] = useState(50);
  const [selectedGraphNodeId, setSelectedGraphNodeId] = useState<number | null>(null);

  // Preferences state
  const [preferences, setPreferences] = useState<PreferenceRecord[]>([]);
  const [prefCategoryFilter, setPrefCategoryFilter] = useState("All");
  const [prefStatusFilter, setPrefStatusFilter] = useState("All");
  const [prefDialogState, setPrefDialogState] = useState<{
    preference: PreferenceRecord | null;
    isNew: boolean;
  }>({ preference: null, isNew: false });

  // Smart Memory Search state
  const [searchQuery, setSearchQuery] = useState("");
  const [searchProjectId, setSearchProjectId] = useState<number | null>(null);
  const [searchCategory, setSearchCategory] = useState("All");
  const [searchIncludeOutdated, setSearchIncludeOutdated] = useState(false);
  const [searchIncludePending, setSearchIncludePending] = useState(true);
  const [searchResponse, setSearchResponse] = useState<SmartSearchResponse | null>(null);

  // History state
  const [versions, setVersions] = useState<MemoryVersionRecord[]>([]);
  const [sources, setSources] = useState<SourceRecord[]>([]);

  // Settings: Cloud + Ollama + Projects
  const [ollamaUrl, setOllamaUrl] = useState(() => loadLocalAiSettings().ollamaUrl);
  const [ollamaModel, setOllamaModel] = useState(() => loadLocalAiSettings().ollamaModel);
  const [cloudEndpoint, setCloudEndpoint] = useState(() => loadCloudSettings().endpoint);
  const [cloudModel, setCloudModel] = useState(() => loadCloudSettings().model);
  const [cloudApiKey, setCloudApiKey] = useState("");
  const [newProjectName, setNewProjectName] = useState("");
  const [newProjectDesc, setNewProjectDesc] = useState("");
  const [editingProject, setEditingProject] = useState<ProjectRecord | null>(null);

  const loadCoreMetadata = useCallback(async () => {
    const [ov, fl, pr, refList] = await Promise.all([
      api.getOverview(),
      api.listFolders(),
      api.listProjects(),
      api.queryMemories({ limit: 200 }),
    ]);
    setOverview(ov);
    setFolders(fl.folders);
    setProjects(pr.projects);
    setAllMemoriesRef(refList.memories);
  }, []);

  const loadMemories = useCallback(async () => {
    const data = await api.queryMemories({
      status: libStatus,
      folderId: libFolderId,
      projectId: libProjectId,
      category: libCategory,
      includeOutdated: libIncludeOutdated,
      q: libQuery,
      limit: PAGE_LIMIT,
      offset: libOffset,
    });
    setMemories(data.memories);
    setMemoriesTotal(data.total);
  }, [libStatus, libFolderId, libProjectId, libCategory, libIncludeOutdated, libQuery, libOffset]);

  const loadGraph = useCallback(async () => {
    const data = await api.getGraph({
      projectId: graphProjectId,
      relationshipType: graphRelType,
      q: graphQuery,
      limit: graphLimit,
    });
    setGraphData(data);
    setSelectedGraphNodeId((prev) =>
      prev && data.nodes.some((n) => n.id === prev) ? prev : data.nodes[0]?.id ?? null
    );
  }, [graphProjectId, graphRelType, graphQuery, graphLimit]);

  const loadPreferences = useCallback(async () => {
    const data = await api.listPreferences({
      category: prefCategoryFilter,
      confirmationStatus: prefStatusFilter,
    });
    setPreferences(data.preferences);
  }, [prefCategoryFilter, prefStatusFilter]);

  const loadHistory = useCallback(async () => {
    const data = await api.getHistory();
    setVersions(data.versions);
    setSources(data.sources);
  }, []);

  // Initial mount: migrate legacy localStorage memories into SQLite once, then fetch core data
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const alreadyMigrated = window.localStorage.getItem("zikra_memories_migrated_v1");
        const legacyRaw = window.localStorage.getItem("zikra_memories_v1");
        if (!alreadyMigrated && legacyRaw) {
          const parsed = JSON.parse(legacyRaw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            await api.migrateLocalMemories(parsed);
          }
          window.localStorage.setItem("zikra_memories_migrated_v1", "1");
        }
      } catch {
        // Ignore malformed legacy storage
      }

      try {
        const keyRes = await fetch("/api/cloud/key-status")
          .then((r) => r.json() as Promise<{ hasKey?: boolean }>)
          .catch(() => ({ hasKey: false }));
        if (!cancelled) {
          const has = Boolean(keyRes.hasKey);
          setHasCloudKey(has);
          setStatusBadge(has ? "● CLOUD AI READY" : "● SQLITE READY");
        }
        await loadCoreMetadata();
      } catch {
        // Initial load error handled cleanly
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadCoreMetadata]);

  useEffect(() => {
    void loadMemories().catch(() => {});
  }, [loadMemories]);

  useEffect(() => {
    if (activeTab === "Memory Connections") {
      void loadGraph().catch(() => {});
    } else if (activeTab === "My Preferences") {
      void loadPreferences().catch(() => {});
    } else if (activeTab === "Memory History") {
      void loadHistory().catch(() => {});
    }
  }, [activeTab, loadGraph, loadPreferences, loadHistory]);

  const refreshAll = async () => {
    await Promise.all([
      loadCoreMetadata(),
      loadMemories(),
      loadPreferences(),
      loadGraph(),
      loadHistory(),
    ]);
  };

  // ---------- Memory Detail Helper ----------
  const openMemoryDetail = async (id: number) => {
    try {
      const detail = await api.getMemoryDetail(id);
      setDetailPayload(detail);
    } catch (err) {
      setAlert({
        title: "Could not open memory",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    }
  };

  // ---------- Import Workflow ----------
  const executeImportAnalysis = async (
    mode: "cloud" | "ollama" | "fallback",
    conversation: string,
    sourceName: string,
    sourceType: "file" | "link" | "manual",
    sourceUrl = ""
  ) => {
    setIsBusy(true);
    try {
      const cloud = loadCloudSettings();
      const local = loadLocalAiSettings();
      const analysis = await api.analyzeImport({
        mode,
        conversation,
        endpoint: cloud.endpoint,
        model: cloud.model,
        ollamaUrl: local.ollamaUrl,
        ollamaModel: local.ollamaModel,
      });

      if (analysis.candidates.length === 0 && analysis.preferences.length === 0) {
        setAlert({
          title: "No candidates found",
          message: "No useful memory candidates or user preferences were identified.",
          variant: "info",
        });
        return;
      }
      setReviewState({ analysis, sourceName, sourceType, sourceUrl });
    } catch (err) {
      setAlert({
        title: "Import analysis failed",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    } finally {
      setIsBusy(false);
    }
  };

  const runExtractionAndReview = async (
    content: string,
    sourceName: string,
    sourceType: "file" | "link" | "manual",
    sourceUrl = ""
  ) => {
    if (!consentChecked) {
      setAlert({
        title: "Confirmation required",
        message: "Confirm how the selected AI engine will process this conversation.",
        variant: "warning",
      });
      return;
    }

    if (extractionMode.startsWith("Cloud AI")) {
      const cloud = loadCloudSettings();
      if (!cloud.endpoint.startsWith("https://") || !cloud.model) {
        setAlert({
          title: "Cloud settings missing",
          message: "Configure the HTTPS endpoint and model in Settings.",
          variant: "warning",
        });
        setActiveTab("Settings");
        return;
      }

      const keyCheck = await fetch("/api/cloud/key-status")
        .then((r) => r.json() as Promise<{ hasKey?: boolean }>)
        .catch(() => ({ hasKey: hasCloudKey }));

      if (!keyCheck.hasKey) {
        setAlert({
          title: "Cloud API key missing",
          message: "Save a Cloud API key in Settings.",
          variant: "warning",
        });
        setActiveTab("Settings");
        return;
      }

      setAlert({
        title: "Send conversation to cloud?",
        message:
          "This conversation will be transmitted to the configured Cloud AI provider for memory classification, folder assignment, relationship detection, and preference discovery. Continue?",
        variant: "confirm",
        onConfirm: () => {
          void executeImportAnalysis("cloud", content, sourceName, sourceType, sourceUrl);
        },
      });
      return;
    }

    if (extractionMode.startsWith("Local AI")) {
      await executeImportAnalysis("ollama", content, sourceName, sourceType, sourceUrl);
      return;
    }

    await executeImportAnalysis("fallback", content, sourceName, sourceType, sourceUrl);
  };

  const handleFileChosen = async (file: File | null) => {
    if (!file) return;
    setFilePathLabel(file.name);
    try {
      const text = await file.text();
      const parsed = parseConversationFile(file.name, text);
      await runExtractionAndReview(parsed, file.name, "file");
    } catch (err) {
      setAlert({
        title: "Import failed",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    }
  };

  const handleImportSharedLink = async () => {
    const url = sharedUrl.trim();
    if (!url) {
      setAlert({
        title: "Link required",
        message: "Paste a public shared conversation URL first.",
        variant: "info",
      });
      return;
    }
    if (!consentChecked) {
      setAlert({
        title: "Confirmation required",
        message: "Confirm that the selected AI engine will process this conversation.",
        variant: "warning",
      });
      return;
    }
    setIsBusy(true);
    try {
      const maxChars = extractionMode.startsWith("Local AI") ? 8000 : 24000;
      const data = await postJson<{ conversation: string }>("/api/import-link", {
        url,
        maxChars,
      });
      setIsBusy(false);
      await runExtractionAndReview(data.conversation, url, "link", url);
    } catch (err) {
      setIsBusy(false);
      setAlert({
        title: "Shared-link import failed",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    }
  };

  const handleCommitReview = async (
    selectedMemories: Array<MemoryCandidate & { initial_status: MemoryStatus }>,
    selectedPreferences: Array<PreferenceCandidate & { confirmed: boolean }>
  ) => {
    if (!reviewState) return;
    const { sourceName, sourceType, sourceUrl } = reviewState;
    setReviewState(null);
    setIsBusy(true);
    try {
      const result = await api.commitImport({
        sourceName,
        sourceType,
        sourceUrl,
        candidates: selectedMemories,
        preferences: selectedPreferences,
      });
      await refreshAll();
      setAlert({
        title: "Import saved to SQLite",
        message: `Saved ${result.saved_memories.length} memory record(s), created ${result.created_relationships_count} relationship(s), and updated ${result.saved_preferences_count} preference(s).`,
        variant: "info",
      });
    } catch (err) {
      setAlert({
        title: "Save failed",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    } finally {
      setIsBusy(false);
    }
  };

  // ---------- Memory Library Actions ----------
  const handleCreateManualMemory = async () => {
    if (!newMemContent.trim()) {
      setAlert({
        title: "Content required",
        message: "Enter the memory text before saving.",
        variant: "warning",
      });
      return;
    }
    try {
      await api.createMemory({
        content: newMemContent.trim(),
        category: newMemCategory,
        memory_type: newMemType,
        project_id: newMemProjectId ? Number(newMemProjectId) : null,
        folder_id: newMemFolderId ? Number(newMemFolderId) : null,
        folder_ids: newMemFolderId ? [Number(newMemFolderId)] : undefined,
        status: newMemApprove ? "Approved" : "Pending",
        tags: newMemTags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
      });
      setNewMemContent("");
      setNewMemTags("");
      setShowAddMemory(false);
      await refreshAll();
    } catch (err) {
      setAlert({
        title: "Could not create memory",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    }
  };

  const handleApproveMemory = async (id: number) => {
    try {
      await api.updateMemory(id, {
        status: "Approved",
        change_summary: "Approved by user",
      });
      await refreshAll();
      if (detailPayload?.memory.id === id) {
        await openMemoryDetail(id);
      }
    } catch (err) {
      setAlert({
        title: "Approve failed",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    }
  };

  const handleDeleteMemory = (id: number) => {
    setAlert({
      title: "Delete memory",
      message: `Delete memory #${id} permanently from SQLite?`,
      variant: "confirm",
      onConfirm: async () => {
        try {
          await api.deleteMemory(id);
          if (detailPayload?.memory.id === id) setDetailPayload(null);
          await refreshAll();
        } catch (err) {
          setAlert({
            title: "Delete failed",
            message: err instanceof Error ? err.message : String(err),
            variant: "error",
          });
        }
      },
    });
  };

  const handleSaveMemoryEdit = async (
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
  ) => {
    if (!patch.content) {
      setAlert({
        title: "Content required",
        message: "Memory content cannot be empty.",
        variant: "warning",
      });
      return;
    }
    try {
      await api.updateMemory(id, {
        ...patch,
        change_summary: "Edited in Memory Library",
      });
      setEditingMemory(null);
      await refreshAll();
      if (detailPayload?.memory.id === id) {
        await openMemoryDetail(id);
      }
    } catch (err) {
      setAlert({
        title: "Update failed",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    }
  };

  const handleSaveFolderAssignment = async (
    memoryId: number,
    folderIds: number[],
    primaryFolderId: number | null
  ) => {
    try {
      await api.assignMemoryFolders(memoryId, folderIds, primaryFolderId);
      setFolderPickerMemory(null);
      await refreshAll();
      if (detailPayload?.memory.id === memoryId) {
        await openMemoryDetail(memoryId);
      }
    } catch (err) {
      setAlert({
        title: "Folder assignment failed",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    }
  };

  // ---------- Folder CRUD ----------
  const handleSaveFolder = async (payload: {
    id?: number;
    name: string;
    parentId: number | null;
    projectId: number | null;
    description: string;
  }) => {
    if (!payload.name) {
      setAlert({
        title: "Folder name required",
        message: "Enter a folder name.",
        variant: "warning",
      });
      return;
    }
    try {
      if (payload.id) {
        await api.updateFolder(payload.id, payload);
      } else {
        await api.createFolder(payload);
      }
      setFolderEditorState(null);
      await refreshAll();
    } catch (err) {
      setAlert({
        title: "Folder save failed",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    }
  };

  const handleDeleteFolder = (folder: FolderRecord) => {
    setAlert({
      title: "Delete folder",
      message: `Delete folder "${folder.path || folder.name}"? Memories inside will remain in the database.`,
      variant: "confirm",
      onConfirm: async () => {
        try {
          await api.deleteFolder(folder.id);
          if (libFolderId === folder.id) setLibFolderId(null);
          await refreshAll();
        } catch (err) {
          setAlert({
            title: "Delete folder failed",
            message: err instanceof Error ? err.message : String(err),
            variant: "error",
          });
        }
      },
    });
  };

  // ---------- Relationships ----------
  const handleCreateRelationship = async (
    sourceId: number,
    targetId: number,
    relType: RelationshipType,
    reason: string
  ) => {
    try {
      await api.createRelationship({
        source_memory_id: sourceId,
        target_memory_id: targetId,
        relationship_type: relType,
        reason,
      });
      await refreshAll();
      await openMemoryDetail(sourceId);
    } catch (err) {
      setAlert({
        title: "Relationship error",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    }
  };

  const handleDeleteRelationship = async (relId: number, memoryId: number) => {
    try {
      await api.deleteRelationship(relId);
      await refreshAll();
      await openMemoryDetail(memoryId);
    } catch (err) {
      setAlert({
        title: "Unlink failed",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    }
  };

  const handleAutoRelate = async (memoryId: number) => {
    const cloud = loadCloudSettings();
    if (!cloud.endpoint.startsWith("https://") || !cloud.model) {
      setAlert({
        title: "Cloud settings incomplete",
        message: "Configure Cloud AI settings first.",
        variant: "warning",
      });
      return;
    }
    setIsBusy(true);
    try {
      const res = await api.autoRelateMemory(memoryId, cloud.endpoint, cloud.model);
      setDetailPayload(res.detail);
      await refreshAll();
      setAlert({
        title: "Auto-relationship scan complete",
        message: `Added ${res.created_count} new relationship(s) via Cloud AI.`,
        variant: "info",
      });
    } catch (err) {
      setAlert({
        title: "Auto-relate failed",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    } finally {
      setIsBusy(false);
    }
  };

  // ---------- Preferences ----------
  const handleSavePreference = async (payload: {
    id?: number;
    statement: string;
    category: string;
  }) => {
    if (!payload.statement) {
      setAlert({
        title: "Statement required",
        message: "Enter a preference statement.",
        variant: "warning",
      });
      return;
    }
    try {
      if (payload.id) {
        await api.updatePreference(payload.id, {
          statement: payload.statement,
          category: payload.category,
        });
      } else {
        await api.createPreference({
          statement: payload.statement,
          category: payload.category,
          confirmation_status: "Confirmed",
        });
      }
      setPrefDialogState({ preference: null, isNew: false });
      await refreshAll();
    } catch (err) {
      setAlert({
        title: "Could not save preference",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    }
  };

  const handleSetPreferenceStatus = async (
    id: number,
    confirmation_status: "Confirmed" | "Rejected" | "Outdated" | "Suggested"
  ) => {
    try {
      await api.updatePreference(id, { confirmation_status });
      await refreshAll();
    } catch (err) {
      setAlert({
        title: "Update failed",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    }
  };

  const handleDeletePreference = (id: number) => {
    setAlert({
      title: "Delete preference",
      message: "Delete this user preference permanently?",
      variant: "confirm",
      onConfirm: async () => {
        try {
          await api.deletePreference(id);
          await refreshAll();
        } catch (err) {
          setAlert({
            title: "Delete failed",
            message: err instanceof Error ? err.message : String(err),
            variant: "error",
          });
        }
      },
    });
  };

  // ---------- Smart Search ----------
  const handleRunSmartSearch = async () => {
    const q = searchQuery.trim();
    if (!q) {
      setSearchResponse(null);
      return;
    }
    setIsBusy(true);
    try {
      const res = await api.smartSearch({
        q,
        projectId: searchProjectId,
        category: searchCategory,
        includeOutdated: searchIncludeOutdated,
        includePending: searchIncludePending,
      });
      setSearchResponse(res);
    } catch (err) {
      setAlert({
        title: "Search failed",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    } finally {
      setIsBusy(false);
    }
  };

  // ---------- Settings: Cloud, Ollama, Projects ----------
  const handleSaveLocalSettings = () => {
    if (!ollamaUrl.trim() || !ollamaModel.trim()) {
      setAlert({
        title: "Settings required",
        message: "Enter both the Ollama address and model name.",
        variant: "info",
      });
      return;
    }
    saveLocalAiSettings(ollamaUrl, ollamaModel);
    setAlert({
      title: "Saved",
      message: "Local AI settings saved.",
      variant: "info",
    });
  };

  const handleTestLocalAi = async () => {
    setIsBusy(true);
    try {
      const data = await postJson<{ message: string }>("/api/ollama/test", {
        ollamaUrl: ollamaUrl.trim(),
        ollamaModel: ollamaModel.trim(),
      });
      setAlert({ title: "Local AI ready", message: data.message, variant: "info" });
    } catch (err) {
      setAlert({
        title: "Local AI unavailable",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleFillGeminiPreset = () => {
    setCloudEndpoint("https://generativelanguage.googleapis.com/v1beta/openai");
    setCloudModel("gemini-3.1-flash-lite");
    setAlert({
      title: "Gemini settings filled",
      message:
        "Gemini's OpenAI-compatible endpoint has been entered. Confirm the model is available to your project before saving.",
      variant: "info",
    });
  };

  const handleSaveCloudConfig = async () => {
    const endpoint = cloudEndpoint.trim();
    const model = cloudModel.trim();
    if (!endpoint.startsWith("https://") || !model) {
      setAlert({
        title: "Cloud settings incomplete",
        message: "Enter an HTTPS API base URL and model name.",
        variant: "warning",
      });
      return;
    }
    try {
      saveCloudSettings(endpoint, model);
      const key = cloudApiKey.trim();
      if (key) {
        const res = await postJson<{ hasKey: boolean }>("/api/cloud/key", {
          apiKey: key,
        });
        setHasCloudKey(res.hasKey);
        setStatusBadge(res.hasKey ? "● CLOUD AI READY" : "● SQLITE READY");
        setCloudApiKey("");
      }
      setAlert({
        title: "Saved",
        message: "Cloud settings saved. Any supplied API key is stored in server session memory.",
        variant: "info",
      });
    } catch (err) {
      setAlert({
        title: "Save failed",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    }
  };

  const handleTestCloudConfig = async () => {
    const endpoint = cloudEndpoint.trim();
    const model = cloudModel.trim();
    if (!endpoint.startsWith("https://") || !model) {
      setAlert({
        title: "Settings incomplete",
        message: "Enter an HTTPS API base URL and model name.",
        variant: "warning",
      });
      return;
    }
    setIsBusy(true);
    try {
      const data = await postJson<{ message: string }>("/api/cloud/test", {
        endpoint,
        model,
        apiKey: cloudApiKey.trim(),
      });
      setStatusBadge("● CLOUD AI CONNECTED");
      setAlert({ title: "Cloud AI connected", message: data.message, variant: "info" });
    } catch (err) {
      setAlert({
        title: "Cloud connection failed",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    } finally {
      setIsBusy(false);
    }
  };

  const handleRemoveCloudKey = async () => {
    try {
      const res = await fetch("/api/cloud/key", { method: "DELETE" });
      const data = (await res.json()) as { hasKey?: boolean };
      const has = Boolean(data.hasKey);
      setHasCloudKey(has);
      setStatusBadge(has ? "● CLOUD AI READY" : "● SQLITE READY");
      setCloudApiKey("");
      setAlert({
        title: "Removed",
        message: "Session cloud API key cleared.",
        variant: "info",
      });
    } catch (err) {
      setAlert({
        title: "Could not remove key",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    }
  };

  const handleCreateProject = async () => {
    if (!newProjectName.trim()) {
      setAlert({
        title: "Project name required",
        message: "Enter a project name.",
        variant: "warning",
      });
      return;
    }
    try {
      await api.createProject(newProjectName.trim(), newProjectDesc.trim());
      setNewProjectName("");
      setNewProjectDesc("");
      await refreshAll();
    } catch (err) {
      setAlert({
        title: "Project creation failed",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    }
  };

  const handleUpdateProject = async (proj: ProjectRecord) => {
    try {
      await api.updateProject(proj.id, {
        name: proj.name,
        description: proj.description,
        status: proj.status,
      });
      setEditingProject(null);
      await refreshAll();
    } catch (err) {
      setAlert({
        title: "Project update failed",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    }
  };

  const handleDeleteProject = (proj: ProjectRecord) => {
    setAlert({
      title: "Delete project",
      message: `Delete project "${proj.name}"? Linked memories will be preserved with no project assigned.`,
      variant: "confirm",
      onConfirm: async () => {
        try {
          await api.deleteProject(proj.id);
          await refreshAll();
        } catch (err) {
          setAlert({
            title: "Project delete failed",
            message: err instanceof Error ? err.message : String(err),
            variant: "error",
          });
        }
      },
    });
  };

  // Selected Graph Node Inspector
  const selectedGraphNode = useMemo(
    () => graphData.nodes.find((n) => n.id === selectedGraphNodeId) ?? null,
    [graphData.nodes, selectedGraphNodeId]
  );

  const selectedGraphEdges = useMemo(() => {
    if (!selectedGraphNode) return [];
    return graphData.edges.filter(
      (e) => e.source === selectedGraphNode.id || e.target === selectedGraphNode.id
    );
  }, [graphData.edges, selectedGraphNode]);

  return (
    <div className="app-shell">
      <header className="top-bar">
        <div>
          <h1 className="brand-title">ZIKRA</h1>
          <p className="brand-subtitle">ORGANIZED & RELATIONAL MEMORY MANAGEMENT</p>
        </div>
        <div className="status-badge">{statusBadge}</div>
      </header>

      <main className="tabs-container">
        <nav className="tab-bar" role="tablist">
          {TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={activeTab === tab}
              className={`tab-button ${activeTab === tab ? "active" : ""}`}
              onClick={() => setActiveTab(tab)}
            >
              {tab}
            </button>
          ))}
        </nav>

        <section className="tab-pane">
          {/* 1. OVERVIEW */}
          {activeTab === "Overview" && (
            <div className="page-section">
              <div className="row-between">
                <div>
                  <h2 className="section-heading">Memory overview</h2>
                  <p className="muted">
                    Cloud-AI-first organized, relational, and preference-aware personal
                    memory system backed by persistent SQLite storage.
                  </p>
                </div>
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => setActiveTab("Import")}
                  >
                    Import Conversation
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setLibStatus("Pending");
                      setLibOffset(0);
                      setActiveTab("Memory Library");
                    }}
                  >
                    Review Pending ({overview.pending})
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => setActiveTab("Memory Connections")}
                  >
                    View Connections
                  </button>
                </div>
              </div>

              <div className="stats-grid">
                <div className="stat-card">
                  <span className="stat-value">{overview.total}</span>
                  <span className="muted">Total memories</span>
                </div>
                <div className="stat-card">
                  <span className="stat-value">{overview.approved}</span>
                  <span className="muted">Approved memories</span>
                </div>
                <div className="stat-card">
                  <span className="stat-value">{overview.pending}</span>
                  <span className="muted">Awaiting review</span>
                </div>
                <div className="stat-card">
                  <span className="stat-value">{overview.projects}</span>
                  <span className="muted">Projects tracked</span>
                </div>
                <div className="stat-card">
                  <span className="stat-value">{overview.folders}</span>
                  <span className="muted">Folders & subfolders</span>
                </div>
                <div className="stat-card">
                  <span className="stat-value">{overview.relationships}</span>
                  <span className="muted">Memory relationships</span>
                </div>
                <div className="stat-card">
                  <span className="stat-value">{overview.preferences}</span>
                  <span className="muted">Discovered preferences</span>
                </div>
                <div className="stat-card">
                  <span className="stat-value">{overview.confirmed_preferences}</span>
                  <span className="muted">Confirmed preferences</span>
                </div>
              </div>

              <div className="divider-space" />
              <p style={{ margin: 0, fontWeight: 600 }}>Intelligent Extraction & Organization Pipeline</p>
              <p className="step-card">
                01  Import a conversation via TXT/JSON export or supported public share URL.
              </p>
              <p className="step-card">
                02  Cloud AI (Gemini) classifies subjects, assigns or suggests folders, detects duplicates & conflicts, links related memories, and surfaces recurring user preferences.
              </p>
              <p className="step-card">
                03  Review candidates, confirm preferences, and store permanently in SQLite with full version history.
              </p>
              <p className="step-card">
                04  Explore connected knowledge in Memory Connections and query naturally via Smart Memory Search.
              </p>

              <div className="spacer-top">
                <p className="muted">
                  Privacy & Storage: All memories, folders, relationships, preferences, and
                  versions are persisted in your local SQLite database (data/zikra.db). API
                  keys stay strictly in server session memory.
                </p>
              </div>
            </div>
          )}

          {/* 2. IMPORT */}
          {activeTab === "Import" && (
            <div className="page-section">
              <h2 className="heading">Import a conversation</h2>
              <p style={{ margin: 0 }}>
                Import a TXT/JSON export or extract from a public shared conversation URL
                through the intelligent classification, folder, relationship, and preference pipeline.
              </p>

              <div className="field-group">
                <label className="field-label" htmlFor="shared-link-input">
                  Shared conversation link
                </label>
                <input
                  id="shared-link-input"
                  className="input"
                  type="url"
                  placeholder="Paste a public ChatGPT / Claude / Gemini share URL"
                  value={sharedUrl}
                  onChange={(e) => setSharedUrl(e.target.value)}
                />
              </div>

              <div className="row">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={isBusy}
                  onClick={handleImportSharedLink}
                >
                  {isBusy ? "Analyzing..." : "Import shared link using selected AI"}
                </button>
              </div>

              <p style={{ margin: "6px 0 0" }}>OR IMPORT A CONVERSATION FILE</p>
              <p className="muted">{filePathLabel}</p>

              <div className="row">
                <label className="field-label" htmlFor="extraction-mode-select">
                  Extraction method
                </label>
                <select
                  id="extraction-mode-select"
                  className="select flex-1"
                  value={extractionMode}
                  onChange={(e) => setExtractionMode(e.target.value as ExtractionMode)}
                >
                  <option value="Cloud AI (custom endpoint)">
                    Cloud AI (custom endpoint — Recommended)
                  </option>
                  <option value="Local AI with Ollama">Local AI with Ollama</option>
                  <option value="Local rule-based fallback">Local rule-based fallback</option>
                </select>
              </div>

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={consentChecked}
                  onChange={(e) => setConsentChecked(e.target.checked)}
                />
                <span>
                  I understand the selected AI service will process this conversation. Cloud
                  mode transmits text to the configured provider after confirmation.
                </span>
              </label>

              <div className="row">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".txt,.json"
                  style={{ display: "none" }}
                  onChange={(e) => {
                    const file = e.target.files?.[0] ?? null;
                    void handleFileChosen(file);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={isBusy}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {isBusy ? "Analyzing..." : "Choose TXT / JSON file"}
                </button>
              </div>

              <p className="note-box muted">
                Pipeline stages: Conversation Import → AI Extraction & Classification → Folder
                Assignment → Duplicate & Conflict Detection → Relationship & Preference
                Discovery → Review → SQLite Storage.
              </p>
            </div>
          )}

          {/* 3. MEMORY LIBRARY */}
          {activeTab === "Memory Library" && (
            <div className="page-section">
              <div className="row-between">
                <h2 className="heading">Memory library</h2>
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => setShowAddMemory((v) => !v)}
                  >
                    {showAddMemory ? "Close Add Form" : "+ Add Memory"}
                  </button>
                </div>
              </div>

              {showAddMemory && (
                <div className="note-box page-section" style={{ gap: 8 }}>
                  <strong>Add memory directly</strong>
                  <textarea
                    className="textarea"
                    style={{ minHeight: 68 }}
                    placeholder="Enter memory statement..."
                    value={newMemContent}
                    onChange={(e) => setNewMemContent(e.target.value)}
                  />
                  <div className="grid-2">
                    <select
                      className="select"
                      value={newMemCategory}
                      onChange={(e) => setNewMemCategory(e.target.value)}
                    >
                      {MEMORY_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <select
                      className="select"
                      value={newMemType}
                      onChange={(e) => setNewMemType(e.target.value)}
                    >
                      {["fact", "decision", "architecture", "project", "preference", "context", "knowledge"].map(
                        (t) => (
                          <option key={t} value={t}>
                            Type: {t}
                          </option>
                        )
                      )}
                    </select>
                    <select
                      className="select"
                      value={newMemProjectId}
                      onChange={(e) => setNewMemProjectId(e.target.value)}
                    >
                      <option value="">Project: None</option>
                      {projects.map((p) => (
                        <option key={p.id} value={String(p.id)}>
                          Project: {p.name}
                        </option>
                      ))}
                    </select>
                    <select
                      className="select"
                      value={newMemFolderId}
                      onChange={(e) => setNewMemFolderId(e.target.value)}
                    >
                      <option value="">Folder: Auto / Unfiled</option>
                      {folders.map((f) => (
                        <option key={f.id} value={String(f.id)}>
                          {f.path || f.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="row-between">
                    <input
                      className="input flex-1"
                      placeholder="Tags (comma-separated, e.g. sqlite, api)"
                      value={newMemTags}
                      onChange={(e) => setNewMemTags(e.target.value)}
                    />
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={newMemApprove}
                        onChange={(e) => setNewMemApprove(e.target.checked)}
                      />
                      <span>Approved</span>
                    </label>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={handleCreateManualMemory}
                    >
                      Save Memory
                    </button>
                  </div>
                </div>
              )}

              <div className="library-split">
                <FolderTree
                  folders={folders}
                  selectedFolderId={libFolderId}
                  onSelectFolder={(fid) => {
                    setLibFolderId(fid);
                    setLibOffset(0);
                  }}
                  onCreateFolder={(parentId) =>
                    setFolderEditorState({ mode: "create", parentId })
                  }
                  onRenameFolder={(folder) =>
                    setFolderEditorState({ mode: "edit", folder })
                  }
                  onDeleteFolder={handleDeleteFolder}
                />

                <div className="library-main">
                  <div className="row">
                    <input
                      className="input flex-1"
                      placeholder="Filter memories by keyword, tag, or phrase..."
                      value={libQuery}
                      onChange={(e) => {
                        setLibQuery(e.target.value);
                        setLibOffset(0);
                      }}
                    />
                    <select
                      aria-label="Filter by status"
                      className="select"
                      style={{ width: 120 }}
                      value={libStatus}
                      onChange={(e) => {
                        setLibStatus(e.target.value as "All" | MemoryStatus);
                        setLibOffset(0);
                      }}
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
                      onChange={(e) => {
                        setLibProjectId(e.target.value ? Number(e.target.value) : null);
                        setLibOffset(0);
                      }}
                    >
                      <option value="">All Projects</option>
                      {projects.map((p) => (
                        <option key={p.id} value={String(p.id)}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Filter by category"
                      className="select"
                      style={{ width: 155 }}
                      value={libCategory}
                      onChange={(e) => {
                        setLibCategory(e.target.value);
                        setLibOffset(0);
                      }}
                    >
                      <option value="All">All Categories</option>
                      {MEMORY_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={libIncludeOutdated}
                        onChange={(e) => {
                          setLibIncludeOutdated(e.target.checked);
                          setLibOffset(0);
                        }}
                      />
                      <span>Outdated</span>
                    </label>
                  </div>

                  <div className="table-wrap">
                    <table className="memory-table">
                      <thead>
                        <tr>
                          <th style={{ width: 52 }}>ID</th>
                          <th>Memory & Organization</th>
                          <th style={{ width: 145 }}>Category / Type</th>
                          <th style={{ width: 92 }}>Status</th>
                          <th style={{ width: 225 }}>Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {memories.length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              className="muted"
                              style={{ textAlign: "center", padding: 28 }}
                            >
                              No memories match this folder or filter.
                            </td>
                          </tr>
                        ) : (
                          memories.map((item) => (
                            <tr
                              key={item.id}
                              onClick={() => void openMemoryDetail(item.id)}
                            >
                              <td>#{item.id}</td>
                              <td>
                                <div style={{ marginBottom: 4 }}>{item.content}</div>
                                <div className="row" style={{ gap: 5 }}>
                                  {item.project_name && (
                                    <span className="pill accent-pill">{item.project_name}</span>
                                  )}
                                  {(item.folders || []).map((f) => (
                                    <span key={f.id} className="pill folder-pill">
                                      📁 {f.path}
                                    </span>
                                  ))}
                                  {Boolean(item.is_outdated) && (
                                    <span className="pill danger-pill">Outdated</span>
                                  )}
                                </div>
                              </td>
                              <td>
                                <div>{item.category}</div>
                                <div className="muted" style={{ fontSize: 11.5 }}>
                                  {item.memory_type}
                                </div>
                              </td>
                              <td>
                                <span
                                  className={`pill ${
                                    item.status === "Approved" ? "green-pill" : "warn-pill"
                                  }`}
                                >
                                  {item.status}
                                </span>
                              </td>
                              <td onClick={(e) => e.stopPropagation()}>
                                <div className="row" style={{ gap: 5 }}>
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() => void openMemoryDetail(item.id)}
                                  >
                                    Details
                                  </button>
                                  {item.status === "Pending" && (
                                    <button
                                      type="button"
                                      className="btn btn-primary btn-sm"
                                      onClick={() => void handleApproveMemory(item.id)}
                                    >
                                      Approve
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() => setEditingMemory(item)}
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() => setFolderPickerMemory(item)}
                                  >
                                    Folders
                                  </button>
                                  <button
                                    type="button"
                                    className="btn btn-sm danger-btn"
                                    onClick={() => handleDeleteMemory(item.id)}
                                  >
                                    Del
                                  </button>
                                </div>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="row-between">
                    <span className="muted" style={{ fontSize: 12.5 }}>
                      {memoriesTotal === 0
                        ? "0 memories"
                        : `Showing ${libOffset + 1}–${Math.min(
                            libOffset + PAGE_LIMIT,
                            memoriesTotal
                          )} of ${memoriesTotal}`}
                    </span>
                    <div className="row">
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={libOffset === 0}
                        onClick={() => setLibOffset((o) => Math.max(0, o - PAGE_LIMIT))}
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={libOffset + PAGE_LIMIT >= memoriesTotal}
                        onClick={() => setLibOffset((o) => o + PAGE_LIMIT)}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 4. MEMORY CONNECTIONS */}
          {activeTab === "Memory Connections" && (
            <div className="page-section">
              <div className="row-between">
                <div>
                  <h2 className="heading">Memory connections</h2>
                  <p className="muted">
                    Interactive relationship graph showing {graphData.nodes.length} node(s) and{" "}
                    {graphData.edges.length} edge(s) (out of {graphData.total_memories_in_db} total
                    memories). Drag nodes, scroll to zoom, drag background to pan, or click a node.
                  </p>
                </div>
              </div>

              <div className="row">
                <input
                  className="input flex-1"
                  placeholder="Filter graph nodes by keyword or topic..."
                  value={graphQuery}
                  onChange={(e) => setGraphQuery(e.target.value)}
                />
                <select
                  aria-label="Graph project filter"
                  className="select"
                  style={{ width: 165 }}
                  value={graphProjectId ? String(graphProjectId) : ""}
                  onChange={(e) =>
                    setGraphProjectId(e.target.value ? Number(e.target.value) : null)
                  }
                >
                  <option value="">All Projects</option>
                  {projects.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Graph relationship filter"
                  className="select"
                  style={{ width: 165 }}
                  value={graphRelType}
                  onChange={(e) =>
                    setGraphRelType(e.target.value as RelationshipType | "All")
                  }
                >
                  <option value="All">All Relationships</option>
                  {RELATIONSHIP_TYPES.map((rt) => (
                    <option key={rt} value={rt}>
                      {rt}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Max nodes"
                  className="select"
                  style={{ width: 120 }}
                  value={String(graphLimit)}
                  onChange={(e) => setGraphLimit(Number(e.target.value))}
                >
                  <option value="25">25 nodes</option>
                  <option value="50">50 nodes</option>
                  <option value="80">80 nodes</option>
                  <option value="120">120 nodes</option>
                </select>
                <button type="button" className="btn btn-sm" onClick={() => void loadGraph()}>
                  Refresh
                </button>
              </div>

              <MemoryGraph
                nodes={graphData.nodes}
                edges={graphData.edges}
                selectedNodeId={selectedGraphNodeId}
                onSelectNode={(id) => setSelectedGraphNodeId(id)}
              />

              {selectedGraphNode && (
                <div className="note-box page-section" style={{ gap: 8 }}>
                  <div className="row-between">
                    <div className="row" style={{ gap: 6 }}>
                      <strong>Memory #{selectedGraphNode.id}</strong>
                      <span className="pill">{selectedGraphNode.category}</span>
                      <span className="pill muted-pill">{selectedGraphNode.memory_type}</span>
                      {selectedGraphNode.project_name && (
                        <span className="pill accent-pill">
                          {selectedGraphNode.project_name}
                        </span>
                      )}
                      {selectedGraphNode.folder_path && (
                        <span className="pill folder-pill">
                          📁 {selectedGraphNode.folder_path}
                        </span>
                      )}
                      {Boolean(selectedGraphNode.is_outdated) && (
                        <span className="pill danger-pill">Outdated</span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => void openMemoryDetail(selectedGraphNode.id)}
                    >
                      Open Full Details
                    </button>
                  </div>
                  <div>{selectedGraphNode.content}</div>
                  {selectedGraphEdges.length > 0 && (
                    <div className="row" style={{ gap: 6 }}>
                      <span className="muted" style={{ fontSize: 12 }}>
                        Navigate connected:
                      </span>
                      {selectedGraphEdges.map((e) => {
                        const isOut = e.source === selectedGraphNode.id;
                        const otherId = isOut ? e.target : e.source;
                        const otherNode = graphData.nodes.find((n) => n.id === otherId);
                        return (
                          <button
                            key={e.id}
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setSelectedGraphNodeId(otherId)}
                          >
                            {isOut ? `${e.relationship_type} →` : `← ${e.relationship_type}`} #
                            {otherId}
                            {otherNode ? ` (${otherNode.label.slice(0, 22)})` : ""}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 5. MY PREFERENCES */}
          {activeTab === "My Preferences" && (
            <div className="page-section">
              <div className="row-between">
                <div>
                  <h2 className="heading">My preferences</h2>
                  <p className="muted">
                    User preferences discovered across imported conversations. Single
                    mentions start as Suggested; repeated evidence increases confidence.
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => setPrefDialogState({ preference: null, isNew: true })}
                >
                  + Add Preference
                </button>
              </div>

              <div className="row">
                <select
                  aria-label="Filter preferences by category"
                  className="select"
                  style={{ width: 240 }}
                  value={prefCategoryFilter}
                  onChange={(e) => setPrefCategoryFilter(e.target.value)}
                >
                  <option value="All">All Preference Categories</option>
                  {PREFERENCE_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Filter preferences by confirmation status"
                  className="select"
                  style={{ width: 190 }}
                  value={prefStatusFilter}
                  onChange={(e) => setPrefStatusFilter(e.target.value)}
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
                  No user preferences stored for this filter yet. Import a conversation or add a
                  preference manually.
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
                        Confidence: {Math.round(pref.confidence * 100)}% · Evidence:{" "}
                        {pref.evidence_count}x · Source: {pref.source_label || "Imported"}
                      </div>
                      <div className="muted" style={{ fontSize: 11.5 }}>
                        First seen: {pref.first_identified_at} · Last observed:{" "}
                        {pref.last_observed_at}
                      </div>

                      {pref.contradiction_note && (
                        <div
                          className="pill danger-pill"
                          style={{ whiteSpace: "normal", lineHeight: 1.35 }}
                        >
                          Conflict note: {pref.contradiction_note}
                        </div>
                      )}

                      <div className="row" style={{ marginTop: "auto", paddingTop: 4 }}>
                        {pref.confirmation_status !== "Confirmed" && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => void handleSetPreferenceStatus(pref.id, "Confirmed")}
                          >
                            Confirm
                          </button>
                        )}
                        {pref.confirmation_status !== "Rejected" && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => void handleSetPreferenceStatus(pref.id, "Rejected")}
                          >
                            Reject
                          </button>
                        )}
                        {pref.confirmation_status !== "Outdated" && (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => void handleSetPreferenceStatus(pref.id, "Outdated")}
                          >
                            Outdated
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() =>
                            setPrefDialogState({ preference: pref, isNew: false })
                          }
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm danger-btn"
                          onClick={() => handleDeletePreference(pref.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 6. SMART MEMORY SEARCH */}
          {activeTab === "Smart Memory Search" && (
            <div className="page-section">
              <h2 className="heading">Smart memory search</h2>
              <p className="muted">
                Search across keywords, topics, projects, categories, connected memories,
                decisions, outdated entries, and user preferences.
              </p>

              <div className="row">
                <input
                  className="input flex-1"
                  type="text"
                  placeholder="e.g. What decisions did I make about ZIKRA? or What are my programming preferences?"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") void handleRunSmartSearch();
                  }}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={isBusy}
                  onClick={() => void handleRunSmartSearch()}
                >
                  {isBusy ? "Searching..." : "Search"}
                </button>
              </div>

              <div className="row">
                <select
                  aria-label="Search project filter"
                  className="select"
                  style={{ width: 170 }}
                  value={searchProjectId ? String(searchProjectId) : ""}
                  onChange={(e) =>
                    setSearchProjectId(e.target.value ? Number(e.target.value) : null)
                  }
                >
                  <option value="">All Projects</option>
                  {projects.map((p) => (
                    <option key={p.id} value={String(p.id)}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label="Search category filter"
                  className="select"
                  style={{ width: 185 }}
                  value={searchCategory}
                  onChange={(e) => setSearchCategory(e.target.value)}
                >
                  <option value="All">All Categories</option>
                  {MEMORY_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={searchIncludePending}
                    onChange={(e) => setSearchIncludePending(e.target.checked)}
                  />
                  <span>Include pending</span>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={searchIncludeOutdated}
                    onChange={(e) => setSearchIncludeOutdated(e.target.checked)}
                  />
                  <span>Include outdated</span>
                </label>
              </div>

              {searchResponse && (
                <>
                  <div className="note-box row-between">
                    <span>{searchResponse.query_summary}</span>
                    {searchResponse.matched_projects.length > 0 && (
                      <div className="row" style={{ gap: 6 }}>
                        <span className="muted" style={{ fontSize: 12 }}>
                          Matched projects:
                        </span>
                        {searchResponse.matched_projects.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              setLibProjectId(p.id);
                              setActiveTab("Memory Library");
                            }}
                          >
                            {p.name}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <strong>Matching Memories ({searchResponse.memories.length})</strong>
                  <div className="list-widget" style={{ maxHeight: 340 }}>
                    {searchResponse.memories.length === 0 ? (
                      <div className="list-item muted">No matching memories found.</div>
                    ) : (
                      searchResponse.memories.map((res) => (
                        <div
                          key={res.id}
                          className="list-item"
                          onClick={() => void openMemoryDetail(res.id)}
                        >
                          <div className="row-between" style={{ marginBottom: 4 }}>
                            <div className="row" style={{ gap: 6 }}>
                              <span className="pill">{res.category}</span>
                              <span className="pill muted-pill">{res.memory_type}</span>
                              {res.project_name && (
                                <span className="pill accent-pill">{res.project_name}</span>
                              )}
                              {res.folder_path && (
                                <span className="pill folder-pill">📁 {res.folder_path}</span>
                              )}
                              {Boolean(res.is_outdated) && (
                                <span className="pill danger-pill">Outdated</span>
                              )}
                            </div>
                            <span className="muted" style={{ fontSize: 12 }}>
                              Match score: {Math.round(res.score * 100)}%
                            </span>
                          </div>
                          <div>{res.content}</div>
                          {res.connected_memories && res.connected_memories.length > 0 && (
                            <div
                              className="row"
                              style={{ gap: 5, marginTop: 6 }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <span className="muted" style={{ fontSize: 11.5 }}>
                                Connected:
                              </span>
                              {res.connected_memories.slice(0, 4).map((rel) => {
                                const isOut = rel.source_memory_id === res.id;
                                const otherId = isOut
                                  ? rel.target_memory_id
                                  : rel.source_memory_id;
                                return (
                                  <button
                                    key={rel.id}
                                    type="button"
                                    className="btn btn-sm"
                                    onClick={() => void openMemoryDetail(otherId)}
                                  >
                                    {rel.relationship_type} #{otherId}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  {searchResponse.preferences.length > 0 && (
                    <>
                      <strong>
                        Matching User Preferences ({searchResponse.preferences.length})
                      </strong>
                      <div className="pref-grid">
                        {searchResponse.preferences.map((pref) => (
                          <div key={pref.id} className="pref-card">
                            <div className="row-between">
                              <span className="pill">{pref.category}</span>
                              <span className="pill green-pill">
                                {pref.confirmation_status}
                              </span>
                            </div>
                            <div>{pref.statement}</div>
                            <div className="muted" style={{ fontSize: 12 }}>
                              Confidence: {Math.round(pref.confidence * 100)}%
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          )}

          {/* 7. MEMORY HISTORY */}
          {activeTab === "Memory History" && (
            <div className="page-section">
              <div className="row-between">
                <div>
                  <h2 className="heading">Memory history & sources</h2>
                  <p className="muted">
                    Audit trail of memory edits, approvals, superseded versions, and imported
                    conversation sources.
                  </p>
                </div>
                <button type="button" className="btn btn-sm" onClick={() => void loadHistory()}>
                  Refresh
                </button>
              </div>

              <strong>Recent Memory Versions ({versions.length})</strong>
              <div className="list-widget" style={{ maxHeight: 260 }}>
                {versions.length === 0 ? (
                  <div className="list-item muted">No version history recorded yet.</div>
                ) : (
                  versions.map((v) => (
                    <div
                      key={v.id}
                      className="list-item"
                      onClick={() => void openMemoryDetail(v.memory_id)}
                    >
                      <div className="row-between">
                        <div className="row" style={{ gap: 6 }}>
                          <span className="pill accent-pill">
                            Memory #{v.memory_id} · v{v.version_number}
                          </span>
                          <span className="pill">{v.category}</span>
                          <span className="pill muted-pill">{v.status}</span>
                        </div>
                        <span className="muted" style={{ fontSize: 12 }}>
                          {v.changed_at}
                        </span>
                      </div>
                      <div style={{ marginTop: 4 }}>{v.content}</div>
                      <div className="review-meta">{v.change_summary}</div>
                    </div>
                  ))
                )}
              </div>

              <strong>Imported Sources ({sources.length})</strong>
              <div className="table-wrap" style={{ minHeight: 160 }}>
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
                        <tr key={s.id} style={{ cursor: "default" }}>
                          <td>#{s.id}</td>
                          <td>
                            <div>{s.name}</div>
                            {s.url && s.url !== s.name && (
                              <div className="muted" style={{ fontSize: 11.5 }}>
                                {s.url}
                              </div>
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
          )}

          {/* 8. SETTINGS */}
          {activeTab === "Settings" && (
            <div className="page-section">
              <h2 className="heading">Cloud AI — custom OpenAI-compatible endpoint</h2>
              <p style={{ margin: 0 }}>
                Cloud-first extraction using Google Gemini or any OpenAI-compatible HTTPS
                endpoint supporting POST /chat/completions and Bearer-token authentication.
              </p>

              <div className="field-group">
                <label className="field-label" htmlFor="cloud-endpoint-input">
                  API base URL (HTTPS)
                </label>
                <input
                  id="cloud-endpoint-input"
                  className="input"
                  type="url"
                  placeholder="https://generativelanguage.googleapis.com/v1beta/openai"
                  value={cloudEndpoint}
                  onChange={(e) => setCloudEndpoint(e.target.value)}
                />
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="cloud-model-input">
                  Model name
                </label>
                <input
                  id="cloud-model-input"
                  className="input"
                  type="text"
                  placeholder="gemini-3.1-flash-lite"
                  value={cloudModel}
                  onChange={(e) => setCloudModel(e.target.value)}
                />
              </div>

              <div>
                <button
                  type="button"
                  className="btn"
                  style={{ width: "100%" }}
                  onClick={handleFillGeminiPreset}
                >
                  Fill Gemini API settings
                </button>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="cloud-key-input">
                  API key (stored in server session memory)
                </label>
                <input
                  id="cloud-key-input"
                  className="input"
                  type="password"
                  placeholder={
                    hasCloudKey
                      ? "API key ready on server (enter new key to override)"
                      : "Enter API key"
                  }
                  value={cloudApiKey}
                  onChange={(e) => setCloudApiKey(e.target.value)}
                />
              </div>

              <div className="row">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSaveCloudConfig}
                >
                  Save cloud settings
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={isBusy}
                  onClick={handleTestCloudConfig}
                >
                  Test cloud connection
                </button>
                <button type="button" className="btn" onClick={handleRemoveCloudKey}>
                  Remove cloud key
                </button>
              </div>

              <p className="cloud-note-box">
                Cloud privacy: selecting Cloud AI transmits the imported conversation to the
                configured provider after explicit confirmation. No local GPU or heavy hardware
                is required.
              </p>

              <div className="divider-space" />
              <h2 className="heading">Local AI settings (Ollama — Optional)</h2>
              <p style={{ margin: 0 }}>
                Optional local model execution via Ollama. No cloud API key is required when
                using local mode.
              </p>

              <div className="grid-2">
                <div className="field-group">
                  <label className="field-label" htmlFor="ollama-url-input">
                    Ollama service address
                  </label>
                  <input
                    id="ollama-url-input"
                    className="input"
                    type="text"
                    value={ollamaUrl}
                    onChange={(e) => setOllamaUrl(e.target.value)}
                  />
                </div>
                <div className="field-group">
                  <label className="field-label" htmlFor="ollama-model-input">
                    Model name
                  </label>
                  <input
                    id="ollama-model-input"
                    className="input"
                    type="text"
                    value={ollamaModel}
                    onChange={(e) => setOllamaModel(e.target.value)}
                  />
                </div>
              </div>

              <div className="row">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleSaveLocalSettings}
                >
                  Save local settings
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={isBusy}
                  onClick={handleTestLocalAi}
                >
                  Test local AI
                </button>
              </div>

              <div className="divider-space" />
              <h2 className="heading">Projects Management</h2>
              <p className="muted">
                Create or manage projects used for automatic folder grouping, relationship
                linking, and graph filtering.
              </p>

              <div className="row">
                <input
                  className="input"
                  style={{ width: 200 }}
                  placeholder="Project name (e.g. ZIKRA)"
                  value={newProjectName}
                  onChange={(e) => setNewProjectName(e.target.value)}
                />
                <input
                  className="input flex-1"
                  placeholder="Optional description"
                  value={newProjectDesc}
                  onChange={(e) => setNewProjectDesc(e.target.value)}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleCreateProject()}
                >
                  Create Project
                </button>
              </div>

              <div className="list-widget" style={{ minHeight: 80, maxHeight: 240 }}>
                {projects.length === 0 ? (
                  <div className="list-item muted">
                    No projects yet. Projects are also auto-created when extracted from
                    conversations.
                  </div>
                ) : (
                  projects.map((p) => (
                    <div
                      key={p.id}
                      className="list-item row-between"
                      style={{ cursor: "default" }}
                    >
                      {editingProject?.id === p.id ? (
                        <div className="row flex-1" style={{ gap: 8 }}>
                          <input
                            className="input"
                            style={{ width: 170 }}
                            value={editingProject.name}
                            onChange={(e) =>
                              setEditingProject({ ...editingProject, name: e.target.value })
                            }
                          />
                          <input
                            className="input flex-1"
                            value={editingProject.description}
                            onChange={(e) =>
                              setEditingProject({
                                ...editingProject,
                                description: e.target.value,
                              })
                            }
                          />
                          <select
                            className="select"
                            style={{ width: 110 }}
                            value={editingProject.status}
                            onChange={(e) =>
                              setEditingProject({ ...editingProject, status: e.target.value })
                            }
                          >
                            <option value="Active">Active</option>
                            <option value="Archived">Archived</option>
                          </select>
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => void handleUpdateProject(editingProject)}
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setEditingProject(null)}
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
                              <div className="muted" style={{ fontSize: 12 }}>
                                {p.description}
                              </div>
                            )}
                          </div>
                          <div className="row" style={{ gap: 6 }}>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setEditingProject(p)}
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm danger-btn"
                              onClick={() => handleDeleteProject(p)}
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

          {/* 9. ABOUT */}
          {activeTab === "About" && (
            <div className="page-section">
              <h2 className="heading">About ZIKRA</h2>
              <p style={{ margin: 0 }}>
                ZIKRA is an organized, relational, cloud-AI-first memory management application.
                It imports conversations from files or supported public shared links, extracts
                structured knowledge and recurring user preferences, organizes entries into
                dynamic folders, connects related ideas, tracks version history, and stores
                everything persistently in a local SQLite database.
              </p>
              <p style={{ margin: 0, fontWeight: 600 }}>Core Capabilities</p>
              <p className="step-card">
                Dynamic folder & subfolder organization with many-to-many folder assignments without duplicating records.
              </p>
              <p className="step-card">
                Typed memory relationships (BELONGS_TO, RELATED_TO, DEPENDS_ON, SUPPORTS, REPLACES, CONTRADICTS, DERIVED_FROM) with conflict and outdated detection.
              </p>
              <p className="step-card">
                Interactive Memory Connections graph, Preference Profile with evidence tracking, Smart Memory Search, and Version History.
              </p>
              <p style={{ margin: 0 }}>
                Technology: React · TypeScript · Express · SQLite (data/zikra.db) · Gemini Cloud AI · Ollama (optional)
              </p>
            </div>
          )}
        </section>
      </main>

      <ReviewDialog
        analysis={reviewState?.analysis ?? null}
        onSave={(selectedMem, selectedPrefs) =>
          void handleCommitReview(selectedMem, selectedPrefs)
        }
        onCancel={() => setReviewState(null)}
      />

      <MemoryDetailDialog
        detail={detailPayload}
        allMemories={allMemoriesRef}
        onClose={() => setDetailPayload(null)}
        onNavigateMemory={(id) => void openMemoryDetail(id)}
        onEditMemory={(mem) => setEditingMemory(mem)}
        onAssignFolders={(mem) => setFolderPickerMemory(mem)}
        onApproveMemory={(id) => void handleApproveMemory(id)}
        onDeleteMemory={(id) => handleDeleteMemory(id)}
        onCreateRelationship={(src, tgt, type, reason) =>
          void handleCreateRelationship(src, tgt, type, reason)
        }
        onDeleteRelationship={(relId, memId) =>
          void handleDeleteRelationship(relId, memId)
        }
        onAutoRelate={(memId) => void handleAutoRelate(memId)}
        isBusy={isBusy}
      />

      <EditMemoryDialog
        memory={editingMemory}
        projects={projects}
        folders={folders}
        onSave={(id, patch) => void handleSaveMemoryEdit(id, patch)}
        onCancel={() => setEditingMemory(null)}
      />

      <FolderPickerDialog
        memory={folderPickerMemory}
        folders={folders}
        onSave={(memId, folderIds, primaryId) =>
          void handleSaveFolderAssignment(memId, folderIds, primaryId)
        }
        onCancel={() => setFolderPickerMemory(null)}
      />

      <FolderEditorDialog
        state={folderEditorState}
        folders={folders}
        projects={projects}
        onSave={(payload) => void handleSaveFolder(payload)}
        onCancel={() => setFolderEditorState(null)}
      />

      <EditPreferenceDialog
        preference={prefDialogState.preference}
        isNew={prefDialogState.isNew}
        onSave={(payload) => void handleSavePreference(payload)}
        onCancel={() => setPrefDialogState({ preference: null, isNew: false })}
      />

      <MessageDialog alert={alert} onClose={() => setAlert(null)} />
    </div>
  );
}
