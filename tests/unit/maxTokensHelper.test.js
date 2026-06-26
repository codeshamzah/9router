import { describe, it, expect } from "vitest";
import { adjustMaxTokens } from "open-sse/translator/helpers/maxTokensHelper.js";

describe("maxTokensHelper – adjustMaxTokens", () => {
  it("returns default (64000) when body has no max_tokens", () => {
    expect(adjustMaxTokens({})).toBe(64000);
  });

  it("returns explicit max_tokens when set", () => {
    expect(adjustMaxTokens({ max_tokens: 8192 })).toBe(8192);
  });

  it("bumps max_tokens to 32000 when tools are present and max_tokens is low", () => {
    const result = adjustMaxTokens({ max_tokens: 1024, tools: [{ name: "tool1" }] });
    expect(result).toBe(32000);
  });

  it("does not reduce max_tokens when tools are present and already above min", () => {
    const result = adjustMaxTokens({ max_tokens: 50000, tools: [{ name: "tool1" }] });
    expect(result).toBe(50000);
  });

  it("does not bump max_tokens for empty tools array", () => {
    const result = adjustMaxTokens({ max_tokens: 1024, tools: [] });
    expect(result).toBe(1024);
  });

  it("adjusts max_tokens to budget_tokens + 1024 when thinking budget is high", () => {
    const result = adjustMaxTokens({
      max_tokens: 64000,
      thinking: { budget_tokens: 64000 },
    });
    expect(result).toBe(65024);
  });

  it("does not adjust when max_tokens already exceeds budget_tokens", () => {
    const result = adjustMaxTokens({
      max_tokens: 100000,
      thinking: { budget_tokens: 50000 },
    });
    expect(result).toBe(100000);
  });

  it("handles both tools and thinking budget simultaneously", () => {
    const result = adjustMaxTokens({
      max_tokens: 1024,
      tools: [{ name: "tool1" }],
      thinking: { budget_tokens: 40000 },
    });
    // tools bump to 32000, then thinking bumps to 41024
    expect(result).toBe(41024);
  });
});
