import { describe, it, expect } from "vitest";
import {
  buildErrorBody,
  errorResponse,
  writeStreamError,
  parseUpstreamError,
  createErrorResult,
  unavailableResponse,
  formatProviderError,
} from "open-sse/utils/error.js";

describe("error utils", () => {
  describe("buildErrorBody", () => {
    it("returns OpenAI-compatible structure for known status", () => {
      const body = buildErrorBody(401, "bad key");
      expect(body).toEqual({
        error: {
          message: "bad key",
          type: "authentication_error",
          code: "invalid_api_key",
        },
      });
    });

    it("uses default message when message is empty", () => {
      const body = buildErrorBody(429, "");
      expect(body.error.message).toBe("Rate limit exceeded");
    });

    it("handles unknown 4xx status", () => {
      const body = buildErrorBody(418, "teapot");
      expect(body.error.type).toBe("invalid_request_error");
      expect(body.error.code).toBe("");
    });

    it("handles unknown 5xx status", () => {
      const body = buildErrorBody(599, "weird");
      expect(body.error.type).toBe("server_error");
      expect(body.error.code).toBe("internal_server_error");
    });

    it("falls back to 'An error occurred' when no message or default", () => {
      const body = buildErrorBody(418, "");
      expect(body.error.message).toBe("An error occurred");
    });
  });

  describe("errorResponse", () => {
    it("returns a Response with correct status", () => {
      const res = errorResponse(404, "not found");
      expect(res.status).toBe(404);
    });

    it("returns JSON content type with CORS header", async () => {
      const res = errorResponse(500, "oops");
      expect(res.headers.get("Content-Type")).toBe("application/json");
      expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    });

    it("body matches buildErrorBody output", async () => {
      const res = errorResponse(401, "denied");
      const json = await res.json();
      expect(json).toEqual(buildErrorBody(401, "denied"));
    });
  });

  describe("writeStreamError", () => {
    it("writes SSE-formatted error to writer", async () => {
      const chunks = [];
      const writer = {
        write: async (chunk) => chunks.push(chunk),
      };

      await writeStreamError(writer, 500, "oops");
      expect(chunks).toHaveLength(1);

      const text = new TextDecoder().decode(chunks[0]);
      expect(text).toMatch(/^data: /);
      expect(text).toMatch(/\n\n$/);

      const json = JSON.parse(text.replace(/^data: /, "").trim());
      expect(json.error.message).toBe("oops");
    });
  });

  describe("parseUpstreamError", () => {
    it("parses JSON error body", async () => {
      const response = new Response(JSON.stringify({ error: { message: "quota" } }), {
        status: 429,
      });
      const result = await parseUpstreamError(response);
      expect(result.statusCode).toBe(429);
      expect(result.message).toBe("quota");
    });

    it("falls back to plain text body", async () => {
      const response = new Response("plain error text", { status: 500 });
      const result = await parseUpstreamError(response);
      expect(result.statusCode).toBe(500);
      expect(result.message).toBe("plain error text");
    });

    it("uses default message when body is empty", async () => {
      const response = new Response("", { status: 503 });
      const result = await parseUpstreamError(response);
      expect(result.statusCode).toBe(503);
      expect(result.message).toBe("Service temporarily unavailable");
    });

    it("uses executor.parseError when provided", async () => {
      const response = new Response("{}", { status: 429 });
      const executor = {
        parseError: () => ({ status: 429, message: "custom parse", resetsAtMs: 12345 }),
      };
      const result = await parseUpstreamError(response, executor);
      expect(result.message).toBe("custom parse");
      expect(result.resetsAtMs).toBe(12345);
    });

    it("falls through when executor.parseError throws", async () => {
      const response = new Response(JSON.stringify({ message: "fallback" }), { status: 500 });
      const executor = {
        parseError: () => { throw new Error("boom"); },
      };
      const result = await parseUpstreamError(response, executor);
      expect(result.message).toBe("fallback");
    });
  });

  describe("createErrorResult", () => {
    it("returns success:false with Response", () => {
      const result = createErrorResult(400, "bad");
      expect(result.success).toBe(false);
      expect(result.status).toBe(400);
      expect(result.error).toBe("bad");
      expect(result.response).toBeInstanceOf(Response);
    });

    it("includes resetsAtMs when provided", () => {
      const result = createErrorResult(429, "limit", 999);
      expect(result.resetsAtMs).toBe(999);
    });
  });

  describe("unavailableResponse", () => {
    it("returns Response with Retry-After header", () => {
      const future = new Date(Date.now() + 60_000).toISOString();
      const res = unavailableResponse(429, "All accounts limited", future, "reset after 1m");
      expect(res.status).toBe(429);
      const retryAfter = parseInt(res.headers.get("Retry-After"), 10);
      expect(retryAfter).toBeGreaterThan(0);
      expect(retryAfter).toBeLessThanOrEqual(61);
    });

    it("includes human-readable message in body", async () => {
      const future = new Date(Date.now() + 30_000).toISOString();
      const res = unavailableResponse(503, "rate limited", future, "reset after 30s");
      const json = await res.json();
      expect(json.error.message).toContain("reset after 30s");
    });
  });

  describe("formatProviderError", () => {
    it("formats error with status code", () => {
      const err = new Error("connection failed");
      const msg = formatProviderError(err, "openai", "gpt-4", 502);
      expect(msg).toBe("[502]: connection failed");
    });

    it("includes cause code when present", () => {
      const err = new Error("fetch error");
      err.cause = { code: "ECONNRESET" };
      const msg = formatProviderError(err, "openai", "gpt-4", 502);
      expect(msg).toBe("[502]: fetch error (cause: ECONNRESET)");
    });

    it("includes cause message when present", () => {
      const err = new Error("fetch error");
      err.cause = { message: "socket hang up" };
      const msg = formatProviderError(err, "openai", "gpt-4", 502);
      expect(msg).toBe("[502]: fetch error (cause: socket hang up)");
    });

    it("includes both cause code and message", () => {
      const err = new Error("fail");
      err.cause = { code: "UND_ERR", message: "socket error" };
      const msg = formatProviderError(err, "openai", "gpt-4", 502);
      expect(msg).toBe("[502]: fail (cause: UND_ERR: socket error)");
    });

    it("uses FETCH_FAILED as default code", () => {
      const err = new Error("unknown");
      const msg = formatProviderError(err, "openai", "gpt-4", null);
      expect(msg).toBe("[FETCH_FAILED]: unknown");
    });

    it("uses error.code when statusCode is falsy", () => {
      const err = new Error("timeout");
      err.code = "ETIMEDOUT";
      const msg = formatProviderError(err, "openai", "gpt-4", 0);
      expect(msg).toBe("[ETIMEDOUT]: timeout");
    });
  });
});
