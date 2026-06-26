import { describe, it, expect } from "vitest";
import {
  isXaiModel,
  normalizeProviderId,
  normalizeProviderSpecificData,
} from "../../src/lib/providerNormalization.js";

describe("providerNormalization", () => {
  describe("isXaiModel", () => {
    it("detects grok- prefix (lowercase)", () => {
      expect(isXaiModel("grok-beta")).toBe(true);
    });

    it("detects grok_ prefix (underscore)", () => {
      expect(isXaiModel("grok_2")).toBe(true);
    });

    it("is case-insensitive", () => {
      expect(isXaiModel("Grok-Beta")).toBe(true);
      expect(isXaiModel("GROK_3")).toBe(true);
    });

    it("trims whitespace", () => {
      expect(isXaiModel("  grok-beta  ")).toBe(true);
    });

    it("rejects non-grok models", () => {
      expect(isXaiModel("claude-3")).toBe(false);
      expect(isXaiModel("gpt-4")).toBe(false);
    });

    it("rejects non-string input", () => {
      expect(isXaiModel(null)).toBe(false);
      expect(isXaiModel(undefined)).toBe(false);
      expect(isXaiModel(42)).toBe(false);
    });

    it("rejects bare 'grok' without separator", () => {
      expect(isXaiModel("grok")).toBe(false);
    });
  });

  describe("normalizeProviderId", () => {
    it("returns non-string input unchanged", () => {
      expect(normalizeProviderId(null)).toBe(null);
      expect(normalizeProviderId(42)).toBe(42);
    });

    it("returns the id if it matches an AI_PROVIDERS key directly", () => {
      // "openai" is a known provider key
      const result = normalizeProviderId("openai");
      expect(result).toBe("openai");
    });

    it("trims whitespace before lookup", () => {
      const result = normalizeProviderId("  openai  ");
      expect(result).toBe("openai");
    });

    it("returns trimmed input if no match found", () => {
      const result = normalizeProviderId("totally-unknown-provider");
      expect(result).toBe("totally-unknown-provider");
    });
  });

  describe("normalizeProviderSpecificData", () => {
    it("returns null when no relevant data", () => {
      expect(normalizeProviderSpecificData("openai", {})).toBe(null);
    });

    it("returns null when providerSpecificData is null", () => {
      expect(normalizeProviderSpecificData("openai", {}, null)).toBe(null);
    });

    it("passes through non-ollama provider data unchanged", () => {
      const psd = { apiKey: "test" };
      const result = normalizeProviderSpecificData("openai", {}, psd);
      expect(result).toEqual({ apiKey: "test" });
    });

    it("extracts baseUrl from providerSpecificData for ollama-local", () => {
      const psd = { baseUrl: "http://localhost:11434" };
      const result = normalizeProviderSpecificData("ollama-local", {}, psd);
      expect(result).toEqual({ baseUrl: "http://localhost:11434" });
    });

    it("falls back to body.baseUrl for ollama-local", () => {
      const body = { baseUrl: "http://localhost:11434" };
      const result = normalizeProviderSpecificData("ollama-local", body, {});
      expect(result).toEqual({ baseUrl: "http://localhost:11434" });
    });

    it("falls back to body.baseURL for ollama-local", () => {
      const body = { baseURL: "http://localhost:11434" };
      const result = normalizeProviderSpecificData("ollama-local", body, {});
      expect(result).toEqual({ baseUrl: "http://localhost:11434" });
    });

    it("falls back to body.ollamaHostUrl for ollama-local", () => {
      const body = { ollamaHostUrl: "http://myhost:11434" };
      const result = normalizeProviderSpecificData("ollama-local", body, {});
      expect(result).toEqual({ baseUrl: "http://myhost:11434" });
    });

    it("trims baseUrl whitespace for ollama-local", () => {
      const psd = { baseUrl: "  http://localhost:11434  " };
      const result = normalizeProviderSpecificData("ollama-local", {}, psd);
      expect(result).toEqual({ baseUrl: "http://localhost:11434" });
    });

    it("does not overwrite whitespace-only baseUrl from PSD for ollama-local", () => {
      const result = normalizeProviderSpecificData("ollama-local", {}, { baseUrl: "   " });
      // PSD key is preserved (spread), but the trimmed value is empty so no update occurs
      expect(result).toEqual({ baseUrl: "   " });
    });
  });
});
