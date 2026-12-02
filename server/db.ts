import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type {
  FolderRecord,
  GraphEdge,
  GraphNode,
  GraphPayload,
  MemoryDetailPayload,
  MemoryRecord,
  MemoryRelationship,
  MemoryStatus,
  MemoryVersionRecord,
  OverviewStats,
  PreferenceCategory,
  PreferenceConfirmationStatus,
  PreferenceRecord,
  ProjectRecord,
  RelationshipType,
  SearchResult,
  SmartSearchResponse,
  SourceRecord,
} from "../src/types.ts";

const DB_DIR = path.resolve(process.cwd(), "data");
const DB_PATH = path.join(DB_DIR, "zikra.db");

const DEFAULT_ROOT_FOLDERS: Array<{ name: string; description: string }> = [
  { name: "Projects", description: "Project overviews, architectures, features, and progress" },
  { name: "Personal Profile", description: "User background, role, and profile details" },
  { name: "Preferences", description: "Workflow, communication, and tooling preferences" },
  { name: "Knowledge", description: "Domain knowledge, concepts, and reference notes" },
  { name: "Technical Information", description: "Technical specifications, APIs, and stack details" },
  { name: "Decisions", description: "Key architecture and project decisions" },
  { name: "Important Context", description: "Constraints, goals, and key background context" },
  { name: "General Memories", description: "Miscellaneous uncategorized memories" },
];

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "have", "has",
  "are", "was", "were", "will", "would", "could", "should", "about",
  "into", "your", "you", "our", "their", "there", "then", "than",
  "but", "not", "can", "using", "use", "used", "also", "just", "like",
  "a", "an", "to", "of", "in", "on", "at", "is", "it", "i", "my", "we",
  "what", "which", "who", "show", "everything", "related", "did", "make",
]);

export function tokenizeWords(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-zA-Z0-9_+#.-]{2,}/g) ?? [];
  return matches.filter((w) => !STOPWORDS.has(w));
}

export function formatTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

function toPlain<T>(row: unknown): T {
  return { ...(row as Record<string, unknown>) } as T;
}

function toPlainArray<T>(rows: unknown[]): T[] {
  return rows.map((r) => toPlain<T>(r));
}

export const VALID_RELATIONSHIP_TYPES = new Set<RelationshipType>([
  "BELONGS_TO",
  "RELATED_TO",
  "DEPENDS_ON",
  "SUPPORTS",
  "REPLACES",
  "CONTRADICTS",
  "DERIVED_FROM",
]);

export const VALID_PREFERENCE_CATEGORIES = new Set<PreferenceCategory>([
  "Communication Preferences",
  "Learning Preferences",
  "Programming Preferences",
  "Development Preferences",
  "Technology Preferences",
  "Project Preferences",
  "General Preferences",
]);

class ZikraSqliteDatabase {
  private db: DatabaseSync;
  private txDepth = 0;

  constructor(dbPath = DB_PATH) {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec("PRAGMA journal_mode = WAL;");
    this.db.exec("PRAGMA foreign_keys = ON;");
    this.migrate();
  }

  withTransaction<T>(fn: () => T): T {
    const depth = this.txDepth;
    const isOuter = depth === 0;
    const spName = `zikra_sp_${depth}`;
    if (isOuter) {
      this.db.exec("BEGIN IMMEDIATE;");
    } else {
      this.db.exec(`SAVEPOINT ${spName};`);
    }
    this.txDepth += 1;
    try {
      const result = fn();
      if (isOuter) {
        this.db.exec("COMMIT;");
      } else {
        this.db.exec(`RELEASE SAVEPOINT ${spName};`);
      }
      return result;
    } catch (err) {
      try {
        if (isOuter) {
          this.db.exec("ROLLBACK;");
        } else {
          this.db.exec(`ROLLBACK TO SAVEPOINT ${spName}; RELEASE SAVEPOINT ${spName};`);
        }
      } catch {
        // Ignore rollback failure
      }
      throw err;
    } finally {
      this.txDepth = Math.max(0, this.txDepth - 1);
    }
  }

  private getTableColumns(table: string): Set<string> {
    const rows = this.db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    return new Set(rows.map((r) => String(r.name)));
  }

  private migrate(): void {
    this.withTransaction(() => {
      this.db.exec(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          version INTEGER PRIMARY KEY,
          name TEXT NOT NULL,
          applied_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS sources (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          source_type TEXT NOT NULL DEFAULT 'file',
          url TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS projects (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL UNIQUE COLLATE NOCASE,
          description TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'Active',
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS folders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          parent_id INTEGER REFERENCES folders(id) ON DELETE CASCADE,
          project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
          description TEXT NOT NULL DEFAULT '',
          is_system INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS memories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          content TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'General Memories',
          source TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'Pending',
          created_at TEXT NOT NULL,
          keywords TEXT NOT NULL DEFAULT ''
        );
      `);

      // Extend legacy memories table safely without dropping or losing rows/IDs
      const memCols = this.getTableColumns("memories");
      const extensions: Array<[string, string]> = [
        ["memory_type", "ALTER TABLE memories ADD COLUMN memory_type TEXT NOT NULL DEFAULT 'fact'"],
        ["project_id", "ALTER TABLE memories ADD COLUMN project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL"],
        ["folder_id", "ALTER TABLE memories ADD COLUMN folder_id INTEGER REFERENCES folders(id) ON DELETE SET NULL"],
        ["source_id", "ALTER TABLE memories ADD COLUMN source_id INTEGER REFERENCES sources(id) ON DELETE SET NULL"],
        ["confidence", "ALTER TABLE memories ADD COLUMN confidence REAL NOT NULL DEFAULT 0.8"],
        ["reason", "ALTER TABLE memories ADD COLUMN reason TEXT NOT NULL DEFAULT ''"],
        ["is_outdated", "ALTER TABLE memories ADD COLUMN is_outdated INTEGER NOT NULL DEFAULT 0"],
        ["updated_at", "ALTER TABLE memories ADD COLUMN updated_at TEXT NOT NULL DEFAULT ''"],
      ];
      for (const [col, sql] of extensions) {
        if (!memCols.has(col)) {
          this.db.exec(sql);
        }
      }

      this.db.exec(`
        CREATE TABLE IF NOT EXISTS memory_folders (
          memory_id INTEGER NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
          folder_id INTEGER NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
          is_primary INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          PRIMARY KEY (memory_id, folder_id)
        );

        CREATE TABLE IF NOT EXISTS memory_tags (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          memory_id INTEGER NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
          tag TEXT NOT NULL COLLATE NOCASE,
          UNIQUE(memory_id, tag)
        );

        CREATE TABLE IF NOT EXISTS memory_relationships (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          source_memory_id INTEGER NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
          target_memory_id INTEGER NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
          relationship_type TEXT NOT NULL,
          confidence REAL NOT NULL DEFAULT 0.8,
          reason TEXT NOT NULL DEFAULT '',
          created_by TEXT NOT NULL DEFAULT 'ai',
          created_at TEXT NOT NULL,
          UNIQUE(source_memory_id, target_memory_id, relationship_type)
        );

        CREATE TABLE IF NOT EXISTS memory_versions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          memory_id INTEGER NOT NULL REFERENCES memories(id) ON DELETE CASCADE,
          version_number INTEGER NOT NULL,
          content TEXT NOT NULL,
          category TEXT NOT NULL,
          memory_type TEXT NOT NULL DEFAULT 'fact',
          status TEXT NOT NULL,
          change_summary TEXT NOT NULL DEFAULT '',
          changed_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS preferences (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          statement TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'General Preferences',
          confidence REAL NOT NULL DEFAULT 0.6,
          source_id INTEGER REFERENCES sources(id) ON DELETE SET NULL,
          source_label TEXT NOT NULL DEFAULT '',
          first_identified_at TEXT NOT NULL,
          last_observed_at TEXT NOT NULL,
          evidence_count INTEGER NOT NULL DEFAULT 1,
          confirmation_status TEXT NOT NULL DEFAULT 'Suggested',
          status TEXT NOT NULL DEFAULT 'Active',
          contradiction_note TEXT NOT NULL DEFAULT '',
          updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_memories_status ON memories(status);
        CREATE INDEX IF NOT EXISTS idx_memories_category ON memories(category);
        CREATE INDEX IF NOT EXISTS idx_memories_project ON memories(project_id);
        CREATE INDEX IF NOT EXISTS idx_memories_folder ON memories(folder_id);
        CREATE INDEX IF NOT EXISTS idx_memories_outdated ON memories(is_outdated);
        CREATE INDEX IF NOT EXISTS idx_folders_parent ON folders(parent_id);
        CREATE INDEX IF NOT EXISTS idx_folders_project ON folders(project_id);
        CREATE INDEX IF NOT EXISTS idx_rel_source ON memory_relationships(source_memory_id);
        CREATE INDEX IF NOT EXISTS idx_rel_target ON memory_relationships(target_memory_id);
        CREATE INDEX IF NOT EXISTS idx_rel_type ON memory_relationships(relationship_type);
        CREATE INDEX IF NOT EXISTS idx_versions_memory ON memory_versions(memory_id);
        CREATE INDEX IF NOT EXISTS idx_preferences_cat ON preferences(category);
        CREATE INDEX IF NOT EXISTS idx_preferences_conf_status ON preferences(confirmation_status);
        CREATE INDEX IF NOT EXISTS idx_tags_tag ON memory_tags(tag);
      `);

      // Seed default top-level folders if folders table is empty
      const folderCount = (
        this.db.prepare("SELECT COUNT(*) AS cnt FROM folders").get() as { cnt: number }
      ).cnt;
      if (folderCount === 0) {
        const now = formatTimestamp();
        const insertFolder = this.db.prepare(
          "INSERT INTO folders (name, parent_id, project_id, description, is_system, created_at, updated_at) VALUES (?, NULL, NULL, ?, 1, ?, ?)"
        );
        for (const f of DEFAULT_ROOT_FOLDERS) {
          insertFolder.run(f.name, f.description, now, now);
        }
      }

      // Backfill updated_at and folder links for any pre-existing memories
      this.db.exec(`
        UPDATE memories SET updated_at = created_at WHERE updated_at = '' OR updated_at IS NULL;
      `);

      const unlinked = toPlainArray<MemoryRecord>(
        this.db.prepare("SELECT * FROM memories WHERE folder_id IS NULL").all()
      );
      if (unlinked.length > 0) {
        for (const mem of unlinked) {
          const folder = this.mapCategoryToFolder(mem.category);
          if (folder) {
            this.db.prepare("UPDATE memories SET folder_id = ? WHERE id = ?").run(folder.id, mem.id);
            this.db
              .prepare(
                "INSERT OR IGNORE INTO memory_folders (memory_id, folder_id, is_primary, created_at) VALUES (?, ?, 1, ?)"
              )
              .run(mem.id, folder.id, mem.created_at || formatTimestamp());
          }
          const verCount = (
            this.db
              .prepare("SELECT COUNT(*) AS cnt FROM memory_versions WHERE memory_id = ?")
              .get(mem.id) as { cnt: number }
          ).cnt;
          if (verCount === 0) {
            this.db
              .prepare(
                "INSERT INTO memory_versions (memory_id, version_number, content, category, memory_type, status, change_summary, changed_at) VALUES (?, 1, ?, ?, ?, ?, 'Initial migrated record', ?)"
              )
              .run(
                mem.id,
                mem.content,
                mem.category,
                mem.memory_type || "fact",
                mem.status,
                mem.created_at || formatTimestamp()
              );
          }
        }
      }

      const migCount = (
        this.db
          .prepare("SELECT COUNT(*) AS cnt FROM schema_migrations WHERE version = 2")
          .get() as { cnt: number }
      ).cnt;
      if (migCount === 0) {
        this.db
          .prepare("INSERT INTO schema_migrations (version, name, applied_at) VALUES (2, 'organized_relational_memory_v2', ?)")
          .run(formatTimestamp());
      }
    });
  }

  private mapCategoryToFolder(category: string): FolderRecord | null {
    const normalized = (category || "").trim().toLowerCase();
    let targetName = "General Memories";
    if (normalized.includes("project")) targetName = "Projects";
    else if (normalized.includes("personal")) targetName = "Personal Profile";
    else if (normalized.includes("prefer")) targetName = "Preferences";
    else if (normalized.includes("technical")) targetName = "Technical Information";
    else if (normalized.includes("decision")) targetName = "Decisions";
    else if (normalized.includes("context")) targetName = "Important Context";
    else if (normalized.includes("knowledge")) targetName = "Knowledge";

    const row = this.db
      .prepare("SELECT * FROM folders WHERE parent_id IS NULL AND LOWER(name) = LOWER(?) LIMIT 1")
      .get(targetName);
    return row ? toPlain<FolderRecord>(row) : null;
  }

  // ---------- Overview & Stats ----------
  getOverviewStats(): OverviewStats {
    const total = (this.db.prepare("SELECT COUNT(*) AS c FROM memories").get() as { c: number }).c;
    const approved = (
      this.db.prepare("SELECT COUNT(*) AS c FROM memories WHERE status = 'Approved'").get() as { c: number }
    ).c;
    const pending = (
      this.db.prepare("SELECT COUNT(*) AS c FROM memories WHERE status = 'Pending'").get() as { c: number }
    ).c;
    const projects = (this.db.prepare("SELECT COUNT(*) AS c FROM projects").get() as { c: number }).c;
    const folders = (this.db.prepare("SELECT COUNT(*) AS c FROM folders").get() as { c: number }).c;
    const relationships = (
      this.db.prepare("SELECT COUNT(*) AS c FROM memory_relationships").get() as { c: number }
    ).c;
    const preferences = (
      this.db.prepare("SELECT COUNT(*) AS c FROM preferences").get() as { c: number }
    ).c;
    const confirmed_preferences = (
      this.db
        .prepare("SELECT COUNT(*) AS c FROM preferences WHERE confirmation_status = 'Confirmed'")
        .get() as { c: number }
    ).c;

    return {
      total,
      approved,
      pending,
      projects,
      folders,
      relationships,
      preferences,
      confirmed_preferences,
    };
  }

  getDashboardTelemetry(days = 7): {
    series: Array<{ date: string; label: string; count: number }>;
    recentActivity: Array<{
      id: string;
      kind: "memory" | "version" | "source" | "relationship";
      title: string;
      timestamp: string;
      memory_id?: number;
    }>;
    recentMemories: MemoryRecord[];
  } {
    const safeDays = Math.max(7, Math.min(30, days));
    const dayCounts = new Map<string, number>();
    const rows = this.db
      .prepare(
        `SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS c
         FROM memories
         WHERE date(created_at) >= date('now', ?)
         GROUP BY day`
      )
      .all(`-${safeDays - 1} days`) as Array<{ day: string; c: number }>;

    for (const r of rows) {
      if (r.day) dayCounts.set(r.day, r.c);
    }

    const series: Array<{ date: string; label: string; count: number }> = [];
    const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const now = new Date();
    for (let i = safeDays - 1; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const iso = d.toISOString().slice(0, 10);
      const label =
        safeDays <= 7
          ? dayNames[d.getDay()]
          : `${d.getMonth() + 1}/${d.getDate()}`;
      series.push({
        date: iso,
        label,
        count: dayCounts.get(iso) ?? 0,
      });
    }

    const recentVersions = this.db
      .prepare(
        `SELECT v.id, v.memory_id, v.change_summary, v.changed_at
         FROM memory_versions v
         ORDER BY v.id DESC LIMIT 6`
      )
      .all() as Array<{ id: number; memory_id: number; change_summary: string; changed_at: string }>;

    const recentSources = this.db
      .prepare(
        `SELECT id, name, created_at FROM sources ORDER BY id DESC LIMIT 4`
      )
      .all() as Array<{ id: number; name: string; created_at: string }>;

    const recentRels = this.db
      .prepare(
        `SELECT id, source_memory_id, relationship_type, created_at
         FROM memory_relationships ORDER BY id DESC LIMIT 4`
      )
      .all() as Array<{ id: number; source_memory_id: number; relationship_type: string; created_at: string }>;

    const recentActivity = [
      ...recentVersions.map((v) => ({
        id: `v-${v.id}`,
        kind: "version" as const,
        title: v.change_summary || `Memory #${v.memory_id} updated`,
        timestamp: v.changed_at,
        memory_id: v.memory_id,
      })),
      ...recentSources.map((s) => ({
        id: `s-${s.id}`,
        kind: "source" as const,
        title: `Imported: ${s.name}`,
        timestamp: s.created_at,
      })),
      ...recentRels.map((r) => ({
        id: `r-${r.id}`,
        kind: "relationship" as const,
        title: `Linked #${r.source_memory_id} (${r.relationship_type})`,
        timestamp: r.created_at,
        memory_id: r.source_memory_id,
      })),
    ]
      .sort((a, b) => (b.timestamp || "").localeCompare(a.timestamp || ""))
      .slice(0, 6);

    const recentMemories = this.queryMemories({ limit: 5, offset: 0 }).memories;

    return { series, recentActivity, recentMemories };
  }

  // ---------- Sources ----------
  createOrGetSource(name: string, sourceType: string, url = ""): SourceRecord {
    const cleanName = (name || "Manual input").trim();
    const cleanUrl = (url || "").trim();
    const existing = cleanUrl
      ? this.db
          .prepare("SELECT * FROM sources WHERE url = ? ORDER BY id DESC LIMIT 1")
          .get(cleanUrl)
      : this.db
          .prepare("SELECT * FROM sources WHERE name = ? AND source_type = ? ORDER BY id DESC LIMIT 1")
          .get(cleanName, sourceType);
    if (existing) {
      return toPlain<SourceRecord>(existing);
    }
    const now = formatTimestamp();
    const info = this.db
      .prepare("INSERT INTO sources (name, source_type, url, created_at) VALUES (?, ?, ?, ?)")
      .run(cleanName, sourceType, cleanUrl, now);
    return toPlain<SourceRecord>(
      this.db.prepare("SELECT * FROM sources WHERE id = ?").get(Number(info.lastInsertRowid))
    );
  }

  listSources(limit = 50): SourceRecord[] {
    return toPlainArray<SourceRecord>(
      this.db
        .prepare(
          `SELECT s.*, COUNT(m.id) AS memory_count
           FROM sources s
           LEFT JOIN memories m ON m.source_id = s.id
           GROUP BY s.id
           ORDER BY s.id DESC
           LIMIT ?`
        )
        .all(limit)
    );
  }

  // ---------- Projects ----------
  listProjects(): ProjectRecord[] {
    return toPlainArray<ProjectRecord>(
      this.db
        .prepare(
          `SELECT p.*, COUNT(m.id) AS memory_count
           FROM projects p
           LEFT JOIN memories m ON m.project_id = p.id
           GROUP BY p.id
           ORDER BY LOWER(p.name) ASC`
        )
        .all()
    );
  }

  ensureProject(name: string, description = ""): ProjectRecord {
    const clean = name.trim();
    const existing = this.db
      .prepare("SELECT * FROM projects WHERE LOWER(name) = LOWER(?) LIMIT 1")
      .get(clean);
    if (existing) return toPlain<ProjectRecord>(existing);
    const now = formatTimestamp();
    const info = this.db
      .prepare(
        "INSERT INTO projects (name, description, status, created_at, updated_at) VALUES (?, ?, 'Active', ?, ?)"
      )
      .run(clean, description.trim(), now, now);
    return toPlain<ProjectRecord>(
      this.db.prepare("SELECT * FROM projects WHERE id = ?").get(Number(info.lastInsertRowid))
    );
  }

  updateProject(id: number, name: string, description: string, status: string): ProjectRecord | null {
    const now = formatTimestamp();
    this.db
      .prepare("UPDATE projects SET name = ?, description = ?, status = ?, updated_at = ? WHERE id = ?")
      .run(name.trim(), description.trim(), status.trim() || "Active", now, id);
    const row = this.db.prepare("SELECT * FROM projects WHERE id = ?").get(id);
    return row ? toPlain<ProjectRecord>(row) : null;
  }

  deleteProject(id: number): void {
    this.db.prepare("DELETE FROM projects WHERE id = ?").run(id);
  }

  // ---------- Folders (Dynamic Tree) ----------
  listFoldersFlat(): FolderRecord[] {
    const rows = toPlainArray<FolderRecord>(
      this.db
        .prepare(
          `SELECT f.*,
                  (SELECT COUNT(DISTINCT mf.memory_id)
                   FROM memory_folders mf
                   WHERE mf.folder_id = f.id) AS memory_count
           FROM folders f
           ORDER BY f.is_system DESC, LOWER(f.name) ASC`
        )
        .all()
    );

    const byId = new Map<number, FolderRecord>();
    for (const r of rows) {
      byId.set(r.id, r);
    }

    const computePath = (folder: FolderRecord): string => {
      const parts: string[] = [folder.name];
      let curParent = folder.parent_id;
      let guard = 0;
      while (curParent !== null && guard < 12) {
        const parent = byId.get(curParent);
        if (!parent) break;
        parts.unshift(parent.name);
        curParent = parent.parent_id;
        guard += 1;
      }
      return parts.join("/");
    };

    return rows.map((f) => ({
      ...f,
      path: computePath(f),
    }));
  }

  ensureFolderPath(folderPath: string, projectId: number | null = null): FolderRecord {
    const segments = folderPath
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean);
    if (segments.length === 0) {
      const fallback = this.mapCategoryToFolder("General Memories");
      if (fallback) return fallback;
    }

    let parentId: number | null = null;
    let currentFolder: FolderRecord | null = null;
    const now = formatTimestamp();

    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i];
      const existing: unknown =
        parentId === null
          ? this.db
              .prepare("SELECT * FROM folders WHERE parent_id IS NULL AND LOWER(name) = LOWER(?) LIMIT 1")
              .get(seg)
          : this.db
              .prepare("SELECT * FROM folders WHERE parent_id = ? AND LOWER(name) = LOWER(?) LIMIT 1")
              .get(parentId, seg);

      if (existing) {
        currentFolder = toPlain<FolderRecord>(existing);
        parentId = currentFolder.id;
      } else {
        const assignProjectId = i >= 1 ? projectId : null;
        const info: { lastInsertRowid: number | bigint } = this.db
          .prepare(
            "INSERT INTO folders (name, parent_id, project_id, description, is_system, created_at, updated_at) VALUES (?, ?, ?, '', 0, ?, ?)"
          )
          .run(seg, parentId, assignProjectId, now, now);
        currentFolder = toPlain<FolderRecord>(
          this.db.prepare("SELECT * FROM folders WHERE id = ?").get(Number(info.lastInsertRowid))
        );
        parentId = currentFolder.id;
      }
    }

    if (!currentFolder) {
      throw new Error("Could not resolve folder path.");
    }
    return currentFolder;
  }

  createFolder(
    name: string,
    parentId: number | null = null,
    projectId: number | null = null,
    description = ""
  ): FolderRecord {
    const clean = name.trim();
    if (!clean) throw new Error("Folder name is required.");

    const existing =
      parentId === null
        ? this.db
            .prepare("SELECT * FROM folders WHERE parent_id IS NULL AND LOWER(name) = LOWER(?) LIMIT 1")
            .get(clean)
        : this.db
            .prepare("SELECT * FROM folders WHERE parent_id = ? AND LOWER(name) = LOWER(?) LIMIT 1")
            .get(parentId, clean);
    if (existing) {
      throw new Error(`Folder '${clean}' already exists in this location.`);
    }

    const now = formatTimestamp();
    const info = this.db
      .prepare(
        "INSERT INTO folders (name, parent_id, project_id, description, is_system, created_at, updated_at) VALUES (?, ?, ?, ?, 0, ?, ?)"
      )
      .run(clean, parentId, projectId, description.trim(), now, now);
    return toPlain<FolderRecord>(
      this.db.prepare("SELECT * FROM folders WHERE id = ?").get(Number(info.lastInsertRowid))
    );
  }

  updateFolder(
    id: number,
    name: string,
    parentId: number | null,
    description: string,
    projectId: number | null = null
  ): FolderRecord | null {
    const clean = name.trim();
    if (!clean) throw new Error("Folder name is required.");
    if (parentId === id) throw new Error("A folder cannot be its own parent.");

    // Prevent circular hierarchy
    let checkId = parentId;
    let guard = 0;
    while (checkId !== null && guard < 20) {
      if (checkId === id) {
        throw new Error("Cannot move a folder inside its own subfolder.");
      }
      const row = this.db
        .prepare("SELECT parent_id FROM folders WHERE id = ?")
        .get(checkId) as { parent_id: number | null } | undefined;
      checkId = row ? row.parent_id : null;
      guard += 1;
    }

    const now = formatTimestamp();
    this.db
      .prepare(
        "UPDATE folders SET name = ?, parent_id = ?, project_id = ?, description = ?, updated_at = ? WHERE id = ?"
      )
      .run(clean, parentId, projectId, description.trim(), now, id);
    const updated = this.db.prepare("SELECT * FROM folders WHERE id = ?").get(id);
    return updated ? toPlain<FolderRecord>(updated) : null;
  }

  deleteFolder(id: number): void {
    this.withTransaction(() => {
      const folder = this.db.prepare("SELECT * FROM folders WHERE id = ?").get(id);
      if (!folder) return;
      this.db.prepare("UPDATE memories SET folder_id = NULL WHERE folder_id = ?").run(id);
      this.db.prepare("DELETE FROM folders WHERE id = ?").run(id);
    });
  }

  private getDescendantFolderIds(rootFolderId: number): number[] {
    const all = toPlainArray<{ id: number; parent_id: number | null }>(
      this.db.prepare("SELECT id, parent_id FROM folders").all()
    );
    const byParent = new Map<number, number[]>();
    for (const f of all) {
      if (f.parent_id !== null) {
        const list = byParent.get(f.parent_id) || [];
        list.push(f.id);
        byParent.set(f.parent_id, list);
      }
    }
    const result: number[] = [];
    const queue = [rootFolderId];
    const seen = new Set<number>();
    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (seen.has(cur)) continue;
      seen.add(cur);
      result.push(cur);
      for (const child of byParent.get(cur) || []) {
        queue.push(child);
      }
    }
    return result;
  }

  // ---------- Memories ----------
  private hydrateMemories(rows: MemoryRecord[]): MemoryRecord[] {
    if (rows.length === 0) return [];
    const foldersFlat = this.listFoldersFlat();
    const folderMap = new Map(foldersFlat.map((f) => [f.id, f]));

    const ids = rows.map((r) => r.id);
    const placeholders = ids.map(() => "?").join(",");

    const mfRows = toPlainArray<{ memory_id: number; folder_id: number }>(
      this.db
        .prepare(`SELECT memory_id, folder_id FROM memory_folders WHERE memory_id IN (${placeholders})`)
        .all(...ids)
    );
    const foldersByMemory = new Map<number, Array<{ id: number; name: string; path: string }>>();
    for (const mf of mfRows) {
      const folder = folderMap.get(mf.folder_id);
      if (!folder) continue;
      const arr = foldersByMemory.get(mf.memory_id) || [];
      arr.push({ id: folder.id, name: folder.name, path: folder.path || folder.name });
      foldersByMemory.set(mf.memory_id, arr);
    }

    const tagRows = toPlainArray<{ memory_id: number; tag: string }>(
      this.db
        .prepare(`SELECT memory_id, tag FROM memory_tags WHERE memory_id IN (${placeholders})`)
        .all(...ids)
    );
    const tagsByMemory = new Map<number, string[]>();
    for (const tr of tagRows) {
      const arr = tagsByMemory.get(tr.memory_id) || [];
      arr.push(tr.tag);
      tagsByMemory.set(tr.memory_id, arr);
    }

    return rows.map((row) => {
      const primaryFolder = row.folder_id ? folderMap.get(row.folder_id) : undefined;
      return {
        ...row,
        folder_path: primaryFolder?.path || primaryFolder?.name || null,
        folders: foldersByMemory.get(row.id) || [],
        tags: tagsByMemory.get(row.id) || [],
      };
    });
  }

  queryMemories(opts: {
    status?: MemoryStatus | null;
    folderId?: number | "unfiled" | null;
    projectId?: number | null;
    category?: string | null;
    includeOutdated?: boolean;
    q?: string | null;
    limit?: number;
    offset?: number;
  } = {}): { memories: MemoryRecord[]; total: number } {
    const where: string[] = [];
    const params: Array<string | number> = [];

    if (opts.status) {
      where.push("m.status = ?");
      params.push(opts.status);
    }
    if (opts.projectId) {
      where.push("m.project_id = ?");
      params.push(opts.projectId);
    }
    if (opts.category && opts.category !== "All") {
      where.push("LOWER(m.category) = LOWER(?)");
      params.push(opts.category);
    }
    if (opts.includeOutdated === false) {
      where.push("m.is_outdated = 0");
    }
    if (opts.folderId === "unfiled") {
      where.push(
        "m.folder_id IS NULL AND NOT EXISTS (SELECT 1 FROM memory_folders mf WHERE mf.memory_id = m.id)"
      );
    } else if (typeof opts.folderId === "number") {
      const folderIds = this.getDescendantFolderIds(opts.folderId);
      const ph = folderIds.map(() => "?").join(",");
      where.push(
        `(m.folder_id IN (${ph}) OR EXISTS (SELECT 1 FROM memory_folders mf WHERE mf.memory_id = m.id AND mf.folder_id IN (${ph})))`
      );
      params.push(...folderIds, ...folderIds);
    }
    if (opts.q && opts.q.trim()) {
      const like = `%${opts.q.trim()}%`;
      where.push(
        "(m.content LIKE ? OR m.keywords LIKE ? OR m.category LIKE ? OR EXISTS (SELECT 1 FROM memory_tags mt WHERE mt.memory_id = m.id AND mt.tag LIKE ?))"
      );
      params.push(like, like, like, like);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const total = (
      this.db
        .prepare(`SELECT COUNT(*) AS cnt FROM memories m ${whereClause}`)
        .get(...params) as { cnt: number }
    ).cnt;

    const limit = Math.max(1, Math.min(200, opts.limit ?? 100));
    const offset = Math.max(0, opts.offset ?? 0);

    const rows = toPlainArray<MemoryRecord>(
      this.db
        .prepare(
          `SELECT m.*, p.name AS project_name
           FROM memories m
           LEFT JOIN projects p ON p.id = m.project_id
           ${whereClause}
           ORDER BY m.id DESC
           LIMIT ? OFFSET ?`
        )
        .all(...params, limit, offset)
    );

    return {
      memories: this.hydrateMemories(rows),
      total,
    };
  }

  getMemoryById(id: number): MemoryRecord | null {
    const row = this.db
      .prepare(
        `SELECT m.*, p.name AS project_name
         FROM memories m
         LEFT JOIN projects p ON p.id = m.project_id
         WHERE m.id = ?`
      )
      .get(id);
    if (!row) return null;
    return this.hydrateMemories([toPlain<MemoryRecord>(row)])[0];
  }

  getMemoryDetail(id: number): MemoryDetailPayload | null {
    const memory = this.getMemoryById(id);
    if (!memory) return null;

    const relationships = toPlainArray<MemoryRelationship>(
      this.db
        .prepare(
          `SELECT r.*,
                  ms.content AS source_content, ms.category AS source_category, ps.name AS source_project_name,
                  mt.content AS target_content, mt.category AS target_category, pt.name AS target_project_name
           FROM memory_relationships r
           JOIN memories ms ON ms.id = r.source_memory_id
           JOIN memories mt ON mt.id = r.target_memory_id
           LEFT JOIN projects ps ON ps.id = ms.project_id
           LEFT JOIN projects pt ON pt.id = mt.project_id
           WHERE r.source_memory_id = ? OR r.target_memory_id = ?
           ORDER BY r.id DESC`
        )
        .all(id, id)
    );

    const versions = toPlainArray<MemoryVersionRecord>(
      this.db
        .prepare("SELECT * FROM memory_versions WHERE memory_id = ? ORDER BY version_number DESC, id DESC")
        .all(id)
    );

    return { memory, relationships, versions };
  }

  addMemory(input: {
    id?: number;
    content: string;
    category?: string;
    memory_type?: string;
    project_id?: number | null;
    folder_id?: number | null;
    folder_ids?: number[];
    source?: string;
    source_id?: number | null;
    status?: MemoryStatus;
    confidence?: number;
    reason?: string;
    keywords?: string;
    tags?: string[];
    created_at?: string;
    change_summary?: string;
  }): MemoryRecord {
    return this.withTransaction(() => {
      const now = input.created_at || formatTimestamp();
      const category = (input.category || "General Memories").trim();
      const memoryType = (input.memory_type || "fact").trim();
      const status: MemoryStatus = input.status === "Approved" ? "Approved" : "Pending";
      const confidence =
        typeof input.confidence === "number" && Number.isFinite(input.confidence)
          ? Math.max(0, Math.min(1, input.confidence))
          : 0.8;

      let primaryFolderId = input.folder_id ?? null;
      if (primaryFolderId === null) {
        const mapped = this.mapCategoryToFolder(category);
        primaryFolderId = mapped?.id ?? null;
      }

      let insertedId: number;
      if (typeof input.id === "number" && Number.isInteger(input.id) && input.id > 0) {
        const exists = this.db.prepare("SELECT id FROM memories WHERE id = ?").get(input.id);
        if (!exists) {
          this.db
            .prepare(
              `INSERT INTO memories (id, content, category, memory_type, project_id, folder_id, source, source_id, status, confidence, reason, is_outdated, created_at, updated_at, keywords)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
            )
            .run(
              input.id,
              input.content.trim(),
              category,
              memoryType,
              input.project_id ?? null,
              primaryFolderId,
              input.source ?? "",
              input.source_id ?? null,
              status,
              confidence,
              input.reason ?? "",
              now,
              now,
              input.keywords ?? ""
            );
          insertedId = input.id;
        } else {
          const info = this.db
            .prepare(
              `INSERT INTO memories (content, category, memory_type, project_id, folder_id, source, source_id, status, confidence, reason, is_outdated, created_at, updated_at, keywords)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
            )
            .run(
              input.content.trim(),
              category,
              memoryType,
              input.project_id ?? null,
              primaryFolderId,
              input.source ?? "",
              input.source_id ?? null,
              status,
              confidence,
              input.reason ?? "",
              now,
              now,
              input.keywords ?? ""
            );
          insertedId = Number(info.lastInsertRowid);
        }
      } else {
        const info = this.db
          .prepare(
            `INSERT INTO memories (content, category, memory_type, project_id, folder_id, source, source_id, status, confidence, reason, is_outdated, created_at, updated_at, keywords)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
          )
          .run(
            input.content.trim(),
            category,
            memoryType,
            input.project_id ?? null,
            primaryFolderId,
            input.source ?? "",
            input.source_id ?? null,
            status,
            confidence,
            input.reason ?? "",
            now,
            now,
            input.keywords ?? ""
          );
        insertedId = Number(info.lastInsertRowid);
      }

      const folderSet = new Set<number>();
      if (primaryFolderId !== null) folderSet.add(primaryFolderId);
      for (const fid of input.folder_ids || []) {
        folderSet.add(fid);
      }
      for (const fid of folderSet) {
        this.db
          .prepare(
            "INSERT OR IGNORE INTO memory_folders (memory_id, folder_id, is_primary, created_at) VALUES (?, ?, ?, ?)"
          )
          .run(insertedId, fid, fid === primaryFolderId ? 1 : 0, now);
      }

      const tags = new Set<string>(
        (input.tags || [])
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean)
      );
      for (const tag of tags) {
        this.db
          .prepare("INSERT OR IGNORE INTO memory_tags (memory_id, tag) VALUES (?, ?)")
          .run(insertedId, tag);
      }

      this.db
        .prepare(
          "INSERT INTO memory_versions (memory_id, version_number, content, category, memory_type, status, change_summary, changed_at) VALUES (?, 1, ?, ?, ?, ?, ?, ?)"
        )
        .run(
          insertedId,
          input.content.trim(),
          category,
          memoryType,
          status,
          input.change_summary || "Created memory",
          now
        );

      return this.getMemoryById(insertedId)!;
    });
  }

  updateMemory(
    id: number,
    patch: {
      content?: string;
      category?: string;
      memory_type?: string;
      status?: MemoryStatus;
      project_id?: number | null;
      folder_id?: number | null;
      folder_ids?: number[];
      is_outdated?: number;
      tags?: string[];
      change_summary?: string;
    }
  ): MemoryRecord | null {
    return this.withTransaction(() => {
      const current = this.getMemoryById(id);
      if (!current) return null;

      const content = patch.content !== undefined ? patch.content.trim() : current.content;
      const category = patch.category !== undefined ? patch.category.trim() : current.category;
      const memoryType =
        patch.memory_type !== undefined ? patch.memory_type.trim() : current.memory_type;
      const status: MemoryStatus =
        patch.status !== undefined
          ? patch.status === "Approved"
            ? "Approved"
            : "Pending"
          : current.status;
      const projectId =
        patch.project_id !== undefined ? patch.project_id : current.project_id;
      const folderId =
        patch.folder_id !== undefined ? patch.folder_id : current.folder_id;
      const isOutdated =
        patch.is_outdated !== undefined ? (patch.is_outdated ? 1 : 0) : current.is_outdated;
      const now = formatTimestamp();

      this.db
        .prepare(
          `UPDATE memories
           SET content = ?, category = ?, memory_type = ?, status = ?, project_id = ?, folder_id = ?, is_outdated = ?, updated_at = ?
           WHERE id = ?`
        )
        .run(content, category, memoryType, status, projectId, folderId, isOutdated, now, id);

      if (patch.folder_ids !== undefined) {
        this.db.prepare("DELETE FROM memory_folders WHERE memory_id = ?").run(id);
        const set = new Set<number>(patch.folder_ids);
        if (folderId !== null) set.add(folderId);
        for (const fid of set) {
          this.db
            .prepare(
              "INSERT OR IGNORE INTO memory_folders (memory_id, folder_id, is_primary, created_at) VALUES (?, ?, ?, ?)"
            )
            .run(id, fid, fid === folderId ? 1 : 0, now);
        }
      } else if (patch.folder_id !== undefined && patch.folder_id !== null) {
        this.db
          .prepare("UPDATE memory_folders SET is_primary = 0 WHERE memory_id = ?")
          .run(id);
        this.db
          .prepare(
            "INSERT OR REPLACE INTO memory_folders (memory_id, folder_id, is_primary, created_at) VALUES (?, ?, 1, ?)"
          )
          .run(id, patch.folder_id, now);
      }

      if (patch.tags !== undefined) {
        this.db.prepare("DELETE FROM memory_tags WHERE memory_id = ?").run(id);
        for (const tag of patch.tags.map((t) => t.trim().toLowerCase()).filter(Boolean)) {
          this.db
            .prepare("INSERT OR IGNORE INTO memory_tags (memory_id, tag) VALUES (?, ?)")
            .run(id, tag);
        }
      }

      const maxVer = (
        this.db
          .prepare("SELECT COALESCE(MAX(version_number), 0) AS v FROM memory_versions WHERE memory_id = ?")
          .get(id) as { v: number }
      ).v;

      this.db
        .prepare(
          "INSERT INTO memory_versions (memory_id, version_number, content, category, memory_type, status, change_summary, changed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
        )
        .run(
          id,
          maxVer + 1,
          content,
          category,
          memoryType,
          status,
          patch.change_summary || "Updated memory",
          now
        );

      return this.getMemoryById(id);
    });
  }

  assignMemoryFolders(memoryId: number, folderIds: number[], primaryFolderId: number | null): MemoryRecord | null {
    return this.withTransaction(() => {
      const mem = this.getMemoryById(memoryId);
      if (!mem) return null;
      const cleanIds = Array.from(new Set(folderIds.filter((n) => Number.isInteger(n) && n > 0)));
      const primary =
        primaryFolderId && cleanIds.includes(primaryFolderId)
          ? primaryFolderId
          : cleanIds[0] ?? null;

      const now = formatTimestamp();
      this.db.prepare("UPDATE memories SET folder_id = ?, updated_at = ? WHERE id = ?").run(primary, now, memoryId);
      this.db.prepare("DELETE FROM memory_folders WHERE memory_id = ?").run(memoryId);
      for (const fid of cleanIds) {
        this.db
          .prepare(
            "INSERT OR IGNORE INTO memory_folders (memory_id, folder_id, is_primary, created_at) VALUES (?, ?, ?, ?)"
          )
          .run(memoryId, fid, fid === primary ? 1 : 0, now);
      }
      return this.getMemoryById(memoryId);
    });
  }

  deleteMemory(id: number): void {
    this.db.prepare("DELETE FROM memories WHERE id = ?").run(id);
  }

  // ---------- Relationships ----------
  createRelationship(input: {
    source_memory_id: number;
    target_memory_id: number;
    relationship_type: RelationshipType;
    confidence?: number;
    reason?: string;
    created_by?: string;
  }): MemoryRelationship | null {
    if (input.source_memory_id === input.target_memory_id) {
      throw new Error("Cannot link a memory to itself.");
    }
    if (!VALID_RELATIONSHIP_TYPES.has(input.relationship_type)) {
      throw new Error("Invalid relationship type.");
    }

    return this.withTransaction(() => {
      const existing = this.db
        .prepare(
          "SELECT * FROM memory_relationships WHERE source_memory_id = ? AND target_memory_id = ? AND relationship_type = ?"
        )
        .get(input.source_memory_id, input.target_memory_id, input.relationship_type);
      if (existing) {
        return toPlain<MemoryRelationship>(existing);
      }

      const now = formatTimestamp();
      const conf =
        typeof input.confidence === "number" && Number.isFinite(input.confidence)
          ? Math.max(0, Math.min(1, input.confidence))
          : 0.8;

      const info = this.db
        .prepare(
          `INSERT INTO memory_relationships
           (source_memory_id, target_memory_id, relationship_type, confidence, reason, created_by, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.source_memory_id,
          input.target_memory_id,
          input.relationship_type,
          conf,
          (input.reason || "").trim(),
          input.created_by || "user",
          now
        );

      // If REPLACES, mark target memory outdated without overwriting its content
      if (input.relationship_type === "REPLACES") {
        this.db
          .prepare("UPDATE memories SET is_outdated = 1, updated_at = ? WHERE id = ?")
          .run(now, input.target_memory_id);
      }

      return toPlain<MemoryRelationship>(
        this.db
          .prepare("SELECT * FROM memory_relationships WHERE id = ?")
          .get(Number(info.lastInsertRowid))
      );
    });
  }

  deleteRelationship(id: number): void {
    this.db.prepare("DELETE FROM memory_relationships WHERE id = ?").run(id);
  }

  // ---------- Graph Visualization ----------
  getGraphData(opts: {
    projectId?: number | null;
    relationshipType?: RelationshipType | "All";
    q?: string | null;
    limit?: number;
  } = {}): GraphPayload {
    const totalInDb = (this.db.prepare("SELECT COUNT(*) AS c FROM memories").get() as { c: number }).c;
    const limit = Math.max(5, Math.min(120, opts.limit ?? 50));

    const where: string[] = [];
    const params: Array<string | number> = [];

    if (opts.projectId) {
      where.push("m.project_id = ?");
      params.push(opts.projectId);
    }
    if (opts.q && opts.q.trim()) {
      const like = `%${opts.q.trim()}%`;
      where.push("(m.content LIKE ? OR m.keywords LIKE ? OR m.category LIKE ?)");
      params.push(like, like, like);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const memRows = toPlainArray<MemoryRecord>(
      this.db
        .prepare(
          `SELECT m.*, p.name AS project_name
           FROM memories m
           LEFT JOIN projects p ON p.id = m.project_id
           ${whereClause}
           ORDER BY m.status = 'Approved' DESC, m.id DESC
           LIMIT ?`
        )
        .all(...params, limit)
    );

    const hydrated = this.hydrateMemories(memRows);
    const nodeIds = hydrated.map((m) => m.id);
    if (nodeIds.length === 0) {
      return { nodes: [], edges: [], total_memories_in_db: totalInDb };
    }

    const ph = nodeIds.map(() => "?").join(",");
    const relParams: Array<string | number> = [...nodeIds, ...nodeIds];
    let relTypeSql = "";
    if (opts.relationshipType && opts.relationshipType !== "All") {
      relTypeSql = "AND r.relationship_type = ?";
      relParams.push(opts.relationshipType);
    }

    const relRows = toPlainArray<MemoryRelationship>(
      this.db
        .prepare(
          `SELECT r.*
           FROM memory_relationships r
           WHERE r.source_memory_id IN (${ph})
             AND r.target_memory_id IN (${ph})
             ${relTypeSql}`
        )
        .all(...relParams)
    );

    const degreeMap = new Map<number, number>();
    for (const r of relRows) {
      degreeMap.set(r.source_memory_id, (degreeMap.get(r.source_memory_id) || 0) + 1);
      degreeMap.set(r.target_memory_id, (degreeMap.get(r.target_memory_id) || 0) + 1);
    }

    const nodes: GraphNode[] = hydrated.map((m) => ({
      id: m.id,
      label: m.content.length > 46 ? `${m.content.slice(0, 43)}...` : m.content,
      content: m.content,
      category: m.category,
      memory_type: m.memory_type,
      status: m.status,
      project_id: m.project_id,
      project_name: m.project_name || null,
      folder_path: m.folder_path || null,
      is_outdated: m.is_outdated,
      confidence: m.confidence,
      degree: degreeMap.get(m.id) || 0,
    }));

    const edges: GraphEdge[] = relRows.map((r) => ({
      id: r.id,
      source: r.source_memory_id,
      target: r.target_memory_id,
      relationship_type: r.relationship_type,
      confidence: r.confidence,
      reason: r.reason,
    }));

    return { nodes, edges, total_memories_in_db: totalInDb };
  }

  // ---------- Preferences ----------
  listPreferences(opts: {
    category?: string | null;
    confirmationStatus?: string | null;
  } = {}): PreferenceRecord[] {
    const where: string[] = [];
    const params: string[] = [];
    if (opts.category && opts.category !== "All") {
      where.push("LOWER(category) = LOWER(?)");
      params.push(opts.category);
    }
    if (opts.confirmationStatus && opts.confirmationStatus !== "All") {
      where.push("confirmation_status = ?");
      params.push(opts.confirmationStatus);
    }
    const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    return toPlainArray<PreferenceRecord>(
      this.db
        .prepare(`SELECT * FROM preferences ${whereClause} ORDER BY confidence DESC, id DESC`)
        .all(...params)
    );
  }

  upsertDiscoveredPreference(input: {
    statement: string;
    category: string;
    confidence: number;
    source_id: number | null;
    source_label: string;
    confirmation_status?: PreferenceConfirmationStatus;
    contradiction_note?: string;
  }): PreferenceRecord {
    return this.withTransaction(() => {
      const now = formatTimestamp();
      const category = VALID_PREFERENCE_CATEGORIES.has(input.category as PreferenceCategory)
        ? input.category
        : "General Preferences";

      const incomingTokens = new Set(tokenizeWords(input.statement));
      const existingAll = this.listPreferences({});

      // Check for high similarity match to boost confidence on repeated evidence
      for (const ex of existingAll) {
        const exTokens = new Set(tokenizeWords(ex.statement));
        if (incomingTokens.size > 0 && exTokens.size > 0) {
          let inter = 0;
          for (const t of incomingTokens) {
            if (exTokens.has(t)) inter += 1;
          }
          const union = new Set([...incomingTokens, ...exTokens]).size;
          const sim = inter / Math.max(1, union);
          if (sim >= 0.72) {
            const newEvidence = ex.evidence_count + 1;
            const boosted = Math.min(0.98, Math.max(ex.confidence, input.confidence) + 0.08);
            this.db
              .prepare(
                "UPDATE preferences SET evidence_count = ?, confidence = ?, last_observed_at = ?, updated_at = ? WHERE id = ?"
              )
              .run(newEvidence, Number(boosted.toFixed(2)), now, now, ex.id);
            return toPlain<PreferenceRecord>(
              this.db.prepare("SELECT * FROM preferences WHERE id = ?").get(ex.id)
            );
          }
        }
      }

      // Single observation stays Suggested (never auto-Confirmed)
      const confStatus: PreferenceConfirmationStatus =
        input.confirmation_status || "Suggested";
      const cappedConfidence = Math.max(0.1, Math.min(0.85, input.confidence));

      const info = this.db
        .prepare(
          `INSERT INTO preferences
           (statement, category, confidence, source_id, source_label, first_identified_at, last_observed_at, evidence_count, confirmation_status, status, contradiction_note, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
        )
        .run(
          input.statement.trim(),
          category,
          Number(cappedConfidence.toFixed(2)),
          input.source_id,
          input.source_label,
          now,
          now,
          confStatus,
          input.contradiction_note ? "Conflicting" : "Active",
          input.contradiction_note || "",
          now
        );

      return toPlain<PreferenceRecord>(
        this.db.prepare("SELECT * FROM preferences WHERE id = ?").get(Number(info.lastInsertRowid))
      );
    });
  }

  updatePreference(
    id: number,
    patch: {
      statement?: string;
      category?: string;
      confirmation_status?: PreferenceConfirmationStatus;
      status?: string;
      confidence?: number;
      contradiction_note?: string;
    }
  ): PreferenceRecord | null {
    const existing = this.db.prepare("SELECT * FROM preferences WHERE id = ?").get(id);
    if (!existing) return null;
    const cur = toPlain<PreferenceRecord>(existing);
    const now = formatTimestamp();

    const statement = patch.statement !== undefined ? patch.statement.trim() : cur.statement;
    const category = patch.category !== undefined ? patch.category.trim() : cur.category;
    const confirmationStatus =
      patch.confirmation_status !== undefined
        ? patch.confirmation_status
        : cur.confirmation_status;
    const status =
      patch.status !== undefined
        ? patch.status
        : confirmationStatus === "Outdated"
          ? "Outdated"
          : confirmationStatus === "Rejected"
            ? "Rejected"
            : cur.status;
    const confidence =
      patch.confidence !== undefined
        ? Math.max(0, Math.min(1, patch.confidence))
        : cur.confidence;
    const contradictionNote =
      patch.contradiction_note !== undefined
        ? patch.contradiction_note
        : cur.contradiction_note;

    this.db
      .prepare(
        `UPDATE preferences
         SET statement = ?, category = ?, confirmation_status = ?, status = ?, confidence = ?, contradiction_note = ?, updated_at = ?
         WHERE id = ?`
      )
      .run(
        statement,
        category,
        confirmationStatus,
        status,
        confidence,
        contradictionNote,
        now,
        id
      );

    return toPlain<PreferenceRecord>(
      this.db.prepare("SELECT * FROM preferences WHERE id = ?").get(id)
    );
  }

  deletePreference(id: number): void {
    this.db.prepare("DELETE FROM preferences WHERE id = ?").run(id);
  }

  // ---------- History ----------
  listRecentVersions(limit = 80): MemoryVersionRecord[] {
    return toPlainArray<MemoryVersionRecord>(
      this.db
        .prepare(
          `SELECT v.*, substr(m.content, 1, 90) AS memory_preview
           FROM memory_versions v
           LEFT JOIN memories m ON m.id = v.memory_id
           ORDER BY v.id DESC
           LIMIT ?`
        )
        .all(limit)
    );
  }

  restoreMemoryVersion(memoryId: number, versionId: number): MemoryRecord | null {
    const version = this.db
      .prepare("SELECT * FROM memory_versions WHERE id = ? AND memory_id = ?")
      .get(versionId, memoryId) as MemoryVersionRecord | undefined;
    if (!version) return null;

    return this.updateMemory(memoryId, {
      content: version.content,
      category: version.category,
      memory_type: version.memory_type,
      status: version.status === "Approved" ? "Approved" : "Pending",
      change_summary: `Restored from v${version.version_number}`,
    });
  }

  // ---------- Context Retrieval for AI Pipeline (Bounded) ----------
  findCandidateContextForExtraction(conversationText: string): {
    projects: ProjectRecord[];
    folders: FolderRecord[];
    relevantMemories: MemoryRecord[];
    preferences: PreferenceRecord[];
  } {
    const projects = this.listProjects();
    const folders = this.listFoldersFlat();
    const preferences = this.listPreferences({}).slice(0, 25);

    const terms = new Set(tokenizeWords(conversationText).slice(0, 60));
    // Fetch bounded subset (recent 120 memories) instead of loading huge DB into RAM
    const recent = toPlainArray<MemoryRecord>(
      this.db
        .prepare(
          `SELECT m.*, p.name AS project_name
           FROM memories m
           LEFT JOIN projects p ON p.id = m.project_id
           ORDER BY m.id DESC
           LIMIT 120`
        )
        .all()
    );

    const scored = recent.map((m) => {
      const mTerms = new Set([
        ...tokenizeWords(m.content),
        ...(m.keywords || "").split(/\s+/).filter(Boolean),
        ...(m.project_name ? tokenizeWords(m.project_name) : []),
      ]);
      let overlap = 0;
      for (const t of terms) {
        if (mTerms.has(t)) overlap += 1;
      }
      return { overlap, m };
    });

    scored.sort((a, b) => b.overlap - a.overlap || b.m.id - a.m.id);
    const relevantMemories = scored.slice(0, 30).map((s) => s.m);

    return { projects, folders, relevantMemories, preferences };
  }

  // ---------- Smart Memory Search ----------
  smartSearch(opts: {
    query: string;
    projectId?: number | null;
    category?: string | null;
    includeOutdated?: boolean;
    includePending?: boolean;
    limit?: number;
  }): SmartSearchResponse {
    const query = opts.query.trim();
    if (!query) {
      return { memories: [], preferences: [], matched_projects: [], query_summary: "" };
    }

    const low = query.toLowerCase();
    const queryTerms = new Set(tokenizeWords(query));
    const wantsOutdated =
      opts.includeOutdated || low.includes("outdated") || low.includes("old") || low.includes("replaced");
    const wantsDecisions = low.includes("decision") || low.includes("decided");
    const wantsPreferences =
      low.includes("preference") || low.includes("prefer") || low.includes("like");

    const allProjects = this.listProjects();
    const matchedProjects = allProjects.filter(
      (p) => low.includes(p.name.toLowerCase()) || queryTerms.has(p.name.toLowerCase())
    );

    const where: string[] = [];
    const params: Array<string | number> = [];

    if (!opts.includePending) {
      where.push("m.status = 'Approved'");
    }
    if (!wantsOutdated) {
      where.push("m.is_outdated = 0");
    }
    if (opts.projectId) {
      where.push("m.project_id = ?");
      params.push(opts.projectId);
    }
    if (opts.category && opts.category !== "All") {
      where.push("LOWER(m.category) = LOWER(?)");
      params.push(opts.category);
    }

    const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
    const candidateRows = toPlainArray<MemoryRecord>(
      this.db
        .prepare(
          `SELECT m.*, p.name AS project_name
           FROM memories m
           LEFT JOIN projects p ON p.id = m.project_id
           ${whereClause}
           ORDER BY m.id DESC
           LIMIT 300`
        )
        .all(...params)
    );

    const hydrated = this.hydrateMemories(candidateRows);
    const scored: Array<{ score: number; mem: MemoryRecord }> = [];

    for (const mem of hydrated) {
      const memTerms = new Set([
        ...tokenizeWords(mem.content),
        ...tokenizeWords(mem.category),
        ...tokenizeWords(mem.project_name || ""),
        ...(mem.keywords || "").split(/\s+/).filter(Boolean),
        ...(mem.tags || []),
      ]);

      let overlap = 0;
      for (const term of queryTerms) {
        if (memTerms.has(term)) overlap += 1;
      }

      const projectBoost = matchedProjects.some((p) => p.id === mem.project_id) ? 0.6 : 0;
      const decisionBoost =
        wantsDecisions &&
        (mem.category.toLowerCase().includes("decision") || mem.memory_type === "decision")
          ? 0.45
          : 0;
      const outdatedBoost = wantsOutdated && mem.is_outdated ? 0.5 : 0;
      const substringBoost = mem.content.toLowerCase().includes(low) ? 0.5 : 0;

      const baseScore =
        queryTerms.size > 0 ? overlap / Math.max(1, queryTerms.size) : 0;
      const totalScore = baseScore + projectBoost + decisionBoost + outdatedBoost + substringBoost;

      if (overlap > 0 || projectBoost > 0 || substringBoost > 0 || (wantsOutdated && mem.is_outdated)) {
        scored.push({ score: totalScore, mem });
      }
    }

    scored.sort((a, b) => b.score - a.score || b.mem.id - a.mem.id);
    const topLimit = Math.max(1, Math.min(40, opts.limit ?? 20));
    const topMemories = scored.slice(0, topLimit);

    // Fetch relationships for returned memories
    const topIds = topMemories.map((s) => s.mem.id);
    const relsByMem = new Map<number, MemoryRelationship[]>();
    if (topIds.length > 0) {
      const ph = topIds.map(() => "?").join(",");
      const relRows = toPlainArray<MemoryRelationship>(
        this.db
          .prepare(
            `SELECT r.*,
                    ms.content AS source_content,
                    mt.content AS target_content
             FROM memory_relationships r
             JOIN memories ms ON ms.id = r.source_memory_id
             JOIN memories mt ON mt.id = r.target_memory_id
             WHERE r.source_memory_id IN (${ph}) OR r.target_memory_id IN (${ph})`
          )
          .all(...topIds, ...topIds)
      );
      for (const r of relRows) {
        if (topIds.includes(r.source_memory_id)) {
          const list = relsByMem.get(r.source_memory_id) || [];
          list.push(r);
          relsByMem.set(r.source_memory_id, list);
        }
        if (topIds.includes(r.target_memory_id)) {
          const list = relsByMem.get(r.target_memory_id) || [];
          list.push(r);
          relsByMem.set(r.target_memory_id, list);
        }
      }
    }

    const searchResults: SearchResult[] = topMemories.map(({ score, mem }) => ({
      ...mem,
      score: Math.round(score * 100) / 100,
      connected_memories: relsByMem.get(mem.id) || [],
    }));

    // Match preferences
    const allPrefs = this.listPreferences({});
    const matchedPreferences = allPrefs.filter((pref) => {
      if (pref.confirmation_status === "Rejected") return false;
      if (wantsPreferences) {
        if (queryTerms.size <= 2) return true;
      }
      const pTerms = new Set([
        ...tokenizeWords(pref.statement),
        ...tokenizeWords(pref.category),
      ]);
      for (const t of queryTerms) {
        if (pTerms.has(t)) return true;
      }
      return false;
    });

    const summaryParts: string[] = [];
    if (matchedProjects.length > 0) {
      summaryParts.push(`Project focus: ${matchedProjects.map((p) => p.name).join(", ")}`);
    }
    if (wantsDecisions) summaryParts.push("Filtering/boosting Decisions");
    if (wantsOutdated) summaryParts.push("Including Outdated/Replaced memories");
    if (wantsPreferences) summaryParts.push("Matching User Preferences");

    return {
      memories: searchResults,
      preferences: matchedPreferences.slice(0, 15),
      matched_projects: matchedProjects,
      query_summary: summaryParts.join(" · "),
    };
  }
}

export const zikraDb = new ZikraSqliteDatabase();
