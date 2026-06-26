import { describe, it, expect } from "vitest";
import { detectClientTool, isNativePassthrough } from "open-sse/utils/clientDetector.js";

describe("clientDetector", () => {
  describe("detectClientTool", () => {
    it("returns null for empty headers", () => {
      expect(detectClientTool({}, {})).toBeNull();
    });

    it("detects claude via user-agent containing 'claude-cli'", () => {
      expect(detectClientTool({ "user-agent": "claude-cli/1.0" })).toBe("claude");
    });

    it("detects claude via user-agent containing 'claude-code'", () => {
      expect(detectClientTool({ "user-agent": "claude-code/2.0" })).toBe("claude");
    });

    it("detects claude via x-app header set to 'cli'", () => {
      expect(detectClientTool({ "x-app": "CLI" })).toBe("claude");
    });

    it("detects gemini-cli via user-agent", () => {
      expect(detectClientTool({ "user-agent": "gemini-cli/0.1" })).toBe("gemini-cli");
    });

    it("detects codex via user-agent", () => {
      expect(detectClientTool({ "user-agent": "codex-cli/1.0" })).toBe("codex");
    });

    it("detects deepseek-tui via user-agent", () => {
      expect(detectClientTool({ "user-agent": "deepseek-tui/0.5" })).toBe("deepseek-tui");
    });

    it("detects antigravity via body.userAgent", () => {
      expect(detectClientTool({}, { userAgent: "antigravity" })).toBe("antigravity");
    });

    it("detects github-copilot via user-agent containing 'githubcopilotchat'", () => {
      expect(detectClientTool({ "user-agent": "GithubCopilotChat/1.0" })).toBe("github-copilot");
    });

    it("detects github-copilot via openai-intent header", () => {
      expect(detectClientTool({ "openai-intent": "conversation-panel" })).toBe("github-copilot");
    });

    it("detects github-copilot via x-initiator header", () => {
      expect(detectClientTool({ "x-initiator": "user" })).toBe("github-copilot");
    });

    it("prioritizes antigravity body check over header checks", () => {
      expect(
        detectClientTool({ "user-agent": "claude-cli" }, { userAgent: "antigravity" })
      ).toBe("antigravity");
    });
  });

  describe("isNativePassthrough", () => {
    it("returns false when clientTool is null", () => {
      expect(isNativePassthrough(null, "claude")).toBe(false);
    });

    it("returns true for claude + claude provider", () => {
      expect(isNativePassthrough("claude", "claude")).toBe(true);
    });

    it("returns true for claude + anthropic provider", () => {
      expect(isNativePassthrough("claude", "anthropic")).toBe(true);
    });

    it("returns true for claude + anthropic-compatible-xxx variant", () => {
      expect(isNativePassthrough("claude", "anthropic-compatible-glm")).toBe(true);
    });

    it("returns false for claude + openai provider", () => {
      expect(isNativePassthrough("claude", "openai")).toBe(false);
    });

    it("returns true for gemini-cli + gemini-cli provider", () => {
      expect(isNativePassthrough("gemini-cli", "gemini-cli")).toBe(true);
    });

    it("returns false for unknown client tool", () => {
      expect(isNativePassthrough("unknown-tool", "claude")).toBe(false);
    });

    it("returns true for codex + codex provider", () => {
      expect(isNativePassthrough("codex", "codex")).toBe(true);
    });
  });
});
