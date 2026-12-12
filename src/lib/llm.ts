/**
 * Server-only LLM client (CLAUDE.md invariants #3 and #4).
 * Primary: Nebius Token Factory (NEBIUS_BASE_URL + NEBIUS_MODEL_ID). Every call is
 * hard-timed-out at 12s and returns REAL measured telemetry; nothing is ever faked.
 * Dev fallback: an OpenAI-compatible endpoint (OPENAI_*), only when ALLOW_LLM_FALLBACK=true,
 * and always labelled with its true provider so the badge never claims Nebius falsely.
 */
import type { Telemetry } from "./types";

export const LLM_TIMEOUT_MS = 12_000;
export const NEBIUS_DEFAULT_BASE_URL = "https://api.tokenfactory.nebius.com/v1";

const PLACEHOLDERS = new Set(["", "your-nebius-api-key", "your-active-nebius-model-id", "your-openai-api-key"]);

export class LlmConfigError extends Error {}
export class LlmTimeoutError extends Error {}

interface LlmConfig {
  provider: "nebius-token-factory" | "asi-one" | "openai-compatible-fallback";
  apiKey: string;
  baseURL: string;
  model: string;
}

const clean = (v: string | undefined) => {
  const t = (v ?? "").trim();
  return PLACEHOLDERS.has(t) ? "" : t;
};

export function resolveLlmConfig(env: Record<string, string | undefined> = process.env): LlmConfig {
  const nebiusKey = clean(env.NEBIUS_API_KEY);
  const nebiusModel = clean(env.NEBIUS_MODEL_ID) || clean(env.NEBIUS_MODEL);
  if (nebiusKey && nebiusModel) {
    return {
      provider: "nebius-token-factory",
      apiKey: nebiusKey,
      baseURL: (clean(env.NEBIUS_BASE_URL) || NEBIUS_DEFAULT_BASE_URL).replace(/\/+$/, ""),
      model: nebiusModel,
    };
  }
  const fbKey = clean(env.OPENAI_API_KEY);
  const fbModel = clean(env.OPENAI_MODEL);
  if (env.ALLOW_LLM_FALLBACK === "true" && fbKey && fbModel) {
    const fbBase = (clean(env.OPENAI_BASE_URL) || "https://api.openai.com/v1").replace(/\/+$/, "");
    return {
      // Labelled by the real endpoint host so the badge never claims a provider it isn't.
      provider: /^https:\/\/([^/]+\.)?asi1\.ai(\/|$)/.test(fbBase) ? "asi-one" : "openai-compatible-fallback",
      apiKey: fbKey,
      baseURL: fbBase,
      model: fbModel,
    };
  }
  throw new LlmConfigError(
    "LLM not configured: set NEBIUS_API_KEY and NEBIUS_MODEL_ID (Nebius Token Factory) in .env.local.",
  );
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface CompletionResult {
  text: string;
  telemetry: Telemetry;
}

export async function complete(
  messages: ChatMessage[],
  opts: { json?: boolean; maxTokens?: number; temperature?: number; timeoutMs?: number } = {},
): Promise<CompletionResult> {
  const cfg = resolveLlmConfig();
  const timeoutMs = opts.timeoutMs ?? LLM_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const started = performance.now();

  const body: Record<string, unknown> = {
    model: cfg.model,
    messages,
    temperature: opts.temperature ?? 0.2,
    max_tokens: opts.maxTokens ?? 1800,
  };
  if (opts.json) body.response_format = { type: "json_object" };

  try {
    const res = await fetch(`${cfg.baseURL}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`LLM HTTP ${res.status} (${cfg.provider}): ${detail.slice(0, 200)}`);
    }
    const data = (await res.json()) as {
      model?: string;
      usage?: { completion_tokens?: number };
      choices?: Array<{ message?: { content?: string } }>;
    };
    const latencyMs = Math.max(1, Math.round(performance.now() - started));
    const tokens = data.usage?.completion_tokens;
    return {
      text: data.choices?.[0]?.message?.content?.trim() ?? "",
      telemetry: {
        provider: cfg.provider,
        model: data.model || cfg.model,
        latencyMs,
        tokensPerSec: typeof tokens === "number" && tokens > 0 ? Number(((tokens / latencyMs) * 1000).toFixed(1)) : null,
      },
    };
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new LlmTimeoutError(`LLM request exceeded ${timeoutMs}ms`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

/** Parse JSON from a model reply, tolerating markdown fences or leading/trailing prose. */
export function parseJsonLoose(text: string): unknown {
  const stripped = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  try {
    return JSON.parse(stripped);
  } catch {
    const start = stripped.indexOf("{");
    const end = stripped.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(stripped.slice(start, end + 1));
    throw new Error("Model did not return valid JSON");
  }
}
