import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, postJson } from "./lib/api";
import { parseConversationFile } from "./lib/engine";
import {
  loadCloudSettings,
  loadLocalAiSettings,
  loadUiPreferences,
  saveCloudSettings,
  saveLocalAiSettings,
  saveUiPreferences,
} from "./lib/settings";
import { MemoryGraph } from "./components/MemoryGraph";
import { OverviewPage } from "./components/OverviewPage";
import { ImportPage } from "./components/ImportPage";
import { MemoryLibraryPage } from "./components/MemoryLibraryPage";
import { PreferencesPage } from "./components/PreferencesPage";
import { HistoryPage } from "./components/HistoryPage";
import { SettingsPage } from "./components/SettingsPage";
import { AboutPage } from "./components/AboutPage";
import {
  IconAbout,
  IconBell,
  IconConnections,
  IconHistory,
  IconImport,
  IconLibrary,
  IconMoon,
  IconOverview,
  IconPreferences,
  IconSearch,
  IconSettings,
  IconSidebarToggle,
  ZikraLogo,
} from "./components/Icons";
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
  DashboardTelemetry,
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
  UiPreferences,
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
  const [uiPrefs, setUiPrefs] = useState<UiPreferences>(() => loadUiPreferences());
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [showNotifPopover, setShowNotifPopover] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const [telemetryDays, setTelemetryDays] = useState<7 | 30>(7);
  const [telemetry, setTelemetry] = useState<DashboardTelemetry>({
    series: [],
    recentActivity: [],
    recentMemories: [],
  });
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

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", uiPrefs.themeVariant);
  }, [uiPrefs.themeVariant]);

  const updateUiPrefs = useCallback((patch: Partial<UiPreferences>) => {
    setUiPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveUiPreferences(next);
      return next;
    });
  }, []);

  const loadCoreMetadata = useCallback(async () => {
    const [ov, tel, fl, pr, refList] = await Promise.all([
      api.getOverview(),
      api.getOverviewTelemetry(telemetryDays),
      api.listFolders(),
      api.listProjects(),
      api.queryMemories({ limit: 200 }),
    ]);
    setOverview(ov);
    setTelemetry(tel);
    setFolders(fl.folders);
    setProjects(pr.projects);
    setAllMemoriesRef(refList.memories);
  }, [telemetryDays]);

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

  const handleRestoreVersion = async (memoryId: number, versionId: number) => {
    setIsBusy(true);
    try {
      await api.restoreMemoryVersion(memoryId, versionId);
      await Promise.all([loadCoreMetadata(), loadMemories(), loadHistory()]);
      setAlert({
        title: "Version Restored",
        message: `Memory #${memoryId} has been restored to the selected version.`,
        variant: "info",
      });
    } catch (err) {
      setAlert({
        title: "Restore Failed",
        message: err instanceof Error ? err.message : String(err),
        variant: "error",
      });
    } finally {
      setIsBusy(false);
    }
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

  const navItems: Array<{ key: TabKey; label: string; icon: React.ReactNode }> = [
    { key: "Overview", label: "Overview", icon: <IconOverview /> },
    { key: "Import", label: "Import", icon: <IconImport /> },
    { key: "Memory Library", label: "Memory Library", icon: <IconLibrary /> },
    { key: "Memory Connections", label: "Connections", icon: <IconConnections /> },
    { key: "My Preferences", label: "Preferences", icon: <IconPreferences /> },
    { key: "Smart Memory Search", label: "Search Memory", icon: <IconSearch /> },
    { key: "Memory History", label: "History", icon: <IconHistory /> },
    { key: "Settings", label: "Settings", icon: <IconSettings /> },
    { key: "About", label: "About", icon: <IconAbout /> },
  ];

  const isOnline = hasCloudKey || statusBadge.includes("READY") || statusBadge.includes("ONLINE");
  const avatarInitial = (uiPrefs.displayName || "J").trim().charAt(0).toUpperCase() || "J";

  return (
    <div className="app-layout">
      {/* Left Neon Sidebar */}
      <aside className={`sidebar ${sidebarCollapsed ? "collapsed" : ""}`}>
        <div className="sidebar-brand">
          <ZikraLogo size={32} />
          {!sidebarCollapsed && <span className="sidebar-brand-text">ZIKRA</span>}
        </div>

        <nav className="sidebar-nav" role="tablist" aria-label="Primary Navigation">
          {navItems.map((item) => (
            <button
              key={item.key}
              type="button"
              role="tab"
              aria-selected={activeTab === item.key}
              title={item.label}
              className={`nav-item ${activeTab === item.key ? "active" : ""}`}
              onClick={() => setActiveTab(item.key)}
            >
              {item.icon}
              {!sidebarCollapsed && <span>{item.label}</span>}
            </button>
          ))}
        </nav>

        <div className="sidebar-status-card" title={statusBadge}>
          <div className="status-dot-wrap">
            <span className={`status-dot ${isOnline ? "" : "offline"}`} />
            {!sidebarCollapsed && (
              <span style={{ color: isOnline ? "var(--green)" : "var(--amber)" }}>
                {isOnline ? "Online" : "Local"}
              </span>
            )}
          </div>
          {!sidebarCollapsed && (
            <span className="muted" style={{ fontSize: 11 }}>AI</span>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="main-area">
        <header className="topbar">
          <form
            className="topbar-search"
            onSubmit={(e) => {
              e.preventDefault();
              if (globalSearch.trim()) {
                setSearchQuery(globalSearch.trim());
                setActiveTab("Smart Memory Search");
                void handleRunSmartSearch();
              }
            }}
          >
            <IconSearch size={16} className="topbar-search-icon" />
            <input
              type="text"
              className="topbar-search-input"
              placeholder="Search memories, projects..."
              value={globalSearch}
              onChange={(e) => setGlobalSearch(e.target.value)}
            />
          </form>

          <div className="topbar-actions">
            <button
              type="button"
              className="icon-btn"
              title="Notifications"
              onClick={() => setShowNotifPopover((v) => !v)}
            >
              <IconBell size={17} />
              {overview.pending > 0 && <span className="notif-badge-dot" />}
            </button>

            <button
              type="button"
              className="icon-btn"
              title={`Switch to ${uiPrefs.themeVariant === "obsidian" ? "Midnight Slate" : "Neon Obsidian"}`}
              onClick={() =>
                updateUiPrefs({
                  themeVariant: uiPrefs.themeVariant === "obsidian" ? "midnight" : "obsidian",
                })
              }
            >
              <IconMoon size={17} />
            </button>

            <button
              type="button"
              className="avatar-btn"
              title={`${uiPrefs.displayName} — Open Appearance Settings`}
              onClick={() => setActiveTab("Settings")}
            >
              {avatarInitial}
            </button>

            <button
              type="button"
              className="icon-btn"
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setSidebarCollapsed((v) => !v)}
            >
              <IconSidebarToggle size={17} />
            </button>

            {showNotifPopover && (
              <div className="notif-popover">
                <div className="row-between">
                  <strong>Notifications</strong>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setShowNotifPopover(false)}
                  >
                    ✕
                  </button>
                </div>
                <div
                  className="list-item"
                  onClick={() => {
                    setLibStatus("Pending");
                    setLibOffset(0);
                    setActiveTab("Memory Library");
                    setShowNotifPopover(false);
                  }}
                >
                  <div style={{ fontWeight: 600 }}>Pending Memories: {overview.pending}</div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    Click to review awaiting memories
                  </div>
                </div>
                <div
                  className="list-item"
                  onClick={() => {
                    setActiveTab("My Preferences");
                    setShowNotifPopover(false);
                  }}
                >
                  <div style={{ fontWeight: 600 }}>
                    Preferences: {overview.preferences} ({overview.confirmed_preferences} confirmed)
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    View discovered preferences & conflicts
                  </div>
                </div>
              </div>
            )}
          </div>
        </header>

        <main className="content-area">
          {activeTab === "Overview" && (
            <OverviewPage
              displayName={uiPrefs.displayName}
              overview={overview}
              telemetry={telemetry}
              telemetryDays={telemetryDays}
              onChangeTelemetryDays={(d) => setTelemetryDays(d)}
              projects={projects}
              onNavigate={(tab, opts) => {
                if (opts?.status) {
                  setLibStatus(opts.status);
                  setLibOffset(0);
                }
                if (opts?.projectId !== undefined) {
                  setLibProjectId(opts.projectId);
                  setLibOffset(0);
                }
                if (opts?.openAdd) {
                  setShowAddMemory(true);
                }
                setActiveTab(tab);
              }}
              onOpenMemory={(id) => void openMemoryDetail(id)}
            />
          )}

          {activeTab === "Import" && (
            <ImportPage
              sharedUrl={sharedUrl}
              onChangeSharedUrl={setSharedUrl}
              extractionMode={extractionMode}
              onChangeExtractionMode={setExtractionMode}
              consentChecked={consentChecked}
              onChangeConsentChecked={setConsentChecked}
              filePathLabel={filePathLabel}
              isBusy={isBusy}
              fileInputRef={fileInputRef}
              onImportSharedLink={() => void handleImportSharedLink()}
              onFileChosen={(f) => void handleFileChosen(f)}
            />
          )}

          {activeTab === "Memory Library" && (
            <MemoryLibraryPage
              folders={folders}
              projects={projects}
              memories={memories}
              memoriesTotal={memoriesTotal}
              libStatus={libStatus}
              libFolderId={libFolderId}
              libProjectId={libProjectId}
              libCategory={libCategory}
              libIncludeOutdated={libIncludeOutdated}
              libQuery={libQuery}
              libOffset={libOffset}
              pageLimit={PAGE_LIMIT}
              categories={MEMORY_CATEGORIES}
              showAddMemory={showAddMemory}
              newMemContent={newMemContent}
              newMemCategory={newMemCategory}
              newMemType={newMemType}
              newMemProjectId={newMemProjectId}
              newMemFolderId={newMemFolderId}
              newMemTags={newMemTags}
              newMemApprove={newMemApprove}
              onToggleAddMemory={() => setShowAddMemory((v) => !v)}
              onChangeNewMem={(patch) => {
                if (patch.content !== undefined) setNewMemContent(patch.content);
                if (patch.category !== undefined) setNewMemCategory(patch.category);
                if (patch.type !== undefined) setNewMemType(patch.type);
                if (patch.projectId !== undefined) setNewMemProjectId(patch.projectId);
                if (patch.folderId !== undefined) setNewMemFolderId(patch.folderId);
                if (patch.tags !== undefined) setNewMemTags(patch.tags);
                if (patch.approve !== undefined) setNewMemApprove(patch.approve);
              }}
              onCreateManualMemory={() => void handleCreateManualMemory()}
              onSelectFolder={(fid) => {
                setLibFolderId(fid);
                setLibOffset(0);
              }}
              onCreateFolder={(parentId) => setFolderEditorState({ mode: "create", parentId })}
              onRenameFolder={(folder) => setFolderEditorState({ mode: "edit", folder })}
              onDeleteFolder={handleDeleteFolder}
              onChangeFilter={(patch) => {
                if (patch.status !== undefined) setLibStatus(patch.status);
                if (patch.projectId !== undefined) setLibProjectId(patch.projectId);
                if (patch.category !== undefined) setLibCategory(patch.category);
                if (patch.includeOutdated !== undefined) setLibIncludeOutdated(patch.includeOutdated);
                if (patch.query !== undefined) setLibQuery(patch.query);
                if (patch.offset !== undefined) setLibOffset(patch.offset);
              }}
              onOpenMemoryDetail={(id) => void openMemoryDetail(id)}
              onEditMemory={(mem) => setEditingMemory(mem)}
              onAssignFolders={(mem) => setFolderPickerMemory(mem)}
              onApproveMemory={(id) => void handleApproveMemory(id)}
              onDeleteMemory={handleDeleteMemory}
              onViewInGraph={(memId) => {
                setSelectedGraphNodeId(memId);
                setActiveTab("Memory Connections");
              }}
            />
          )}

          {activeTab === "Memory Connections" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div className="page-header">
                <div>
                  <h1 className="page-title">Memory Connections - Knowledge Graph</h1>
                  <p className="muted">
                    {graphData.nodes.length} node(s) and {graphData.edges.length} edge(s) out of{" "}
                    {graphData.total_memories_in_db} total memories.
                  </p>
                </div>
                <button type="button" className="btn btn-sm" onClick={() => void loadGraph()}>
                  ↻ Refresh
                </button>
              </div>

              <div className="glass-card row" style={{ padding: 12 }}>
                <input
                  className="input flex-1"
                  placeholder="Search in graph..."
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
                    <option key={p.id} value={String(p.id)}>{p.name}</option>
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
                  <option value="All">All Types</option>
                  {RELATIONSHIP_TYPES.map((rt) => (
                    <option key={rt} value={rt}>{rt}</option>
                  ))}
                </select>
                <select
                  aria-label="Max nodes"
                  className="select"
                  style={{ width: 115 }}
                  value={String(graphLimit)}
                  onChange={(e) => setGraphLimit(Number(e.target.value))}
                >
                  <option value="25">25 nodes</option>
                  <option value="50">50 nodes</option>
                  <option value="80">80 nodes</option>
                  <option value="120">120 nodes</option>
                </select>
              </div>

              <div className="graph-layout">
                <MemoryGraph
                  nodes={graphData.nodes}
                  edges={graphData.edges}
                  selectedNodeId={selectedGraphNodeId}
                  onSelectNode={(id) => setSelectedGraphNodeId(id)}
                />

                <div className="glass-card inspector-panel">
                  <strong style={{ fontSize: 15 }}>Node Info</strong>
                  {!selectedGraphNode ? (
                    <p className="muted" style={{ fontSize: 12.5 }}>
                      Click any node in the graph to inspect its connections and details.
                    </p>
                  ) : (
                    <>
                      <div className="row" style={{ gap: 6 }}>
                        <strong>#{selectedGraphNode.id}</strong>
                        <span className="pill">{selectedGraphNode.category}</span>
                        {selectedGraphNode.project_name && (
                          <span className="pill accent-pill">{selectedGraphNode.project_name}</span>
                        )}
                      </div>
                      <div style={{ fontSize: 13, lineHeight: 1.5 }}>{selectedGraphNode.content}</div>
                      <div className="muted" style={{ fontSize: 12 }}>
                        Related: {selectedGraphEdges.length} connection(s)
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => void openMemoryDetail(selectedGraphNode.id)}
                      >
                        View Details →
                      </button>
                      {selectedGraphEdges.length > 0 && (
                        <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 4 }}>
                          <span className="muted" style={{ fontSize: 11.5 }}>Connected nodes:</span>
                          {selectedGraphEdges.slice(0, 5).map((e) => {
                            const isOut = e.source === selectedGraphNode.id;
                            const otherId = isOut ? e.target : e.source;
                            return (
                              <button
                                key={e.id}
                                type="button"
                                className="btn btn-sm"
                                style={{ justifyContent: "flex-start" }}
                                onClick={() => setSelectedGraphNodeId(otherId)}
                              >
                                {isOut ? `${e.relationship_type} →` : `← ${e.relationship_type}`} #{otherId}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === "My Preferences" && (
            <PreferencesPage
              preferences={preferences}
              categories={PREFERENCE_CATEGORIES}
              categoryFilter={prefCategoryFilter}
              statusFilter={prefStatusFilter}
              onChangeCategoryFilter={setPrefCategoryFilter}
              onChangeStatusFilter={setPrefStatusFilter}
              onAddPreference={() => setPrefDialogState({ preference: null, isNew: true })}
              onEditPreference={(pref) => setPrefDialogState({ preference: pref, isNew: false })}
              onDeletePreference={handleDeletePreference}
              onSetStatus={(id, status) => void handleSetPreferenceStatus(id, status)}
            />
          )}

          {activeTab === "Smart Memory Search" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div className="page-header">
                <div>
                  <h1 className="page-title">Smart Memory Search</h1>
                  <p className="muted">
                    Search across keywords, topics, projects, connected memories, and preferences.
                  </p>
                </div>
              </div>

              <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div className="row">
                  <input
                    className="input flex-1"
                    type="text"
                    placeholder="Search for memories, topics, or concepts..."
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
                      <option key={p.id} value={String(p.id)}>{p.name}</option>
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
                      <option key={c} value={c}>{c}</option>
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
              </div>

              {searchResponse && (
                <div className="graph-layout">
                  <div className="glass-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    <strong>Search Results ({searchResponse.memories.length})</strong>
                    {searchResponse.memories.length === 0 ? (
                      <p className="muted">No matching memories found.</p>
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
                              {res.project_name && (
                                <span className="pill accent-pill">{res.project_name}</span>
                              )}
                              {Boolean(res.is_outdated) && (
                                <span className="pill danger-pill">Outdated</span>
                              )}
                            </div>
                            <span className="muted" style={{ fontSize: 12 }}>
                              {Math.round(res.score * 100)}% match
                            </span>
                          </div>
                          <div>{res.content}</div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="glass-card inspector-panel">
                    <strong style={{ fontSize: 15 }}>Related</strong>
                    {searchResponse.matched_projects.length > 0 && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span className="muted" style={{ fontSize: 12 }}>Matched Projects</span>
                        {searchResponse.matched_projects.map((p) => (
                          <button
                            key={p.id}
                            type="button"
                            className="btn btn-sm"
                            style={{ justifyContent: "space-between" }}
                            onClick={() => {
                              setLibProjectId(p.id);
                              setActiveTab("Memory Library");
                            }}
                          >
                            <span>{p.name}</span>
                            <span>→</span>
                          </button>
                        ))}
                      </div>
                    )}
                    {searchResponse.preferences.length > 0 && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                        <span className="muted" style={{ fontSize: 12 }}>Matching Preferences</span>
                        {searchResponse.preferences.slice(0, 4).map((pref) => (
                          <div key={pref.id} className="list-item" style={{ cursor: "default", fontSize: 12.5 }}>
                            {pref.statement}
                          </div>
                        ))}
                      </div>
                    )}
                    {searchResponse.matched_projects.length === 0 &&
                      searchResponse.preferences.length === 0 && (
                        <p className="muted" style={{ fontSize: 12.5 }}>
                          {searchResponse.query_summary}
                        </p>
                      )}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === "Memory History" && (
            <HistoryPage
              versions={versions}
              sources={sources}
              isBusy={isBusy}
              onRefresh={() => void loadHistory()}
              onOpenMemory={(id) => void openMemoryDetail(id)}
              onRestoreVersion={(memId, verId) => void handleRestoreVersion(memId, verId)}
            />
          )}

          {activeTab === "Settings" && (
            <SettingsPage
              cloudEndpoint={cloudEndpoint}
              cloudModel={cloudModel}
              cloudApiKey={cloudApiKey}
              hasCloudKey={hasCloudKey}
              ollamaUrl={ollamaUrl}
              ollamaModel={ollamaModel}
              projects={projects}
              newProjectName={newProjectName}
              newProjectDesc={newProjectDesc}
              editingProject={editingProject}
              uiPrefs={uiPrefs}
              isBusy={isBusy}
              onChangeCloudEndpoint={setCloudEndpoint}
              onChangeCloudModel={setCloudModel}
              onChangeCloudApiKey={setCloudApiKey}
              onFillGeminiPreset={handleFillGeminiPreset}
              onSaveCloudConfig={() => void handleSaveCloudConfig()}
              onTestCloudConfig={() => void handleTestCloudConfig()}
              onRemoveCloudKey={() => void handleRemoveCloudKey()}
              onChangeOllamaUrl={setOllamaUrl}
              onChangeOllamaModel={setOllamaModel}
              onSaveLocalSettings={handleSaveLocalSettings}
              onTestLocalAi={() => void handleTestLocalAi()}
              onChangeNewProjectName={setNewProjectName}
              onChangeNewProjectDesc={setNewProjectDesc}
              onCreateProject={() => void handleCreateProject()}
              onSetEditingProject={setEditingProject}
              onUpdateProject={(p) => void handleUpdateProject(p)}
              onDeleteProject={handleDeleteProject}
              onChangeUiPrefs={updateUiPrefs}
            />
          )}

          {activeTab === "About" && <AboutPage />}
        </main>
      </div>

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
