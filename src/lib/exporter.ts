/**
 * ZIKRA – Memory Export Engine
 *
 * Pure functions that convert a DeliveryPayload into human-readable or
 * machine-readable text.  No DB calls; no side-effects.
 *
 * Supported formats:
 *   - Markdown (.md)  – readable, structured, great for pasting into an AI prompt
 *   - Plain Text (.txt) – simple paragraph form
 *   - JSON (.json)   – full structured data for programmatic consumers (MCP, scripts)
 */

import type { MemoryRecord, MemoryRelationship } from "../types";

// ---------------------------------------------------------------------------
// Shared types
// ---------------------------------------------------------------------------

export interface DeliveryPayload {
  memories: MemoryRecord[];
  relationships: MemoryRelationship[];
  topic: string;
}

// ---------------------------------------------------------------------------
// Helper utilities
// ---------------------------------------------------------------------------

/** Format an ISO timestamp into a readable date string. */
function fmtDate(ts: string): string {
  if (!ts) return "";
  try {
    const d = new Date(ts.replace(" ", "T"));
    if (isNaN(d.getTime())) return ts;
    return d.toISOString().slice(0, 10); // YYYY-MM-DD
  } catch {
    return ts;
  }
}

/** Group memories by their primary category. */
function groupByCategory(memories: MemoryRecord[]): Map<string, MemoryRecord[]> {
  const map = new Map<string, MemoryRecord[]>();
  for (const m of memories) {
    const cat = m.category || "General Memories";
    const list = map.get(cat) ?? [];
    list.push(m);
    map.set(cat, list);
  }
  return map;
}

// ---------------------------------------------------------------------------
// Markdown renderer
// ---------------------------------------------------------------------------

export function renderMarkdown(payload: DeliveryPayload): string {
  const { memories, relationships, topic } = payload;
  const lines: string[] = [];

  lines.push("# ZIKRA Memory Context");
  lines.push("");

  if (topic) {
    lines.push(`> **Topic:** ${topic}`);
    lines.push("");
  }

  const now = new Date().toISOString().slice(0, 16).replace("T", " ");
  lines.push(
    `> **Generated:** ${now} UTC  |  **Memories:** ${memories.length}  |  **Status:** Approved only`
  );
  lines.push("");
  lines.push("---");
  lines.push("");

  const groups = groupByCategory(memories);

  for (const [category, mems] of groups) {
    lines.push(`## ${category}`);
    lines.push("");

    for (const m of mems) {
      lines.push(`### Memory #${m.id}`);
      lines.push("");
      lines.push(m.content);
      lines.push("");

      const meta: string[] = [];
      if (m.memory_type) meta.push(`**Type:** ${m.memory_type}`);
      if (m.project_name) meta.push(`**Project:** ${m.project_name}`);
      if (m.folder_path) meta.push(`**Folder:** ${m.folder_path}`);
      if (m.tags && m.tags.length > 0) meta.push(`**Tags:** ${m.tags.join(", ")}`);
      if (m.confidence !== undefined) meta.push(`**Confidence:** ${(m.confidence * 100).toFixed(0)}%`);
      if (m.created_at) meta.push(`**Created:** ${fmtDate(m.created_at)}`);

      if (meta.length > 0) {
        lines.push(`_${meta.join("  |  ")}_`);
        lines.push("");
      }
    }
  }

  // Relationships section
  if (relationships.length > 0) {
    lines.push("---");
    lines.push("");
    lines.push("## Memory Relationships");
    lines.push("");
    lines.push("| From | Relationship | To | Reason |");
    lines.push("|------|--------------|----|--------|");
    for (const r of relationships) {
      const reason = (r.reason || "").slice(0, 80).replace(/\|/g, "\\|");
      lines.push(`| #${r.source_memory_id} | \`${r.relationship_type}\` | #${r.target_memory_id} | ${reason} |`);
    }
    lines.push("");
  }

  lines.push("---");
  lines.push("");
  lines.push("*Context exported from [ZIKRA](https://github.com/your-repo/zikra) – Long-Term AI Memory Management Engine*");

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// Plain-text renderer
// ---------------------------------------------------------------------------

export function renderPlainText(payload: DeliveryPayload): string {
  const { memories, relationships, topic } = payload;
  const lines: string[] = [];

  lines.push("ZIKRA MEMORY CONTEXT");
  lines.push("====================");
  lines.push("");

  if (topic) {
    lines.push(`Topic: ${topic}`);
  }

  const now = new Date().toISOString().slice(0, 16).replace("T", " ");
  lines.push(`Generated: ${now} UTC`);
  lines.push(`Memories: ${memories.length}  (Approved, non-outdated)`);
  lines.push("");

  const groups = groupByCategory(memories);

  for (const [category, mems] of groups) {
    lines.push(`--- ${category.toUpperCase()} ---`);
    lines.push("");

    for (const m of mems) {
      lines.push(`[#${m.id}] ${m.content}`);

      const meta: string[] = [];
      if (m.memory_type) meta.push(`type=${m.memory_type}`);
      if (m.project_name) meta.push(`project=${m.project_name}`);
      if (m.folder_path) meta.push(`folder=${m.folder_path}`);
      if (m.tags && m.tags.length > 0) meta.push(`tags=${m.tags.join(",")}`);
      if (m.created_at) meta.push(`created=${fmtDate(m.created_at)}`);

      if (meta.length > 0) {
        lines.push(`  (${meta.join("  |  ")})`);
      }
      lines.push("");
    }
  }

  if (relationships.length > 0) {
    lines.push("--- RELATIONSHIPS ---");
    lines.push("");
    for (const r of relationships) {
      lines.push(
        `  #${r.source_memory_id}  --[${r.relationship_type}]-->  #${r.target_memory_id}`
        + (r.reason ? `  // ${r.reason.slice(0, 100)}` : "")
      );
    }
    lines.push("");
  }

  lines.push("----");
  lines.push("Context exported from ZIKRA – Long-Term AI Memory Management Engine");

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// JSON renderer
// ---------------------------------------------------------------------------

export interface JsonDeliveryOutput {
  zikra_version: "1.0";
  generated_at: string;
  topic: string;
  memory_count: number;
  memories: Array<{
    id: number;
    content: string;
    category: string;
    memory_type: string;
    project_name: string | null;
    folder_path: string | null;
    tags: string[];
    confidence: number;
    created_at: string;
    updated_at: string;
  }>;
  relationships: Array<{
    id: number;
    source_memory_id: number;
    target_memory_id: number;
    relationship_type: string;
    confidence: number;
    reason: string;
  }>;
}

export function renderJson(payload: DeliveryPayload): string {
  const { memories, relationships, topic } = payload;

  const output: JsonDeliveryOutput = {
    zikra_version: "1.0",
    generated_at: new Date().toISOString(),
    topic,
    memory_count: memories.length,
    memories: memories.map((m) => ({
      id: m.id,
      content: m.content,
      category: m.category,
      memory_type: m.memory_type,
      project_name: m.project_name ?? null,
      folder_path: m.folder_path ?? null,
      tags: m.tags ?? [],
      confidence: m.confidence,
      created_at: m.created_at,
      updated_at: m.updated_at,
    })),
    relationships: relationships.map((r) => ({
      id: r.id,
      source_memory_id: r.source_memory_id,
      target_memory_id: r.target_memory_id,
      relationship_type: r.relationship_type,
      confidence: r.confidence,
      reason: r.reason,
    })),
  };

  return JSON.stringify(output, null, 2);
}
