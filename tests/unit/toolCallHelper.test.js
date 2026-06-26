import { describe, it, expect } from "vitest";
import {
  generateToolCallId,
  ensureToolCallIds,
  getToolCallIds,
  hasToolResults,
  fixMissingToolResponses,
} from "open-sse/translator/helpers/toolCallHelper.js";

describe("toolCallHelper", () => {
  describe("generateToolCallId", () => {
    it("produces deterministic ID from indices", () => {
      expect(generateToolCallId(0, 0)).toBe("call_msg0_tc0");
    });

    it("includes sanitized tool name", () => {
      expect(generateToolCallId(1, 2, "read_file")).toBe("call_msg1_tc2_read_file");
    });

    it("strips invalid chars from tool name", () => {
      expect(generateToolCallId(0, 0, "tool@name!")).toBe("call_msg0_tc0_toolname");
    });

    it("defaults indices to 0", () => {
      expect(generateToolCallId()).toBe("call_msg0_tc0");
    });
  });

  describe("ensureToolCallIds", () => {
    it("returns body unchanged if no messages", () => {
      const body = {};
      expect(ensureToolCallIds(body)).toBe(body);
    });

    it("assigns ID to tool_call with missing id", () => {
      const body = {
        messages: [
          {
            role: "assistant",
            tool_calls: [{ function: { name: "read", arguments: "{}" } }],
          },
        ],
      };
      ensureToolCallIds(body);
      expect(body.messages[0].tool_calls[0].id).toBe("call_msg0_tc0_read");
      expect(body.messages[0].tool_calls[0].type).toBe("function");
    });

    it("keeps valid ID unchanged", () => {
      const body = {
        messages: [
          {
            role: "assistant",
            tool_calls: [{ id: "valid-id_123", function: { name: "read", arguments: "{}" } }],
          },
        ],
      };
      ensureToolCallIds(body);
      expect(body.messages[0].tool_calls[0].id).toBe("valid-id_123");
    });

    it("sanitizes invalid ID characters", () => {
      const body = {
        messages: [
          {
            role: "assistant",
            tool_calls: [{ id: "id@with#bad$chars", function: { name: "tool" } }],
          },
        ],
      };
      ensureToolCallIds(body);
      expect(body.messages[0].tool_calls[0].id).toBe("idwithbadchars");
    });

    it("stringifies object arguments", () => {
      const body = {
        messages: [
          {
            role: "assistant",
            tool_calls: [{ id: "tc1", function: { name: "tool", arguments: { key: "val" } } }],
          },
        ],
      };
      ensureToolCallIds(body);
      expect(body.messages[0].tool_calls[0].function.arguments).toBe('{"key":"val"}');
    });

    it("sanitizes tool_call_id in tool messages", () => {
      const body = {
        messages: [
          { role: "tool", tool_call_id: "bad@id!", content: "result" },
        ],
      };
      ensureToolCallIds(body);
      expect(body.messages[0].tool_call_id).toBe("badid");
    });

    it("sanitizes tool_use id in content blocks", () => {
      const body = {
        messages: [
          {
            role: "assistant",
            content: [{ type: "tool_use", id: "bad!id", name: "tool" }],
          },
        ],
      };
      ensureToolCallIds(body);
      expect(body.messages[0].content[0].id).toBe("badid");
    });

    it("sanitizes tool_result tool_use_id in content blocks", () => {
      const body = {
        messages: [
          {
            role: "user",
            content: [{ type: "tool_result", tool_use_id: "bad@id" }],
          },
        ],
      };
      ensureToolCallIds(body);
      expect(body.messages[0].content[0].tool_use_id).toBe("badid");
    });
  });

  describe("getToolCallIds", () => {
    it("returns empty for non-assistant messages", () => {
      expect(getToolCallIds({ role: "user" })).toEqual([]);
    });

    it("extracts ids from OpenAI tool_calls format", () => {
      const msg = {
        role: "assistant",
        tool_calls: [{ id: "tc1" }, { id: "tc2" }],
      };
      expect(getToolCallIds(msg)).toEqual(["tc1", "tc2"]);
    });

    it("extracts ids from Claude tool_use content blocks", () => {
      const msg = {
        role: "assistant",
        content: [
          { type: "text", text: "hi" },
          { type: "tool_use", id: "tu1" },
        ],
      };
      expect(getToolCallIds(msg)).toEqual(["tu1"]);
    });

    it("extracts from both formats simultaneously", () => {
      const msg = {
        role: "assistant",
        tool_calls: [{ id: "tc1" }],
        content: [{ type: "tool_use", id: "tu1" }],
      };
      expect(getToolCallIds(msg)).toEqual(["tc1", "tu1"]);
    });
  });

  describe("hasToolResults", () => {
    it("returns false for null message", () => {
      expect(hasToolResults(null, ["tc1"])).toBe(false);
    });

    it("returns false for empty toolCallIds", () => {
      expect(hasToolResults({ role: "tool", tool_call_id: "tc1" }, [])).toBe(false);
    });

    it("matches OpenAI tool message format", () => {
      const msg = { role: "tool", tool_call_id: "tc1" };
      expect(hasToolResults(msg, ["tc1"])).toBe(true);
      expect(hasToolResults(msg, ["tc2"])).toBe(false);
    });

    it("matches Claude tool_result in user message", () => {
      const msg = {
        role: "user",
        content: [{ type: "tool_result", tool_use_id: "tu1" }],
      };
      expect(hasToolResults(msg, ["tu1"])).toBe(true);
      expect(hasToolResults(msg, ["tu2"])).toBe(false);
    });
  });

  describe("fixMissingToolResponses", () => {
    it("returns body unchanged if no messages", () => {
      const body = {};
      expect(fixMissingToolResponses(body)).toBe(body);
    });

    it("inserts tool response when next message lacks tool_result", () => {
      const body = {
        messages: [
          {
            role: "assistant",
            tool_calls: [{ id: "tc1" }],
          },
          { role: "user", content: "hi" },
        ],
      };
      fixMissingToolResponses(body);
      expect(body.messages).toHaveLength(3);
      expect(body.messages[1]).toEqual({
        role: "tool",
        tool_call_id: "tc1",
        content: "",
      });
    });

    it("does not insert if next message already has tool_result", () => {
      const body = {
        messages: [
          {
            role: "assistant",
            tool_calls: [{ id: "tc1" }],
          },
          { role: "tool", tool_call_id: "tc1", content: "ok" },
        ],
      };
      fixMissingToolResponses(body);
      expect(body.messages).toHaveLength(2);
    });

    it("inserts multiple tool responses for multiple tool_calls", () => {
      const body = {
        messages: [
          {
            role: "assistant",
            tool_calls: [{ id: "tc1" }, { id: "tc2" }],
          },
          { role: "user", content: "hi" },
        ],
      };
      fixMissingToolResponses(body);
      expect(body.messages).toHaveLength(4);
      expect(body.messages[1].tool_call_id).toBe("tc1");
      expect(body.messages[2].tool_call_id).toBe("tc2");
    });
  });
});
