/**
 * ZIKRA – Memory Delivery Service
 *
 * Provides a reusable backend service for selecting and delivering approved
 * ZIKRA memories to external AI assistants (ChatGPT, Claude, Gemini, MCP
 * servers, etc.).
 *
 * All permission checks (status = 'Approved', is_outdated = 0) are enforced
 * here on the server side so external callers cannot bypass them.
 */

import type { Router, Request, Response } from "express";
import { Router as createRouter } from "express";
import { zikraDb } from "./db.ts";
import {
  renderMarkdown,
  renderPlainText,
  renderJson,
  type DeliveryPayload,
} from "../src/lib/exporter.ts";
import type { MemoryRecord, MemoryRelationship } from "../src/types.ts";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ExportFormat = "md" | "txt" | "json";

export interface DeliveryRequest {
  /** Free-text topic / search query used to rank memories by relevance. */
  topic?: string;
  /** Export format.  Defaults to "md". */
  format?: ExportFormat;
  /** Optional project filter (numeric id). */
  projectId?: number | null;
  /** Optional folder filter (numeric id). */
  folderId?: number | null;
  /** Optional category filter. */
  category?: string;
  /** Max number of memories to include.  Hard cap: 200.  Default: 50. */
  limit?: number;
  /** Include relationship edges in the output.  Default: true. */
  includeRelationships?: boolean;
  /** If true, set Content-Disposition: attachment so browsers download the file. */
  download?: boolean;
}

export interface DeliveryResult {
  format: ExportFormat;
  topic: string;
  memoryCount: number;
  content: string;
}

// ---------------------------------------------------------------------------
// Memory selection (backend service – reusable by MCP servers etc.)
// ---------------------------------------------------------------------------

export function selectDeliveryMemories(opts: {
  topic?: string;
  projectId?: number | null;
  folderId?: number | null;
  category?: string;
  limit?: number;
  includeRelationships?: boolean;
}): DeliveryPayload {
  const limit = Math.max(1, Math.min(200, opts.limit ?? 50));

  // Always enforce approved + non-outdated – these constraints cannot be
  // overridden by callers.
  const result = zikraDb.queryMemories({
    status: "Approved",
    includeOutdated: false,
    projectId: opts.projectId ?? null,
    folderId: opts.folderId ?? null,
    category: opts.category ?? null,
    q: opts.topic?.trim() ?? null,
    limit,
  });

  const memories: MemoryRecord[] = result.memories;

  // Optionally fetch relationships among the selected memories only.
  let relationships: MemoryRelationship[] = [];
  if ((opts.includeRelationships ?? true) && memories.length > 0) {
    relationships = fetchRelationshipsForMemories(memories.map((m) => m.id));
  }

  return { memories, relationships, topic: opts.topic?.trim() ?? "" };
}

/**
 * Fetch all relationships where BOTH the source AND target are in the
 * provided id set.  This keeps the exported graph self-contained.
 */
function fetchRelationshipsForMemories(ids: number[]): MemoryRelationship[] {
  if (ids.length === 0) return [];

  // We use the existing queryMemories + getMemoryDetail approach to stay on
  // the public db interface without touching internal SQL directly.
  const idSet = new Set(ids);
  const relationships: MemoryRelationship[] = [];
  const seen = new Set<number>();

  for (const id of ids) {
    const detail = zikraDb.getMemoryDetail(id);
    if (!detail) continue;
    for (const rel of detail.relationships) {
      if (seen.has(rel.id)) continue;
      // Only include relationships where both sides are in our selected set
      if (idSet.has(rel.source_memory_id) && idSet.has(rel.target_memory_id)) {
        seen.add(rel.id);
        relationships.push(rel);
      }
    }
  }

  return relationships;
}

// ---------------------------------------------------------------------------
// High-level render helper used by the route
// ---------------------------------------------------------------------------

function renderDelivery(
  payload: DeliveryPayload,
  format: ExportFormat
): string {
  switch (format) {
    case "txt":
      return renderPlainText(payload);
    case "json":
      return renderJson(payload);
    case "md":
    default:
      return renderMarkdown(payload);
  }
}

// ---------------------------------------------------------------------------
// Express router
// ---------------------------------------------------------------------------

export function createDeliveryRouter(): Router {
  const router = createRouter();

  /**
   * GET /api/memories/deliver
   *
   * Query parameters (all optional):
   *   topic              – free-text search term for relevance filtering
   *   format             – "md" | "txt" | "json"  (default: "md")
   *   projectId          – numeric project id
   *   folderId           – numeric folder id
   *   category           – memory category string
   *   limit              – max memories to return (1–200, default 50)
   *   includeRelationships – "true" | "false"  (default: true)
   *   download           – "true" to add Content-Disposition: attachment
   */
  router.get("/api/memories/deliver", (req: Request, res: Response) => {
    try {
      const topic = typeof req.query.topic === "string" ? req.query.topic.trim() : "";
      const rawFormat = typeof req.query.format === "string" ? req.query.format : "md";
      const format: ExportFormat =
        rawFormat === "txt" || rawFormat === "json" || rawFormat === "md"
          ? rawFormat
          : "md";

      const projectId =
        typeof req.query.projectId === "string" && /^\d+$/.test(req.query.projectId)
          ? parseInt(req.query.projectId, 10)
          : null;

      const folderId =
        typeof req.query.folderId === "string" && /^\d+$/.test(req.query.folderId)
          ? parseInt(req.query.folderId, 10)
          : null;

      const category =
        typeof req.query.category === "string" && req.query.category.trim()
          ? req.query.category.trim()
          : undefined;

      const rawLimit = parseInt(String(req.query.limit ?? "50"), 10);
      const limit = Number.isFinite(rawLimit) ? rawLimit : 50;

      const includeRelationships = req.query.includeRelationships !== "false";
      const download = req.query.download === "true";

      // Select memories (approved, non-outdated, permission-checked on server)
      const payload = selectDeliveryMemories({
        topic,
        projectId,
        folderId,
        category,
        limit,
        includeRelationships,
      });

      if (payload.memories.length === 0) {
        res.status(204).end();
        return;
      }

      const content = renderDelivery(payload, format);

      // Set appropriate Content-Type
      const extMap: Record<ExportFormat, { mime: string; ext: string }> = {
        md: { mime: "text/markdown; charset=utf-8", ext: "md" },
        txt: { mime: "text/plain; charset=utf-8", ext: "txt" },
        json: { mime: "application/json; charset=utf-8", ext: "json" },
      };
      const { mime, ext } = extMap[format];
      res.setHeader("Content-Type", mime);

      if (download) {
        const safeTopic = topic
          ? `-${topic.slice(0, 30).replace(/[^a-z0-9]/gi, "_")}`
          : "";
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="zikra-memories${safeTopic}.${ext}"`
        );
      }

      res.send(content);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Memory delivery failed.";
      res.status(500).json({ error: message });
    }
  });

  /**
   * POST /api/memories/deliver
   *
   * Accepts the same parameters in the request body (JSON).
   * Useful for programmatic callers (MCP servers, scripts) that prefer POST.
   */
  router.post("/api/memories/deliver", (req: Request, res: Response) => {
    try {
      const body: DeliveryRequest = req.body ?? {};

      const format: ExportFormat =
        body.format === "txt" || body.format === "json" || body.format === "md"
          ? body.format
          : "md";

      const payload = selectDeliveryMemories({
        topic: body.topic,
        projectId: body.projectId ?? null,
        folderId: body.folderId ?? null,
        category: body.category,
        limit: body.limit,
        includeRelationships: body.includeRelationships,
      });

      if (payload.memories.length === 0) {
        res.status(204).end();
        return;
      }

      const content = renderDelivery(payload, format);

      const result: DeliveryResult = {
        format,
        topic: body.topic?.trim() ?? "",
        memoryCount: payload.memories.length,
        content,
      };

      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Memory delivery failed.";
      res.status(500).json({ error: message });
    }
  });

  return router;
}
