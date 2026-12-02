import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fetchSharedConversation } from "./server/linkImporter.ts";
import {
  extractMemoriesWithLocalAi,
  testOllamaConnection,
} from "./server/ollamaEngine.ts";
import {
  detectRelationshipsWithCloudAi,
  extractMemoriesWithCloudAi,
  testCloudConnection,
} from "./server/cloudEngine.ts";
import { zikraDb, VALID_RELATIONSHIP_TYPES } from "./server/db.ts";
import { analyzeImportPipeline, commitImportPipeline } from "./server/pipeline.ts";
import { createDeliveryRouter } from "./server/memoryDelivery.ts";
import type {
  MemoryStatus,
  PreferenceConfirmationStatus,
  RelationshipType,
} from "./src/types.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const HOST = "0.0.0.0";

// Server-side in-memory API key store (never written to SQLite or local config files)
let savedCloudApiKey = "";

function resolveCloudApiKey(inlineKey?: string): string {
  const candidate = (inlineKey || "").trim();
  if (candidate) return candidate;
  if (savedCloudApiKey) return savedCloudApiKey;
  return (process.env.CLOUD_API_KEY || process.env.GEMINI_API_KEY || "").trim();
}

function parsePositiveInt(val: unknown): number | null {
  const num = Number(val);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function parsePositiveIntArray(val: unknown): number[] | undefined {
  if (!Array.isArray(val)) return undefined;
  return val
    .map((item) => parsePositiveInt(item))
    .filter((x): x is number => x !== null);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: "4mb" }));

  // ---------- Memory Delivery System ----------
  app.use(createDeliveryRouter());

  // ---------- Existing Link & AI Proxy Routes (Preserved) ----------
  app.post("/api/import-link", async (req, res) => {
    try {
      const url = typeof req.body?.url === "string" ? req.body.url : "";
      const maxChars =
        typeof req.body?.maxChars === "number" && Number.isFinite(req.body.maxChars)
          ? req.body.maxChars
          : 8000;
      const conversation = await fetchSharedConversation(url, maxChars);
      res.json({ conversation });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Shared-link import failed.";
      res.status(400).json({ error: message });
    }
  });

  app.post("/api/ollama/test", async (req, res) => {
    try {
      const ollamaUrl = typeof req.body?.ollamaUrl === "string" ? req.body.ollamaUrl : "";
      const ollamaModel = typeof req.body?.ollamaModel === "string" ? req.body.ollamaModel : "";
      const message = await testOllamaConnection(ollamaUrl, ollamaModel);
      res.json({ message });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Local AI unavailable.";
      res.status(400).json({ error: message });
    }
  });

  app.post("/api/ollama/extract", async (req, res) => {
    try {
      const conversation = typeof req.body?.conversation === "string" ? req.body.conversation : "";
      const ollamaUrl = typeof req.body?.ollamaUrl === "string" ? req.body.ollamaUrl : "";
      const ollamaModel = typeof req.body?.ollamaModel === "string" ? req.body.ollamaModel : "";
      const candidates = await extractMemoriesWithLocalAi(conversation, ollamaUrl, ollamaModel);
      res.json({ candidates });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Local AI extraction failed.";
      res.status(400).json({ error: message });
    }
  });

  app.get("/api/cloud/key-status", (_req, res) => {
    res.json({ hasKey: Boolean(resolveCloudApiKey()) });
  });

  app.post("/api/cloud/key", (req, res) => {
    const key = typeof req.body?.apiKey === "string" ? req.body.apiKey.trim() : "";
    if (key) {
      savedCloudApiKey = key;
    }
    res.json({ hasKey: Boolean(resolveCloudApiKey()) });
  });

  app.delete("/api/cloud/key", (_req, res) => {
    savedCloudApiKey = "";
    res.json({ hasKey: Boolean(resolveCloudApiKey()) });
  });

  app.post("/api/cloud/test", async (req, res) => {
    try {
      const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint : "";
      const model = typeof req.body?.model === "string" ? req.body.model : "";
      const inlineKey = typeof req.body?.apiKey === "string" ? req.body.apiKey : "";
      const message = await testCloudConnection(endpoint, model, resolveCloudApiKey(inlineKey));
      res.json({ message });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Cloud connection failed.";
      res.status(400).json({ error: message });
    }
  });

  app.post("/api/cloud/extract", async (req, res) => {
    try {
      const conversation = typeof req.body?.conversation === "string" ? req.body.conversation : "";
      const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint : "";
      const model = typeof req.body?.model === "string" ? req.body.model : "";
      const key = resolveCloudApiKey();
      if (!key) {
        res.status(400).json({ error: "Save an API key in AI Settings." });
        return;
      }
      const candidates = await extractMemoriesWithCloudAi(conversation, endpoint, model, key);
      res.json({ candidates });
    } catch (err) {
      const message = err instanceof Error ? err.message : "Cloud AI extraction failed.";
      res.status(400).json({ error: message });
    }
  });

  // ---------- Intelligent Extraction Pipeline ----------
  app.post("/api/import/analyze", async (req, res) => {
    try {
      const mode =
        req.body?.mode === "cloud" || req.body?.mode === "ollama" || req.body?.mode === "fallback"
          ? req.body.mode
          : "cloud";
      const conversation =
        typeof req.body?.conversation === "string" ? req.body.conversation : "";
      if (!conversation.trim()) {
        res.status(400).json({ error: "Conversation text is empty." });
        return;
      }

      if (mode === "cloud") {
        const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint : "";
        const model = typeof req.body?.model === "string" ? req.body.model : "";
        const key = resolveCloudApiKey();
        if (!key) {
          res.status(400).json({ error: "Save an API key in Settings." });
          return;
        }
        const analysis = await analyzeImportPipeline({
          mode: "cloud",
          conversation,
          endpoint,
          model,
          apiKey: key,
        });
        res.json(analysis);
        return;
      }

      if (mode === "ollama") {
        const ollamaUrl = typeof req.body?.ollamaUrl === "string" ? req.body.ollamaUrl : "";
        const ollamaModel = typeof req.body?.ollamaModel === "string" ? req.body.ollamaModel : "";
        const analysis = await analyzeImportPipeline({
          mode: "ollama",
          conversation,
          ollamaUrl,
          ollamaModel,
        });
        res.json(analysis);
        return;
      }

      const analysis = await analyzeImportPipeline({
        mode: "fallback",
        conversation,
      });
      res.json(analysis);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Extraction analysis failed.";
      res.status(400).json({ error: message });
    }
  });

  app.post("/api/import/commit", (req, res) => {
    try {
      const sourceName =
        typeof req.body?.sourceName === "string" && req.body.sourceName.trim()
          ? req.body.sourceName.trim()
          : "Imported conversation";
      const sourceType =
        req.body?.sourceType === "link" || req.body?.sourceType === "manual"
          ? req.body.sourceType
          : "file";
      const sourceUrl = typeof req.body?.sourceUrl === "string" ? req.body.sourceUrl : "";
      const candidates = Array.isArray(req.body?.candidates) ? req.body.candidates : [];
      const preferences = Array.isArray(req.body?.preferences) ? req.body.preferences : [];

      const result = commitImportPipeline({
        sourceName,
        sourceType,
        sourceUrl,
        candidates,
        preferences,
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Could not save extracted memories.";
      res.status(400).json({ error: message });
    }
  });

  // ---------- Overview & Legacy Migration ----------
  app.get("/api/overview", (_req, res) => {
    res.json(zikraDb.getOverviewStats());
  });

  app.get("/api/overview/telemetry", (req, res) => {
    const days = parsePositiveInt(req.query.days) ?? 7;
    res.json(zikraDb.getDashboardTelemetry(days));
  });

  app.post("/api/memories/migrate-local", (req, res) => {
    try {
      const rows = Array.isArray(req.body?.memories) ? req.body.memories : [];
      let migrated = 0;
      for (const row of rows) {
        if (!row || typeof row !== "object") continue;
        const content = typeof row.content === "string" ? row.content.trim() : "";
        if (!content) continue;
        const dup = zikraDb.queryMemories({ q: content.slice(0, 60), limit: 5 });
        const alreadyExists = dup.memories.some(
          (m) => m.content.trim().toLowerCase() === content.toLowerCase()
        );
        if (alreadyExists) continue;
        zikraDb.addMemory({
          id: parsePositiveInt(row.id) ?? undefined,
          content,
          category: typeof row.category === "string" ? row.category : "General Memories",
          source: typeof row.source === "string" ? row.source : "Browser migration",
          status: row.status === "Approved" ? "Approved" : "Pending",
          keywords: typeof row.keywords === "string" ? row.keywords : "",
          created_at: typeof row.created_at === "string" ? row.created_at : undefined,
          change_summary: "Migrated from browser storage to SQLite",
        });
        migrated += 1;
      }
      res.json({ migrated });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Migration failed.",
      });
    }
  });

  // ---------- Memories CRUD ----------
  app.get("/api/memories", (req, res) => {
    const statusRaw = typeof req.query.status === "string" ? req.query.status : "";
    const status: MemoryStatus | null =
      statusRaw === "Pending" || statusRaw === "Approved" ? statusRaw : null;
    const folderRaw = typeof req.query.folderId === "string" ? req.query.folderId : "";
    const folderId =
      folderRaw === "unfiled"
        ? "unfiled"
        : parsePositiveInt(folderRaw);
    const projectId = parsePositiveInt(req.query.projectId);
    const category = typeof req.query.category === "string" ? req.query.category : null;
    const includeOutdated = req.query.includeOutdated !== "false";
    const q = typeof req.query.q === "string" ? req.query.q : null;
    const limit = parsePositiveInt(req.query.limit) ?? 100;
    const offset = Number.isInteger(Number(req.query.offset)) ? Math.max(0, Number(req.query.offset)) : 0;

    res.json(
      zikraDb.queryMemories({
        status,
        folderId,
        projectId,
        category,
        includeOutdated,
        q,
        limit,
        offset,
      })
    );
  });

  app.get("/api/memories/:id", (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid memory ID." });
      return;
    }
    const detail = zikraDb.getMemoryDetail(id);
    if (!detail) {
      res.status(404).json({ error: "Memory not found." });
      return;
    }
    res.json(detail);
  });

  app.post("/api/memories", (req, res) => {
    try {
      const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
      if (!content) {
        res.status(400).json({ error: "Memory content is required." });
        return;
      }
      const created = zikraDb.addMemory({
        content,
        category: typeof req.body?.category === "string" ? req.body.category : "General Memories",
        memory_type: typeof req.body?.memory_type === "string" ? req.body.memory_type : "fact",
        project_id: parsePositiveInt(req.body?.project_id),
        folder_id: parsePositiveInt(req.body?.folder_id),
        folder_ids: parsePositiveIntArray(req.body?.folder_ids),
        source: typeof req.body?.source === "string" ? req.body.source : "Manual entry",
        status: req.body?.status === "Approved" ? "Approved" : "Pending",
        keywords: typeof req.body?.keywords === "string" ? req.body.keywords : "",
        tags: Array.isArray(req.body?.tags) ? req.body.tags.map(String) : [],
      });
      res.json({ memory: created });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Create failed." });
    }
  });

  app.patch("/api/memories/:id", (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid memory ID." });
      return;
    }
    try {
      const updated = zikraDb.updateMemory(id, {
        content: typeof req.body?.content === "string" ? req.body.content : undefined,
        category: typeof req.body?.category === "string" ? req.body.category : undefined,
        memory_type: typeof req.body?.memory_type === "string" ? req.body.memory_type : undefined,
        status:
          req.body?.status === "Approved" || req.body?.status === "Pending"
            ? req.body.status
            : undefined,
        project_id:
          req.body?.project_id === null
            ? null
            : req.body?.project_id !== undefined
              ? parsePositiveInt(req.body.project_id)
              : undefined,
        folder_id:
          req.body?.folder_id === null
            ? null
            : req.body?.folder_id !== undefined
              ? parsePositiveInt(req.body.folder_id)
              : undefined,
        folder_ids: parsePositiveIntArray(req.body?.folder_ids),
        is_outdated:
          typeof req.body?.is_outdated === "number" || typeof req.body?.is_outdated === "boolean"
            ? Number(Boolean(req.body.is_outdated))
            : undefined,
        tags: Array.isArray(req.body?.tags) ? req.body.tags.map(String) : undefined,
        change_summary:
          typeof req.body?.change_summary === "string" ? req.body.change_summary : undefined,
      });
      if (!updated) {
        res.status(404).json({ error: "Memory not found." });
        return;
      }
      res.json({ memory: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Update failed." });
    }
  });

  app.put("/api/memories/:id/folders", (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid memory ID." });
      return;
    }
    const folderIds = parsePositiveIntArray(req.body?.folderIds) ?? [];
    const primaryFolderId = parsePositiveInt(req.body?.primaryFolderId);
    const updated = zikraDb.assignMemoryFolders(id, folderIds, primaryFolderId);
    if (!updated) {
      res.status(404).json({ error: "Memory not found." });
      return;
    }
    res.json({ memory: updated });
  });

  app.delete("/api/memories/:id", (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid memory ID." });
      return;
    }
    zikraDb.deleteMemory(id);
    res.json({ ok: true });
  });

  app.post("/api/memories/:id/restore-version", (req, res) => {
    const id = parsePositiveInt(req.params.id);
    const versionId = parsePositiveInt(req.body?.versionId);
    if (!id || !versionId) {
      res.status(400).json({ error: "Valid memory ID and version ID are required." });
      return;
    }
    const restored = zikraDb.restoreMemoryVersion(id, versionId);
    if (!restored) {
      res.status(404).json({ error: "Memory or version not found." });
      return;
    }
    res.json({ memory: restored });
  });

  app.post("/api/memories/:id/auto-relate", async (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid memory ID." });
      return;
    }
    const memory = zikraDb.getMemoryById(id);
    if (!memory) {
      res.status(404).json({ error: "Memory not found." });
      return;
    }
    const endpoint = typeof req.body?.endpoint === "string" ? req.body.endpoint : "";
    const model = typeof req.body?.model === "string" ? req.body.model : "";
    const key = resolveCloudApiKey();
    if (!key) {
      res.status(400).json({ error: "Save an API key in Settings." });
      return;
    }

    try {
      const ctx = zikraDb.findCandidateContextForExtraction(memory.content);
      const suggestions = await detectRelationshipsWithCloudAi(
        memory,
        ctx.relevantMemories,
        endpoint,
        model,
        key
      );
      const created = [];
      for (const s of suggestions) {
        if (!s.target_memory_id) continue;
        try {
          const rel = zikraDb.createRelationship({
            source_memory_id: memory.id,
            target_memory_id: s.target_memory_id,
            relationship_type: s.relationship_type,
            confidence: s.confidence ?? 0.8,
            reason: s.reason || "Detected by Cloud AI",
            created_by: "ai",
          });
          if (rel) created.push(rel);
        } catch {
          // skip invalid/duplicate
        }
      }
      res.json({ created_count: created.length, detail: zikraDb.getMemoryDetail(id) });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : "Auto-relationship detection failed.",
      });
    }
  });

  // ---------- Folders CRUD ----------
  app.get("/api/folders", (_req, res) => {
    res.json({ folders: zikraDb.listFoldersFlat() });
  });

  app.post("/api/folders", (req, res) => {
    try {
      const name = typeof req.body?.name === "string" ? req.body.name : "";
      const parentId = parsePositiveInt(req.body?.parentId);
      const projectId = parsePositiveInt(req.body?.projectId);
      const description = typeof req.body?.description === "string" ? req.body.description : "";
      const folder = zikraDb.createFolder(name, parentId, projectId, description);
      res.json({ folder });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Could not create folder." });
    }
  });

  app.patch("/api/folders/:id", (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid folder ID." });
      return;
    }
    try {
      const name = typeof req.body?.name === "string" ? req.body.name : "";
      const parentId = req.body?.parentId === null ? null : parsePositiveInt(req.body?.parentId);
      const projectId = req.body?.projectId === null ? null : parsePositiveInt(req.body?.projectId);
      const description = typeof req.body?.description === "string" ? req.body.description : "";
      const folder = zikraDb.updateFolder(id, name, parentId, description, projectId);
      if (!folder) {
        res.status(404).json({ error: "Folder not found." });
        return;
      }
      res.json({ folder });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Could not update folder." });
    }
  });

  app.delete("/api/folders/:id", (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid folder ID." });
      return;
    }
    zikraDb.deleteFolder(id);
    res.json({ ok: true });
  });

  // ---------- Projects CRUD ----------
  app.get("/api/projects", (_req, res) => {
    res.json({ projects: zikraDb.listProjects() });
  });

  app.post("/api/projects", (req, res) => {
    try {
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      if (!name) {
        res.status(400).json({ error: "Project name is required." });
        return;
      }
      const description = typeof req.body?.description === "string" ? req.body.description : "";
      const project = zikraDb.ensureProject(name, description);
      res.json({ project });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Could not create project." });
    }
  });

  app.patch("/api/projects/:id", (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid project ID." });
      return;
    }
    const name = typeof req.body?.name === "string" ? req.body.name : "";
    const description = typeof req.body?.description === "string" ? req.body.description : "";
    const status = typeof req.body?.status === "string" ? req.body.status : "Active";
    if (!name.trim()) {
      res.status(400).json({ error: "Project name is required." });
      return;
    }
    const project = zikraDb.updateProject(id, name, description, status);
    if (!project) {
      res.status(404).json({ error: "Project not found." });
      return;
    }
    res.json({ project });
  });

  app.delete("/api/projects/:id", (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid project ID." });
      return;
    }
    zikraDb.deleteProject(id);
    res.json({ ok: true });
  });

  // ---------- Relationships CRUD & Graph ----------
  app.post("/api/relationships", (req, res) => {
    try {
      const sourceId = parsePositiveInt(req.body?.source_memory_id);
      const targetId = parsePositiveInt(req.body?.target_memory_id);
      const relType = String(req.body?.relationship_type || "").toUpperCase() as RelationshipType;
      if (!sourceId || !targetId) {
        res.status(400).json({ error: "Valid source and target memory IDs are required." });
        return;
      }
      if (!VALID_RELATIONSHIP_TYPES.has(relType)) {
        res.status(400).json({ error: "Invalid relationship type." });
        return;
      }
      const rel = zikraDb.createRelationship({
        source_memory_id: sourceId,
        target_memory_id: targetId,
        relationship_type: relType,
        reason: typeof req.body?.reason === "string" ? req.body.reason : "",
        confidence: typeof req.body?.confidence === "number" ? req.body.confidence : 0.9,
        created_by: "user",
      });
      res.json({ relationship: rel });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Could not link memories." });
    }
  });

  app.delete("/api/relationships/:id", (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid relationship ID." });
      return;
    }
    zikraDb.deleteRelationship(id);
    res.json({ ok: true });
  });

  app.get("/api/graph", (req, res) => {
    const projectId = parsePositiveInt(req.query.projectId);
    const relRaw = typeof req.query.relationshipType === "string" ? req.query.relationshipType : "All";
    const relationshipType =
      relRaw !== "All" && VALID_RELATIONSHIP_TYPES.has(relRaw as RelationshipType)
        ? (relRaw as RelationshipType)
        : "All";
    const q = typeof req.query.q === "string" ? req.query.q : null;
    const limit = parsePositiveInt(req.query.limit) ?? 50;

    res.json(zikraDb.getGraphData({ projectId, relationshipType, q, limit }));
  });

  // ---------- Preferences CRUD ----------
  app.get("/api/preferences", (req, res) => {
    const category = typeof req.query.category === "string" ? req.query.category : null;
    const confirmationStatus =
      typeof req.query.confirmationStatus === "string" ? req.query.confirmationStatus : null;
    res.json({ preferences: zikraDb.listPreferences({ category, confirmationStatus }) });
  });

  app.post("/api/preferences", (req, res) => {
    try {
      const statement = typeof req.body?.statement === "string" ? req.body.statement.trim() : "";
      if (!statement) {
        res.status(400).json({ error: "Preference statement is required." });
        return;
      }
      const pref = zikraDb.upsertDiscoveredPreference({
        statement,
        category:
          typeof req.body?.category === "string" ? req.body.category : "General Preferences",
        confidence: typeof req.body?.confidence === "number" ? req.body.confidence : 0.75,
        source_id: null,
        source_label: "Manual entry",
        confirmation_status:
          req.body?.confirmation_status === "Confirmed" ? "Confirmed" : "Suggested",
      });
      res.json({ preference: pref });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : "Could not save preference." });
    }
  });

  app.patch("/api/preferences/:id", (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid preference ID." });
      return;
    }
    const validStatuses = new Set<PreferenceConfirmationStatus>([
      "Suggested",
      "Confirmed",
      "Rejected",
      "Outdated",
    ]);
    const confStatus =
      typeof req.body?.confirmation_status === "string" &&
      validStatuses.has(req.body.confirmation_status as PreferenceConfirmationStatus)
        ? (req.body.confirmation_status as PreferenceConfirmationStatus)
        : undefined;

    const updated = zikraDb.updatePreference(id, {
      statement: typeof req.body?.statement === "string" ? req.body.statement : undefined,
      category: typeof req.body?.category === "string" ? req.body.category : undefined,
      confirmation_status: confStatus,
      confidence: typeof req.body?.confidence === "number" ? req.body.confidence : undefined,
      contradiction_note:
        typeof req.body?.contradiction_note === "string" ? req.body.contradiction_note : undefined,
    });
    if (!updated) {
      res.status(404).json({ error: "Preference not found." });
      return;
    }
    res.json({ preference: updated });
  });

  app.delete("/api/preferences/:id", (req, res) => {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      res.status(400).json({ error: "Invalid preference ID." });
      return;
    }
    zikraDb.deletePreference(id);
    res.json({ ok: true });
  });

  // ---------- Smart Memory Search & History ----------
  app.get("/api/search", (req, res) => {
    const query = typeof req.query.q === "string" ? req.query.q : "";
    const projectId = parsePositiveInt(req.query.projectId);
    const category = typeof req.query.category === "string" ? req.query.category : null;
    const includeOutdated = req.query.includeOutdated === "true";
    const includePending = req.query.includePending === "true";
    const limit = parsePositiveInt(req.query.limit) ?? 20;

    res.json(
      zikraDb.smartSearch({
        query,
        projectId,
        category,
        includeOutdated,
        includePending,
        limit,
      })
    );
  });

  app.get("/api/history", (_req, res) => {
    res.json({
      versions: zikraDb.listRecentVersions(80),
      sources: zikraDb.listSources(50),
    });
  });

  // ---------- Vite / Static Serving ----------
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: "spa",
    });

    // HMR is disabled in this environment; serve Vite client helpers without opening a WebSocket
    app.get("/@vite/client", (_req, res) => {
      res.type("application/javascript; charset=utf-8").send(`
const sheetsMap = new Map();
if ("document" in globalThis) {
  document.querySelectorAll("style[data-vite-dev-id]").forEach((el) => {
    sheetsMap.set(el.getAttribute("data-vite-dev-id"), el);
  });
}
const cspNonce = "document" in globalThis
  ? document.querySelector("meta[property=csp-nonce]")?.nonce
  : undefined;
let lastInsertedStyle;

export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement("style");
    style.setAttribute("type", "text/css");
    style.setAttribute("data-vite-dev-id", id);
    style.textContent = content;
    if (cspNonce) style.setAttribute("nonce", cspNonce);
    if (!lastInsertedStyle) {
      document.head.appendChild(style);
      setTimeout(() => { lastInsertedStyle = undefined; }, 0);
    } else {
      lastInsertedStyle.insertAdjacentElement("afterend", style);
    }
    lastInsertedStyle = style;
  } else {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}

export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  const noop = () => {};
  return {
    data: {},
    accept: noop,
    acceptExports: noop,
    dispose: noop,
    prune: noop,
    invalidate: noop,
    on: noop,
    off: noop,
    send: noop,
  };
}

export function injectQuery(url, queryToInject) {
  if (url[0] !== "." && url[0] !== "/") return url;
  const pathname = url.replace(/[?#].*$/, "");
  const { search, hash } = new URL(url, "http://vite.dev");
  return pathname + "?" + queryToInject + (search ? "&" + search.slice(1) : "") + (hash || "");
}

export class ErrorOverlay {}
`);
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, HOST, () => {
    console.log(`ZIKRA web server listening on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start ZIKRA server:", err);
  process.exit(1);
});
