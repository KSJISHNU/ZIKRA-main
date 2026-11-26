import type { MemoryCandidate } from "../src/types";

export const DEFAULT_OLLAMA_URL = "http://localhost:11434";
export const DEFAULT_OLLAMA_MODEL = "gemma3:1b";
export const MAX_CONVERSATION_CHARS = 8000;

const ALLOWED_CATEGORIES = new Set([
  "Personal",
  "Preferences",
  "Projects",
  "Decisions",
  "Knowledge",
  "General",
]);

function validateOllamaUrl(rawUrl: string): string {
  const cleaned = (rawUrl || DEFAULT_OLLAMA_URL).trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    throw new Error("Invalid Ollama service URL.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Ollama service URL must use HTTP or HTTPS.");
  }
  return cleaned;
}

function parseJsonPayload(text: string): unknown {
  const cleaned = (text || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  return JSON.parse(cleaned);
}

export async function testOllamaConnection(
  baseUrl = DEFAULT_OLLAMA_URL,
  model = DEFAULT_OLLAMA_MODEL
): Promise<string> {
  const cleanUrl = validateOllamaUrl(baseUrl);
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  let response: Response;
  try {
    response = await fetch(`${cleanUrl}/api/tags`, { signal: controller.signal });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Could not connect to Ollama at ${cleanUrl}: ${message}`);
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw new Error(`Ollama returned HTTP ${response.status}`);
  }

  const data = (await response.json()) as { models?: Array<{ name?: string }> };
  const names = (data.models || []).map((item) => item.name || "");
  if (!names.some((name) => name === model || name.startsWith(`${model}:`))) {
    throw new Error(
      `Ollama is running, but model '${model}' is not installed. Open a terminal and run: ollama pull ${model}`
    );
  }
  return "Ollama is running and the selected model is installed.";
}

export async function extractMemoriesWithLocalAi(
  conversation: string,
  baseUrl = DEFAULT_OLLAMA_URL,
  model = DEFAULT_OLLAMA_MODEL
): Promise<MemoryCandidate[]> {
  const cleanUrl = validateOllamaUrl(baseUrl);
  const trimmed = (conversation || "").trim();
  if (trimmed.length < 40) {
    throw new Error("The conversation is too short to analyze.");
  }
  if (trimmed.length > MAX_CONVERSATION_CHARS) {
    throw new Error(
      `This lightweight model setup supports up to ${MAX_CONVERSATION_CHARS.toLocaleString()} characters per import. Split a larger conversation into smaller files.`
    );
  }

  const prompt = `
You are ZIKRA, a careful personal-memory extraction engine.
Analyze the conversation and identify durable, useful information a user may want an assistant
to remember in future conversations.

Rules:
- Extract only useful facts, stable preferences, ongoing projects, goals, decisions and knowledge.
- Prefer facts explicitly stated by the user. Do not turn assistant suggestions into user facts.
- Do not invent details or infer sensitive personal attributes.
- Never extract passwords, API keys, authentication codes or financial account details.
- Ignore temporary one-off requests and irrelevant small talk.
- Merge repeated statements and avoid duplicates.
- Each memory must be concise, standalone and understandable without the conversation.
- Omit uncertain candidates. Return at most 10 candidates.
- category must be one of: Personal, Preferences, Projects, Decisions, Knowledge, General.
- confidence must be a number from 0 to 1.
- reason must briefly explain the evidence for selecting the memory.
Return ONLY valid JSON in this shape:
{
  "memories": [
    {
      "content": "A concise memory statement",
      "category": "Preferences",
      "keywords": ["simple", "explanations"],
      "confidence": 0.9,
      "reason": "The user explicitly stated this preference."
    }
  ]
}

CONVERSATION:
<conversation>
${trimmed}
</conversation>
`;

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 300000);

  let response: Response;
  try {
    response = await fetch(`${cleanUrl}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        prompt,
        stream: false,
        format: "json",
        keep_alive: 0,
        options: { temperature: 0.2, num_ctx: 4096 },
      }),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Could not connect to Ollama at ${cleanUrl}: ${message}`);
  } finally {
    clearTimeout(timeoutId);
  }

  if (!response.ok) {
    throw new Error(`Ollama returned HTTP ${response.status}`);
  }

  const json = (await response.json()) as { response?: string };
  let payload: unknown;
  try {
    payload = parseJsonPayload(json.response || "");
  } catch {
    throw new Error("The local AI returned an unreadable result. Please retry.");
  }

  const rawItems =
    payload && typeof payload === "object" && Array.isArray((payload as { memories?: unknown[] }).memories)
      ? (payload as { memories: unknown[] }).memories
      : [];

  const results: MemoryCandidate[] = [];
  const seen = new Set<string>();

  for (const item of rawItems) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const content = String(obj.content ?? "").replace(/\s+/g, " ").trim();
    if (content.length < 12 || seen.has(content.toLowerCase())) continue;
    seen.add(content.toLowerCase());

    let category = String(obj.category ?? "General");
    if (!ALLOWED_CATEGORIES.has(category)) {
      category = "General";
    }
    const keywordsRaw = Array.isArray(obj.keywords) ? obj.keywords : [];
    const keywords = keywordsRaw
      .map((x) => String(x).trim().toLowerCase())
      .filter(Boolean)
      .join(" ");

    let confidence = Number(obj.confidence ?? 0.5);
    if (!Number.isFinite(confidence)) confidence = 0.5;
    confidence = Math.max(0, Math.min(1, confidence));

    results.push({
      content,
      category,
      keywords,
      confidence,
      reason: String(obj.reason ?? "Selected by local AI.").slice(0, 300),
    });
  }

  return results.slice(0, 10);
}
