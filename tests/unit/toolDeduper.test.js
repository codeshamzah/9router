import { describe, it, expect } from "vitest";
import { dedupeTools } from "open-sse/utils/toolDeduper.js";

describe("toolDeduper – dedupeTools", () => {
  it("returns unchanged array when no tools", () => {
    expect(dedupeTools([])).toEqual({ tools: [], stripped: [] });
  });

  it("returns unchanged when input is null", () => {
    expect(dedupeTools(null)).toEqual({ tools: null, stripped: [] });
  });

  it("returns unchanged when no triggers match", () => {
    const tools = [
      { name: "customTool" },
      { name: "anotherTool" },
    ];
    const result = dedupeTools(tools);
    expect(result.tools).toHaveLength(2);
    expect(result.stripped).toEqual([]);
  });

  it("strips WebSearch/WebFetch when Exa MCP trigger is present", () => {
    const tools = [
      { name: "mcp__exa__web_search_exa" },
      { name: "WebSearch" },
      { name: "WebFetch" },
      { name: "mcp__workspace__web_fetch" },
      { name: "keepMe" },
    ];
    const result = dedupeTools(tools);
    expect(result.stripped).toContain("WebSearch");
    expect(result.stripped).toContain("WebFetch");
    expect(result.stripped).toContain("mcp__workspace__web_fetch");
    expect(result.tools.map(t => t.name)).toEqual(["mcp__exa__web_search_exa", "keepMe"]);
  });

  it("strips WebSearch/WebFetch when Tavily MCP trigger is present", () => {
    const tools = [
      { name: "mcp__tavily__tavily_search" },
      { name: "WebSearch" },
      { name: "keepMe" },
    ];
    const result = dedupeTools(tools);
    expect(result.stripped).toContain("WebSearch");
    expect(result.tools.map(t => t.name)).toEqual(["mcp__tavily__tavily_search", "keepMe"]);
  });

  it("strips Claude_in_Chrome tools when browser MCP trigger matches regex", () => {
    const tools = [
      { name: "mcp__browsermcp__navigate" },
      { name: "mcp__Claude_in_Chrome__do_something" },
      { name: "mcp__Claude_in_Chrome__another" },
    ];
    const result = dedupeTools(tools);
    expect(result.stripped).toContain("mcp__Claude_in_Chrome__do_something");
    expect(result.stripped).toContain("mcp__Claude_in_Chrome__another");
    expect(result.tools).toHaveLength(1);
  });

  it("handles function.name format (OpenAI style)", () => {
    const tools = [
      { function: { name: "mcp__exa__web_search_exa" } },
      { function: { name: "WebSearch" } },
    ];
    const result = dedupeTools(tools);
    expect(result.stripped).toContain("WebSearch");
  });

  it("does not strip trigger tools themselves", () => {
    const tools = [
      { name: "mcp__exa__web_search_exa" },
      { name: "mcp__exa__web_fetch_exa" },
    ];
    const result = dedupeTools(tools);
    expect(result.stripped).toEqual([]);
    expect(result.tools).toHaveLength(2);
  });
});
