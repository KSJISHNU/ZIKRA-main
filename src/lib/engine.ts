import type { MemoryCandidate, MemoryRecord, SearchResult } from "../types";

const STOPWORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "have", "has",
  "are", "was", "were", "will", "would", "could", "should", "about",
  "into", "your", "you", "our", "their", "there", "then", "than",
  "but", "not", "can", "using", "use", "used", "also", "just", "like",
  "a", "an", "to", "of", "in", "on", "at", "is", "it", "i", "my", "we",
]);

export function words(text: string): string[] {
  const matches = text.toLowerCase().match(/[a-zA-Z0-9_+#.-]{2,}/g) ?? [];
  return matches.filter((w) => !STOPWORDS.has(w));
}

export function classify(sentence: string): string {
  const s = sentence.toLowerCase();
  if (["i prefer", "i like", "i dislike", "my preference", "i usually"].some((x) => s.includes(x))) {
    return "Preferences";
  }
  if (["project", "prototype", "application", "app", "system"].some((x) => s.includes(x))) {
    return "Projects";
  }
  if (["decided", "decision", "will use", "chosen", "choose"].some((x) => s.includes(x))) {
    return "Decisions";
  }
  if (["i am", "i'm", "my name", "i study", "i work", "my goal"].some((x) => s.includes(x))) {
    return "Personal";
  }
  return "Knowledge";
}

export function extractMemories(text: string): MemoryCandidate[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) {
    return [];
  }
  const parts = normalized.split(/(?<=[.!?])\s+|[\n•]+/);
  const results: MemoryCandidate[] = [];
  const seen = new Set<string>();
  const meaningfulMarkers = [
    "i am", "i'm", "my ", "project", "prefer", "like", "dislike",
    "decided", "will use", "goal", "built", "develop", "study",
    "work", "uses", "using", "important",
  ];

  for (const part of parts) {
    const sentence = part.replace(/^[ \t\-•]+|[ \t\-•]+$/g, "");
    const tokens = words(sentence);
    if (tokens.length < 4 || sentence.length < 20) {
      continue;
    }
    const low = sentence.toLowerCase();
    const meaningful = meaningfulMarkers.some((k) => low.includes(k));
    if (!meaningful) {
      continue;
    }
    const key = tokens.slice(0, 12).join(" ");
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    results.push({
      content: sentence,
      category: classify(sentence),
      keywords: Array.from(new Set(tokens)).sort().join(" "),
    });
  }
  return results;
}

export function parseConversationFile(filename: string, rawText: string): string {
  const raw = rawText.replace(/^\uFEFF/, "");
  if (filename.toLowerCase().endsWith(".json")) {
    const data: unknown = JSON.parse(raw);
    if (typeof data === "string") {
      return data;
    }
    if (Array.isArray(data)) {
      const chunks: string[] = [];
      for (const item of data) {
        if (typeof item === "string") {
          chunks.push(item);
        } else if (item && typeof item === "object") {
          const obj = item as Record<string, unknown>;
          chunks.push(String(obj.content ?? obj.text ?? JSON.stringify(obj)));
        }
      }
      return chunks.join("\n");
    }
    if (data && typeof data === "object") {
      const obj = data as Record<string, unknown>;
      if (Array.isArray(obj.messages)) {
        return obj.messages
          .map((m) => {
            if (m && typeof m === "object") {
              const msg = m as Record<string, unknown>;
              return String(msg.content ?? msg.text ?? JSON.stringify(msg));
            }
            return String(m);
          })
          .join("\n");
      }
      return Object.values(obj)
        .map((v) => String(v))
        .join("\n");
    }
  }
  return raw;
}

export function searchMemories(
  query: string,
  memories: MemoryRecord[],
  limit = 20
): SearchResult[] {
  const queryTerms = new Set(words(query));
  if (queryTerms.size === 0) {
    return [];
  }
  const scored: Array<{ score: number; memory: MemoryRecord }> = [];
  const lowerQuery = query.toLowerCase();

  for (const memory of memories) {
    const contentTerms = new Set(words(memory.content));
    const keywordTerms = new Set((memory.keywords || "").split(/\s+/).filter(Boolean));
    const combined = new Set([...contentTerms, ...keywordTerms]);
    let overlapCount = 0;
    for (const term of queryTerms) {
      if (combined.has(term)) {
        overlapCount += 1;
      }
    }
    if (overlapCount === 0) {
      continue;
    }
    let score = overlapCount / Math.max(1, queryTerms.size);
    if (memory.content.toLowerCase().includes(lowerQuery)) {
      score += 0.5;
    }
    scored.push({ score, memory });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map(({ score, memory }) => ({
    ...memory,
    score: Math.round(score * 100) / 100,
  }));
}

export function relatedMemories(
  selected: MemoryRecord,
  memories: MemoryRecord[],
  limit = 5
): MemoryRecord[] {
  const base = new Set(words(selected.content));
  const results: Array<{ overlap: number; item: MemoryRecord }> = [];

  for (const item of memories) {
    if (item.id === selected.id) {
      continue;
    }
    const terms = new Set(words(item.content));
    let overlap = 0;
    for (const t of base) {
      if (terms.has(t)) {
        overlap += 1;
      }
    }
    if (overlap > 0) {
      results.push({ overlap, item });
    }
  }

  results.sort((a, b) => b.overlap - a.overlap);
  return results.slice(0, limit).map((x) => x.item);
}
