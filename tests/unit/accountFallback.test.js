import { describe, it, expect, vi, afterEach } from "vitest";
import {
  getQuotaCooldown,
  checkFallbackError,
  isAccountUnavailable,
  getUnavailableUntil,
  getEarliestRateLimitedUntil,
  formatRetryAfter,
  MODEL_LOCK_PREFIX,
  MODEL_LOCK_ALL,
  getModelLockKey,
  isModelLockActive,
  getEarliestModelLockUntil,
  buildModelLockUpdate,
  buildClearModelLocksUpdate,
  filterAvailableAccounts,
  resetAccountState,
  applyErrorState,
} from "open-sse/services/accountFallback.js";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("accountFallback", () => {
  describe("getQuotaCooldown", () => {
    it("returns base (2000) for level 0 or 1", () => {
      expect(getQuotaCooldown(0)).toBe(2000);
      expect(getQuotaCooldown(1)).toBe(2000);
    });

    it("doubles for each level", () => {
      expect(getQuotaCooldown(2)).toBe(4000);
      expect(getQuotaCooldown(3)).toBe(8000);
    });

    it("caps at max (5 min = 300000)", () => {
      expect(getQuotaCooldown(100)).toBe(300000);
    });
  });

  describe("checkFallbackError", () => {
    it("matches text-based rate limit rule", () => {
      const result = checkFallbackError(200, "Rate limit exceeded");
      expect(result.shouldFallback).toBe(true);
      expect(result.newBackoffLevel).toBe(1);
    });

    it("matches text-based 'too many requests'", () => {
      const result = checkFallbackError(200, "Too Many Requests");
      expect(result.shouldFallback).toBe(true);
      expect(result.newBackoffLevel).toBe(1);
    });

    it("matches 'no credentials' text rule with long cooldown", () => {
      const result = checkFallbackError(200, "No credentials found");
      expect(result.shouldFallback).toBe(true);
      expect(result.cooldownMs).toBe(120000);
    });

    it("matches status 429 with backoff", () => {
      const result = checkFallbackError(429, "");
      expect(result.shouldFallback).toBe(true);
      expect(result.newBackoffLevel).toBe(1);
    });

    it("matches status 401 with long cooldown", () => {
      const result = checkFallbackError(401, "");
      expect(result.shouldFallback).toBe(true);
      expect(result.cooldownMs).toBe(120000);
    });

    it("returns transient cooldown for unknown error", () => {
      const result = checkFallbackError(500, "something weird");
      expect(result.shouldFallback).toBe(true);
      expect(result.cooldownMs).toBe(30000);
    });

    it("increments backoff level for exponential errors", () => {
      const r1 = checkFallbackError(429, "", 0);
      expect(r1.newBackoffLevel).toBe(1);
      const r2 = checkFallbackError(429, "", 5);
      expect(r2.newBackoffLevel).toBe(6);
    });

    it("caps backoff level at maxLevel", () => {
      const result = checkFallbackError(429, "", 15);
      expect(result.newBackoffLevel).toBe(15);
    });

    it("handles non-string errorText (object)", () => {
      const result = checkFallbackError(200, { message: "rate limit hit" });
      expect(result.shouldFallback).toBe(true);
      expect(result.newBackoffLevel).toBe(1);
    });
  });

  describe("isAccountUnavailable", () => {
    it("returns false for null", () => {
      expect(isAccountUnavailable(null)).toBe(false);
    });

    it("returns false for past timestamp", () => {
      const past = new Date(Date.now() - 10000).toISOString();
      expect(isAccountUnavailable(past)).toBe(false);
    });

    it("returns true for future timestamp", () => {
      const future = new Date(Date.now() + 60000).toISOString();
      expect(isAccountUnavailable(future)).toBe(true);
    });
  });

  describe("getUnavailableUntil", () => {
    it("returns ISO string in the future", () => {
      const result = getUnavailableUntil(5000);
      const ts = new Date(result).getTime();
      expect(ts).toBeGreaterThan(Date.now() - 1000);
      expect(ts).toBeLessThanOrEqual(Date.now() + 6000);
    });
  });

  describe("getEarliestRateLimitedUntil", () => {
    it("returns null for empty array", () => {
      expect(getEarliestRateLimitedUntil([])).toBeNull();
    });

    it("returns null when all limits are in the past", () => {
      const past = new Date(Date.now() - 10000).toISOString();
      expect(getEarliestRateLimitedUntil([{ rateLimitedUntil: past }])).toBeNull();
    });

    it("returns earliest future timestamp", () => {
      const soon = new Date(Date.now() + 10000).toISOString();
      const later = new Date(Date.now() + 60000).toISOString();
      const result = getEarliestRateLimitedUntil([
        { rateLimitedUntil: later },
        { rateLimitedUntil: soon },
        {},
      ]);
      expect(result).toBe(soon);
    });
  });

  describe("formatRetryAfter", () => {
    it("returns empty string for null", () => {
      expect(formatRetryAfter(null)).toBe("");
    });

    it("returns 'reset after 0s' for past timestamp", () => {
      const past = new Date(Date.now() - 1000).toISOString();
      expect(formatRetryAfter(past)).toBe("reset after 0s");
    });

    it("formats seconds only", () => {
      const future = new Date(Date.now() + 5000).toISOString();
      const result = formatRetryAfter(future);
      expect(result).toMatch(/^reset after \d+s$/);
    });

    it("formats minutes and seconds", () => {
      const future = new Date(Date.now() + 90000).toISOString();
      const result = formatRetryAfter(future);
      expect(result).toMatch(/^reset after 1m \d+s$/);
    });

    it("formats hours, minutes, and seconds", () => {
      const future = new Date(Date.now() + 3661000).toISOString();
      const result = formatRetryAfter(future);
      expect(result).toMatch(/^reset after 1h \d+m/);
    });
  });

  describe("model lock helpers", () => {
    it("getModelLockKey returns prefixed key", () => {
      expect(getModelLockKey("gpt-4")).toBe("modelLock_gpt-4");
    });

    it("getModelLockKey returns __all key for null model", () => {
      expect(getModelLockKey(null)).toBe("modelLock___all");
    });

    it("MODEL_LOCK_ALL constant is correct", () => {
      expect(MODEL_LOCK_ALL).toBe("modelLock___all");
    });

    it("isModelLockActive returns false when no lock", () => {
      expect(isModelLockActive({}, "gpt-4")).toBe(false);
    });

    it("isModelLockActive returns true for active lock", () => {
      const future = new Date(Date.now() + 60000).toISOString();
      const conn = { "modelLock_gpt-4": future };
      expect(isModelLockActive(conn, "gpt-4")).toBe(true);
    });

    it("isModelLockActive returns false for expired lock", () => {
      const past = new Date(Date.now() - 1000).toISOString();
      const conn = { "modelLock_gpt-4": past };
      expect(isModelLockActive(conn, "gpt-4")).toBe(false);
    });

    it("isModelLockActive falls back to __all lock", () => {
      const future = new Date(Date.now() + 60000).toISOString();
      const conn = { "modelLock___all": future };
      expect(isModelLockActive(conn, "gpt-4")).toBe(true);
    });

    it("getEarliestModelLockUntil returns null for empty connection", () => {
      expect(getEarliestModelLockUntil({})).toBeNull();
      expect(getEarliestModelLockUntil(null)).toBeNull();
    });

    it("getEarliestModelLockUntil returns earliest active lock", () => {
      const soon = new Date(Date.now() + 10000).toISOString();
      const later = new Date(Date.now() + 60000).toISOString();
      const conn = {
        "modelLock_gpt-4": later,
        "modelLock_claude": soon,
      };
      expect(getEarliestModelLockUntil(conn)).toBe(soon);
    });

    it("buildModelLockUpdate returns correct update object", () => {
      const update = buildModelLockUpdate("gpt-4", 5000);
      expect(update).toHaveProperty("modelLock_gpt-4");
      const expiry = new Date(update["modelLock_gpt-4"]).getTime();
      expect(expiry).toBeGreaterThan(Date.now());
    });

    it("buildClearModelLocksUpdate clears all model locks", () => {
      const conn = {
        "modelLock_gpt-4": "2025-01-01T00:00:00Z",
        "modelLock___all": "2025-01-01T00:00:00Z",
        otherField: "keep",
      };
      const cleared = buildClearModelLocksUpdate(conn);
      expect(cleared).toEqual({
        "modelLock_gpt-4": null,
        "modelLock___all": null,
      });
    });
  });

  describe("filterAvailableAccounts", () => {
    it("returns all accounts when none are rate limited", () => {
      const accounts = [{ id: "a" }, { id: "b" }];
      expect(filterAvailableAccounts(accounts)).toHaveLength(2);
    });

    it("excludes accounts with future rateLimitedUntil", () => {
      const future = new Date(Date.now() + 60000).toISOString();
      const accounts = [
        { id: "a", rateLimitedUntil: future },
        { id: "b" },
      ];
      expect(filterAvailableAccounts(accounts)).toHaveLength(1);
      expect(filterAvailableAccounts(accounts)[0].id).toBe("b");
    });

    it("includes accounts with past rateLimitedUntil", () => {
      const past = new Date(Date.now() - 1000).toISOString();
      const accounts = [{ id: "a", rateLimitedUntil: past }];
      expect(filterAvailableAccounts(accounts)).toHaveLength(1);
    });

    it("excludes specified ID", () => {
      const accounts = [{ id: "a" }, { id: "b" }];
      expect(filterAvailableAccounts(accounts, "a")).toHaveLength(1);
    });
  });

  describe("resetAccountState", () => {
    it("returns null for null input", () => {
      expect(resetAccountState(null)).toBeNull();
    });

    it("clears error state", () => {
      const account = {
        id: "a",
        rateLimitedUntil: "2025-01-01T00:00:00Z",
        backoffLevel: 5,
        lastError: { status: 429, message: "rate limited" },
        status: "error",
      };
      const result = resetAccountState(account);
      expect(result.rateLimitedUntil).toBeNull();
      expect(result.backoffLevel).toBe(0);
      expect(result.lastError).toBeNull();
      expect(result.status).toBe("active");
      expect(result.id).toBe("a");
    });
  });

  describe("applyErrorState", () => {
    it("returns null for null input", () => {
      expect(applyErrorState(null, 429, "rate limited")).toBeNull();
    });

    it("applies error state with cooldown", () => {
      const account = { id: "a", backoffLevel: 0 };
      const result = applyErrorState(account, 429, "rate limited");
      expect(result.status).toBe("error");
      expect(result.rateLimitedUntil).toBeTruthy();
      expect(result.lastError.status).toBe(429);
      expect(result.lastError.message).toBe("rate limited");
    });

    it("increments backoff level on 429", () => {
      const account = { id: "a", backoffLevel: 2 };
      const result = applyErrorState(account, 429, "");
      expect(result.backoffLevel).toBeGreaterThan(2);
    });
  });
});
