import dns from "node:dns/promises";
import net from "node:net";
import * as cheerio from "cheerio";

const ALLOWED_HOSTS = ["chatgpt.com", "chat.openai.com", "claude.ai", "gemini.google.com"];
const MAX_HTML_BYTES = 8 * 1024 * 1024;
const MAX_JSON_BYTES = 10 * 1024 * 1024;

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function isPrivateOrNonGlobalIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 0) return true;
    if (a === 192 && b === 168) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true;
    if (lower.startsWith("fe80") || lower.startsWith("ff")) return true;
    if (lower.startsWith("::ffff:")) {
      return isPrivateOrNonGlobalIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

async function validatePublicHost(rawUrl: string): Promise<string> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid shared conversation URL.");
  }
  if (parsed.protocol !== "https:") {
    throw new Error("Only HTTPS shared-conversation links are accepted.");
  }
  const host = parsed.hostname.toLowerCase();
  const isAllowed = ALLOWED_HOSTS.some(
    (allowed) => host === allowed || host.endsWith(`.${allowed}`)
  );
  if (!isAllowed) {
    throw new Error(
      "For safety, this prototype only accepts shared links from ChatGPT, Claude or Gemini."
    );
  }
  let addresses: Array<{ address: string }>;
  try {
    addresses = await dns.lookup(host, { all: true });
  } catch {
    throw new Error("The conversation link host could not be resolved.");
  }
  if (addresses.length === 0) {
    throw new Error("The conversation link host could not be resolved.");
  }
  for (const item of addresses) {
    if (isPrivateOrNonGlobalIp(item.address)) {
      throw new Error("The link does not resolve to a public internet address.");
    }
  }
  return host;
}

async function fetchWithValidatedRedirects(
  startUrl: string,
  headers: Record<string, string>
): Promise<Response> {
  let current = startUrl;
  let response: Response | null = null;

  for (let hop = 0; hop < 5; hop++) {
    await validatePublicHost(current);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 20000);
    try {
      response = await fetch(current, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers,
      });
    } finally {
      clearTimeout(timeoutId);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        throw new Error("The shared link returned an invalid redirect.");
      }
      current = new URL(location, current).toString();
      continue;
    }
    return response;
  }

  throw new Error("The shared link redirected too many times.");
}

async function readLimitedText(response: Response, maxBytes: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    if (Buffer.byteLength(text, "utf-8") > maxBytes) {
      throw new Error("The shared page is larger than the import limit.");
    }
    return text;
  }

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel();
        throw new Error("The shared page is larger than the import limit.");
      }
      chunks.push(value);
    }
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(merged);
}

function cleanChatGptMarkup(text: string): string {
  return text
    .replace(/<AsyncImageGroup[\s\S]*?\/>/g, "")
    .replace(/\{@[\s\S]*?\}/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

interface ChatGptMessageNode {
  parent?: string | null;
  message?: {
    author?: { role?: string };
    content?: {
      content_type?: string;
      parts?: unknown[];
      text?: string;
    };
    metadata?: {
      is_visually_hidden_from_conversation?: boolean;
    };
  } | null;
}

interface ChatGptSharePayload {
  title?: string;
  linear_conversation?: ChatGptMessageNode[];
  mapping?: Record<string, ChatGptMessageNode>;
  current_node?: string;
}

function extractChatGptNodes(payload: ChatGptSharePayload): ChatGptMessageNode[] {
  if (Array.isArray(payload.linear_conversation) && payload.linear_conversation.length > 0) {
    return payload.linear_conversation;
  }
  if (payload.mapping && payload.current_node) {
    const chain: ChatGptMessageNode[] = [];
    const visited = new Set<string>();
    let cur: string | null | undefined = payload.current_node;
    while (cur && !visited.has(cur)) {
      visited.add(cur);
      const node: ChatGptMessageNode | undefined = payload.mapping[cur];
      if (!node) break;
      chain.push(node);
      cur = node.parent;
    }
    return chain.reverse();
  }
  return [];
}

async function tryFetchChatGptShareJson(
  url: string,
  maxChars: number
): Promise<string | null> {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (host !== "chatgpt.com" && host !== "chat.openai.com") {
    return null;
  }
  const match = parsed.pathname.match(/\/share\/(?:e\/)?([a-zA-Z0-9-]+)/);
  if (!match) {
    return null;
  }

  const shareId = match[1];
  const apiUrl = `https://chatgpt.com/backend-api/share/${shareId}`;
  const response = await fetchWithValidatedRedirects(apiUrl, {
    "User-Agent": BROWSER_USER_AGENT,
    Accept: "application/json",
    "Accept-Language": "en-US,en;q=0.9",
  });
  if (!response.ok) {
    return null;
  }
  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  if (!contentType.includes("application/json")) {
    return null;
  }

  const rawJson = await readLimitedText(response, MAX_JSON_BYTES);
  const payload = JSON.parse(rawJson) as ChatGptSharePayload;
  const nodes = extractChatGptNodes(payload);
  const turns: string[] = [];

  for (const node of nodes) {
    const msg = node?.message;
    if (!msg) continue;
    if (msg.metadata?.is_visually_hidden_from_conversation) continue;

    const role = msg.author?.role;
    if (role !== "user" && role !== "assistant") continue;

    const ctype = msg.content?.content_type || "text";
    if (ctype === "thoughts" || ctype === "reasoning_recap" || ctype === "system_error") {
      continue;
    }

    const parts = Array.isArray(msg.content?.parts)
      ? msg.content.parts.filter((p): p is string => typeof p === "string" && p.trim().length > 0)
      : [];
    const combined = cleanChatGptMarkup(
      parts.length > 0 ? parts.join("\n") : String(msg.content?.text || "")
    );

    if (
      !combined ||
      combined === "Original custom instructions no longer available" ||
      combined === "The output of this plugin was redacted."
    ) {
      continue;
    }

    turns.push(`${role === "user" ? "User" : "Assistant"}: ${combined}`);
  }

  const transcript = turns.join("\n\n").trim();
  if (transcript.length < 40) {
    return null;
  }

  const title = (payload.title || "Shared ChatGPT conversation").trim();
  return `Source: ${title}\nURL: ${url}\n\n${transcript.slice(0, maxChars)}`;
}

export async function fetchSharedConversation(
  rawUrl: string,
  maxChars = 8000
): Promise<string> {
  const url = (rawUrl || "").trim();
  if (!url) {
    throw new Error("Paste a shared conversation URL first.");
  }

  const clampedMaxChars = Math.max(2000, Math.min(24000, maxChars));

  await validatePublicHost(url);

  try {
    const chatGptText = await tryFetchChatGptShareJson(url, clampedMaxChars);
    if (chatGptText) {
      return chatGptText;
    }
  } catch {
    // Fall back to standard HTML extraction below
  }

  const response = await fetchWithValidatedRedirects(url, {
    "User-Agent": BROWSER_USER_AGENT,
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
  });

  if (!response.ok) {
    throw new Error(`Shared link returned HTTP ${response.status}.`);
  }

  const contentType = (response.headers.get("content-type") || "").toLowerCase();
  if (!contentType.includes("text/html")) {
    throw new Error("The shared link did not return an HTML conversation page.");
  }

  const html = await readLimitedText(response, MAX_HTML_BYTES);
  const $ = cheerio.load(html);
  const title = $("title").text().replace(/\s+/g, " ").trim() || "Shared conversation";

  $("script, style, noscript, svg, nav, footer").remove();
  const rawText = $("body").text() || $.root().text();
  const lines = rawText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const text = lines.join("\n");

  if (text.length < 200) {
    throw new Error(
      "The page did not expose readable conversation text. This platform may load the chat dynamically or require sign-in. Export the conversation as TXT/JSON and import that file instead."
    );
  }

  return `Source: ${title}\nURL: ${url}\n\n${text.slice(0, clampedMaxChars)}`;
}
