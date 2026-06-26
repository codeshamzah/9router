/**
 * Shared utility functions for translator layer.
 *
 * Centralises small helpers that were previously duplicated across multiple
 * request/response translators (extractTextContent, tryParseJSON,
 * parseBase64DataURI, createOpenAIChunk, convertToolChoiceToOpenAI).
 */

// ---------------------------------------------------------------------------
// Text extraction
// ---------------------------------------------------------------------------

/**
 * Extract plain text from an OpenAI-style content value (string | content-block[]).
 * @param {string|Array} content
 * @param {string} [separator=""] - join separator between text blocks
 * @returns {string}
 */
export function extractTextContent(content, separator = "") {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.filter(c => c && c.type === "text").map(c => c.text || "").join(separator);
  }
  return "";
}

// ---------------------------------------------------------------------------
// JSON helpers
// ---------------------------------------------------------------------------

/**
 * Try to parse a JSON string, returning a fallback on failure.
 * @param {*} str   - value to parse (non-strings are returned as-is)
 * @param {*} [fallback=null] - value returned when parsing fails
 * @returns {*}
 */
export function tryParseJSON(str, fallback = null) {
  if (typeof str !== "string") return str ?? fallback;
  try {
    return JSON.parse(str);
  } catch {
    return fallback;
  }
}

// ---------------------------------------------------------------------------
// Base64 data-URI parsing
// ---------------------------------------------------------------------------

/**
 * Parse a `data:<mime>;base64,<data>` URI.
 * @param {string} url
 * @returns {{ mimeType: string, data: string } | null}
 */
export function parseBase64DataURI(url) {
  if (typeof url !== "string") return null;
  const match = url.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

// ---------------------------------------------------------------------------
// OpenAI chunk construction (response translators)
// ---------------------------------------------------------------------------

/**
 * Build a standard OpenAI `chat.completion.chunk` object.
 *
 * Every response translator (claude-to-openai, gemini-to-openai, …) builds
 * the same envelope; this helper removes the boilerplate.
 *
 * @param {object} state - translator state (uses responseId or messageId for id, model for model)
 * @param {object} delta - the `choices[0].delta` payload
 * @param {string|null} [finishReason=null]
 * @returns {object} OpenAI SSE chunk
 */
export function createOpenAIChunk(state, delta, finishReason = null) {
  return {
    id: state.responseId || `chatcmpl-${state.messageId}`,
    object: "chat.completion.chunk",
    created: state.created || Math.floor(Date.now() / 1000),
    model: state.model,
    choices: [{
      index: 0,
      delta,
      finish_reason: finishReason
    }]
  };
}

// ---------------------------------------------------------------------------
// Tool-choice conversion helpers
// ---------------------------------------------------------------------------

/**
 * Convert a Claude-style tool_choice object to OpenAI format.
 * Claude uses `{ type: "auto" | "any" | "tool", name?: string }`.
 * OpenAI uses `"auto" | "none" | "required" | { type: "function", function: { name } }`.
 *
 * @param {object|string} choice
 * @returns {string|object}
 */
export function convertToolChoiceToOpenAI(choice) {
  if (!choice) return "auto";
  if (typeof choice === "string") return choice;

  switch (choice.type) {
    case "auto": return "auto";
    case "any":  return "required";
    case "tool":
      return choice.name
        ? { type: "function", function: { name: choice.name } }
        : "auto";
    default: return "auto";
  }
}
