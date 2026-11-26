import {
  extractMemories as extractRuleBasedMemories,
} from "../src/lib/engine.ts";
import type {
  ConflictMatchInfo,
  DuplicateMatchInfo,
  ExtractionAnalysisResult,
  MemoryCandidate,
  MemoryRecord,
  MemoryStatus,
  PreferenceCandidate,
  RelationshipType,
} from "../src/types.ts";
import { extractMemoriesWithLocalAi } from "./ollamaEngine.ts";
import { extractOrganizedMemoriesWithCloudAi } from "./cloudEngine.ts";
import { tokenizeWords, zikraDb } from "./db.ts";

function jaccardSimilarity(a: string, b: string): number {
  const setA = new Set(tokenizeWords(a));
  const setB = new Set(tokenizeWords(b));
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const t of setA) {
    if (setB.has(t)) inter += 1;
  }
  const union = new Set([...setA, ...setB]).size;
  return inter / Math.max(1, union);
}

function findDuplicateMatch(
  content: string,
  existing: MemoryRecord[]
): DuplicateMatchInfo | null {
  let best: DuplicateMatchInfo | null = null;
  const low = content.trim().toLowerCase();
  for (const item of existing) {
    if (item.content.trim().toLowerCase() === low) {
      return {
        existing_memory_id: item.id,
        existing_content: item.content,
        similarity: 1,
      };
    }
    const sim = jaccardSimilarity(content, item.content);
    if (sim >= 0.72 && (!best || sim > best.similarity)) {
      best = {
        existing_memory_id: item.id,
        existing_content: item.content,
        similarity: Number(sim.toFixed(2)),
      };
    }
  }
  return best;
}

function enrichCandidatesWithContext(
  rawCandidates: MemoryCandidate[],
  rawPrefs: PreferenceCandidate[],
  existingMemories: MemoryRecord[],
  existingFolderPaths: Set<string>,
  batchesProcessed: number
): ExtractionAnalysisResult {
  const existingMemMap = new Map(existingMemories.map((m) => [m.id, m]));
  const existingPrefs = zikraDb.listPreferences({});
  const existingPrefMap = new Map(existingPrefs.map((p) => [p.id, p]));
  const detectedProjects = new Set<string>();
  const suggestedNewFolders = new Set<string>();

  const enrichedCandidates: MemoryCandidate[] = rawCandidates.map((cand) => {
    const dup = findDuplicateMatch(cand.content, existingMemories);
    let conflictMatch: ConflictMatchInfo | null = null;

    for (const rel of cand.suggested_relationships || []) {
      if (
        (rel.relationship_type === "CONTRADICTS" || rel.relationship_type === "REPLACES") &&
        rel.target_memory_id
      ) {
        const target = existingMemMap.get(rel.target_memory_id);
        if (target) {
          conflictMatch = {
            existing_memory_id: target.id,
            existing_content: target.content,
            conflict_type: rel.relationship_type,
            reason: rel.reason || "Detected potential conflict or replacement.",
          };
          break;
        }
      }
    }

    if (cand.project_name) {
      detectedProjects.add(cand.project_name);
    }

    const folderPath = (cand.folder_path || cand.category || "General Memories").trim();
    if (!existingFolderPaths.has(folderPath.toLowerCase())) {
      suggestedNewFolders.add(folderPath);
    }

    return {
      ...cand,
      folder_path: folderPath,
      duplicate_match: dup,
      conflict_match: conflictMatch,
    };
  });

  const enrichedPrefs: PreferenceCandidate[] = rawPrefs.map((p) => {
    let contradictsStatement: string | null = null;
    if (p.contradicts_preference_id) {
      const target = existingPrefMap.get(p.contradicts_preference_id);
      if (target) contradictsStatement = target.statement;
    }
    return {
      ...p,
      contradicts_statement: contradictsStatement,
    };
  });

  return {
    candidates: enrichedCandidates,
    preferences: enrichedPrefs,
    detected_projects: Array.from(detectedProjects),
    suggested_new_folders: Array.from(suggestedNewFolders),
    batches_processed: batchesProcessed,
  };
}

export async function analyzeImportPipeline(opts: {
  mode: "cloud" | "ollama" | "fallback";
  conversation: string;
  endpoint?: string;
  model?: string;
  apiKey?: string;
  ollamaUrl?: string;
  ollamaModel?: string;
}): Promise<ExtractionAnalysisResult> {
  const ctx = zikraDb.findCandidateContextForExtraction(opts.conversation);
  const folderPathSet = new Set(
    ctx.folders.map((f) => (f.path || f.name).toLowerCase())
  );

  if (opts.mode === "cloud") {
    const raw = await extractOrganizedMemoriesWithCloudAi(
      opts.conversation,
      ctx,
      opts.endpoint || "",
      opts.model || "",
      opts.apiKey || ""
    );
    const batches = Math.max(1, Math.min(3, Math.ceil(opts.conversation.length / 14000)));
    return enrichCandidatesWithContext(
      raw.candidates,
      raw.preferences,
      ctx.relevantMemories,
      folderPathSet,
      batches
    );
  }

  if (opts.mode === "ollama") {
    const cands = await extractMemoriesWithLocalAi(
      opts.conversation,
      opts.ollamaUrl,
      opts.ollamaModel
    );
    const normalized = cands.map((c) => ({
      ...c,
      memory_type: c.category === "Preferences" ? "preference" : c.category === "Decisions" ? "decision" : "fact",
      folder_path: c.category === "Personal" ? "Personal Profile" : c.category === "General" ? "General Memories" : c.category,
    }));
    return enrichCandidatesWithContext(
      normalized,
      [],
      ctx.relevantMemories,
      folderPathSet,
      1
    );
  }

  // Rule-based fallback
  const fallbackCands = extractRuleBasedMemories(opts.conversation).map((c) => ({
    ...c,
    memory_type:
      c.category === "Preferences"
        ? "preference"
        : c.category === "Decisions"
          ? "decision"
          : c.category === "Projects"
            ? "project"
            : "fact",
    folder_path:
      c.category === "Personal"
        ? "Personal Profile"
        : c.category === "General"
          ? "General Memories"
          : c.category,
    confidence: 0.7,
    reason: "Extracted by local rule-based fallback.",
  }));
  return enrichCandidatesWithContext(
    fallbackCands,
    [],
    ctx.relevantMemories,
    folderPathSet,
    1
  );
}

export function commitImportPipeline(input: {
  sourceName: string;
  sourceType: "file" | "link" | "manual";
  sourceUrl?: string;
  candidates: Array<MemoryCandidate & { initial_status?: MemoryStatus }>;
  preferences: Array<PreferenceCandidate & { confirmed?: boolean }>;
}): {
  saved_memories: MemoryRecord[];
  saved_preferences_count: number;
  created_relationships_count: number;
} {
  return zikraDb.withTransaction(() => {
    const source = zikraDb.createOrGetSource(
      input.sourceName,
      input.sourceType,
      input.sourceUrl || ""
    );

    const savedMemories: MemoryRecord[] = [];
    let createdRelCount = 0;

    for (const cand of input.candidates) {
      const content = (cand.content || "").trim();
      if (!content) continue;

      let projectId: number | null = null;
      if (cand.project_name && cand.project_name.trim()) {
        const proj = zikraDb.ensureProject(cand.project_name.trim());
        projectId = proj.id;
      }

      const folderIds: number[] = [];
      let primaryFolderId: number | null = cand.folder_id ?? null;

      if (primaryFolderId === null && cand.folder_path) {
        const primaryFolder = zikraDb.ensureFolderPath(cand.folder_path, projectId);
        primaryFolderId = primaryFolder.id;
      }
      if (primaryFolderId !== null) {
        folderIds.push(primaryFolderId);
      }

      for (const extraPath of cand.additional_folder_paths || []) {
        if (!extraPath.trim()) continue;
        const extraFolder = zikraDb.ensureFolderPath(extraPath, projectId);
        folderIds.push(extraFolder.id);
      }

      const mem = zikraDb.addMemory({
        content,
        category: cand.category || "General Memories",
        memory_type: cand.memory_type || "fact",
        project_id: projectId,
        folder_id: primaryFolderId,
        folder_ids: folderIds,
        source: input.sourceName,
        source_id: source.id,
        status: cand.initial_status === "Approved" ? "Approved" : "Pending",
        confidence: cand.confidence ?? 0.8,
        reason: cand.reason || "",
        keywords: cand.keywords || "",
        tags: cand.tags || [],
        change_summary: `Imported from ${input.sourceName}`,
      });

      savedMemories.push(mem);

      for (const rel of cand.suggested_relationships || []) {
        if (!rel.target_memory_id || rel.target_memory_id === mem.id) continue;
        const targetExists = zikraDb.getMemoryById(rel.target_memory_id);
        if (!targetExists) continue;
        try {
          zikraDb.createRelationship({
            source_memory_id: mem.id,
            target_memory_id: rel.target_memory_id,
            relationship_type: rel.relationship_type as RelationshipType,
            confidence: rel.confidence ?? 0.75,
            reason: rel.reason || "Detected during import",
            created_by: "ai",
          });
          createdRelCount += 1;
        } catch {
          // Ignore invalid/duplicate relationships cleanly
        }
      }
    }

    // Link memories created in the same project/batch if they share the same project_id
    const byProject = new Map<number, MemoryRecord[]>();
    for (const m of savedMemories) {
      if (m.project_id) {
        const arr = byProject.get(m.project_id) || [];
        arr.push(m);
        byProject.set(m.project_id, arr);
      }
    }
    for (const [, group] of byProject) {
      if (group.length >= 2) {
        const anchor = group[0];
        for (let i = 1; i < Math.min(group.length, 6); i++) {
          try {
            zikraDb.createRelationship({
              source_memory_id: group[i].id,
              target_memory_id: anchor.id,
              relationship_type: "RELATED_TO",
              confidence: 0.75,
              reason: "Extracted from the same project conversation",
              created_by: "ai",
            });
            createdRelCount += 1;
          } catch {
            // ignore
          }
        }
      }
    }

    let savedPrefsCount = 0;
    for (const pref of input.preferences || []) {
      const stmt = (pref.statement || "").trim();
      if (!stmt) continue;
      let contradictionNote = "";
      if (pref.contradicts_preference_id) {
        contradictionNote = pref.contradicts_statement
          ? `Conflicts with preference #${pref.contradicts_preference_id}: "${pref.contradicts_statement}"`
          : `Conflicts with preference #${pref.contradicts_preference_id}`;
      }
      zikraDb.upsertDiscoveredPreference({
        statement: stmt,
        category: pref.category || "General Preferences",
        confidence: pref.confidence ?? 0.65,
        source_id: source.id,
        source_label: input.sourceName,
        confirmation_status: pref.confirmed ? "Confirmed" : "Suggested",
        contradiction_note: contradictionNote,
      });
      savedPrefsCount += 1;
    }

    return {
      saved_memories: savedMemories,
      saved_preferences_count: savedPrefsCount,
      created_relationships_count: createdRelCount,
    };
  });
}
