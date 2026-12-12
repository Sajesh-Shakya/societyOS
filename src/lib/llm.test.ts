import { describe, expect, it } from "vitest";
import { resolveLlmConfig } from "./llm";

const base = { OPENAI_API_KEY: "k", OPENAI_MODEL: "m", ALLOW_LLM_FALLBACK: "true" };

describe("resolveLlmConfig provider labelling", () => {
  it("prefers Nebius when key and model are set", () => {
    const c = resolveLlmConfig({ ...base, NEBIUS_API_KEY: "n", NEBIUS_MODEL_ID: "nm" });
    expect(c.provider).toBe("nebius-token-factory");
    expect(c.baseURL).toBe("https://api.tokenfactory.nebius.com/v1");
  });
  it("labels the ASI:One endpoint as asi-one, never as Nebius", () => {
    expect(resolveLlmConfig({ ...base, OPENAI_BASE_URL: "https://api.asi1.ai/v1" }).provider).toBe("asi-one");
  });
  it("does not trust look-alike hosts", () => {
    expect(resolveLlmConfig({ ...base, OPENAI_BASE_URL: "https://asi1.ai.evil.example/v1" }).provider).toBe("openai-compatible-fallback");
  });
  it("refuses to run with no provider configured", () => {
    expect(() => resolveLlmConfig({})).toThrow(/not configured/);
    expect(() => resolveLlmConfig({ ...base, ALLOW_LLM_FALLBACK: "false" })).toThrow(/not configured/);
  });
});
