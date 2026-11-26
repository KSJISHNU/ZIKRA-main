import type { MemoryRecord, MemoryStatus } from "../types";

const MEMORIES_STORAGE_KEY = "zikra_memories_v1";
const NEXT_ID_STORAGE_KEY = "zikra_memories_next_id_v1";

function formatTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export class MemoryDatabase {
  private memoryFallback: MemoryRecord[] = [];
  private nextIdFallback = 1;

  private readAll(): MemoryRecord[] {
    try {
      const raw = window.localStorage.getItem(MEMORIES_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return this.memoryFallback;
    }
  }

  private writeAll(rows: MemoryRecord[]): void {
    this.memoryFallback = rows;
    try {
      window.localStorage.setItem(MEMORIES_STORAGE_KEY, JSON.stringify(rows));
    } catch {
      // In-memory fallback already updated
    }
  }

  private allocateId(existing: MemoryRecord[]): number {
    const maxExisting = existing.reduce((max, item) => Math.max(max, item.id), 0);
    let nextId = Math.max(maxExisting + 1, this.nextIdFallback);
    try {
      const stored = Number(window.localStorage.getItem(NEXT_ID_STORAGE_KEY) || "1");
      if (Number.isFinite(stored) && stored > nextId) {
        nextId = stored;
      }
      window.localStorage.setItem(NEXT_ID_STORAGE_KEY, String(nextId + 1));
    } catch {
      // Ignore storage write errors
    }
    this.nextIdFallback = nextId + 1;
    return nextId;
  }

  addMemory(
    content: string,
    category: string,
    source: string,
    status: MemoryStatus = "Pending",
    keywords = ""
  ): number {
    const rows = this.readAll();
    const id = this.allocateId(rows);
    const now = formatTimestamp();
    const record: MemoryRecord = {
      id,
      content,
      category: category || "General",
      memory_type: "fact",
      project_id: null,
      folder_id: null,
      source: source || "",
      source_id: null,
      status,
      confidence: 0.8,
      reason: "",
      is_outdated: 0,
      created_at: now,
      updated_at: now,
      keywords: keywords || "",
    };
    this.writeAll([record, ...rows]);
    return id;
  }

  allMemories(status: MemoryStatus | null = null): MemoryRecord[] {
    const rows = this.readAll().slice().sort((a, b) => b.id - a.id);
    if (status) {
      return rows.filter((row) => row.status === status);
    }
    return rows;
  }

  updateStatus(memoryId: number, status: MemoryStatus): void {
    const rows = this.readAll().map((row) =>
      row.id === memoryId ? { ...row, status } : row
    );
    this.writeAll(rows);
  }

  deleteMemory(memoryId: number): void {
    const rows = this.readAll().filter((row) => row.id !== memoryId);
    this.writeAll(rows);
  }

  updateMemory(memoryId: number, content: string, category: string): void {
    const rows = this.readAll().map((row) =>
      row.id === memoryId ? { ...row, content, category } : row
    );
    this.writeAll(rows);
  }

  counts(): { total: number; approved: number; pending: number } {
    const rows = this.readAll();
    const total = rows.length;
    const approved = rows.filter((r) => r.status === "Approved").length;
    const pending = rows.filter((r) => r.status === "Pending").length;
    return { total, approved, pending };
  }
}

export const memoryDb = new MemoryDatabase();
