import "server-only";
import { z } from "zod";
import { env } from "../env";

export const LLM_TIMEOUT_MS = 12_000;

export interface ChatMessage {
  role: "system" | "user";
  content: string;
}

export interface AiTelemetry {
  provider: string;
  model: string;
  /** Measured wall-clock time of the call. Never estimated. */
  latencyMs: number;
  completionTokens: number | null;
  outcome: "ok" | "mock" | "fallback_timeout" | "fallback_invalid" | "fallback_error";
}

export interface Completion {
  text: string;
  provider: string;
  model: string;
  completionTokens: number | null;
}

export interface AiProvider {
  readonly name: string;
  complete(messages: ChatMessage[], opts: { json?: boolean; maxTokens: number }): Promise<Completion>;
}

export class AiTimeoutError extends Error {}

export interface LiveConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
  label: string;
}

/** Null means "use the mock": MOCK_AI=1, or no key/model configured. */
export function resolveLiveConfig(): LiveConfig | null {
  if (env("MOCK_AI") === "1") return null;
  const apiKey = env("LLM_API_KEY");
  const model = env("LLM_MODEL");
  if (!apiKey || !model) return null;
  const baseUrl = (env("LLM_BASE_URL") || "https://api.openai.com/v1").replace(/\/+$/, "");
  // The base URL is operator configuration, not user input, but it still must be HTTPS.
  if (!/^https:\/\//i.test(baseUrl) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(baseUrl)) return null;
  if (!URL.canParse(baseUrl)) return null;
  return { apiKey, baseUrl, model, label: env("LLM_PROVIDER") || new URL(baseUrl).hostname };
}

/** Only the fields we read; anything malformed becomes a provider error and the caller falls back. */
const completionResponseSchema = z.object({
  model: z.string().max(120).optional().catch(undefined),
  usage: z.object({ completion_tokens: z.number().int().nonnegative().optional().catch(undefined) }).optional().catch(undefined),
  choices: z.array(z.object({ message: z.object({ content: z.string().nullish() }) })),
});

export function openAiCompatible(config: LiveConfig, timeoutMs = LLM_TIMEOUT_MS): AiProvider {
  return {
    name: config.label,
    async complete(messages, opts) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(`${config.baseUrl}/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
          body: JSON.stringify({
            model: config.model,
            messages,
            temperature: 0.1,
            max_tokens: opts.maxTokens,
            ...(opts.json ? { response_format: { type: "json_object" } } : {}),
          }),
          signal: controller.signal,
        });
        // The response body may echo the request; never put it in an error message or log.
        if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
        const data = completionResponseSchema.parse(await res.json());
        return {
          text: data.choices[0]?.message.content?.trim() ?? "",
          provider: config.label,
          model: data.model || config.model,
          completionTokens: data.usage?.completion_tokens ?? null,
        };
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw new AiTimeoutError(`LLM exceeded ${timeoutMs}ms`);
        throw error;
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

export function liveProvider(): AiProvider | null {
  const config = resolveLiveConfig();
  return config ? openAiCompatible(config) : null;
}

/** Parses a model reply as JSON, tolerating code fences and surrounding prose. */
export function parseJsonLoose(text: string): unknown {
  const stripped = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "").trim();
  try {
    return JSON.parse(stripped);
  } catch {
    const start = stripped.indexOf("{");
    const end = stripped.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(stripped.slice(start, end + 1));
    throw new Error("Model did not return JSON");
  }
}

export const MOCK_TELEMETRY = { provider: "mock", model: "heuristic-v1", completionTokens: null } as const;
