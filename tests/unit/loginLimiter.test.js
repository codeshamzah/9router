import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// We need to dynamically import because the module uses Date.now() internally.
// We'll mock Date.now to control time.
let checkLock, recordFail, recordSuccess, getClientIp;

beforeEach(async () => {
  vi.resetModules();
  const mod = await import("../../src/lib/auth/loginLimiter.js");
  checkLock = mod.checkLock;
  recordFail = mod.recordFail;
  recordSuccess = mod.recordSuccess;
  getClientIp = mod.getClientIp;
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("loginLimiter", () => {
  describe("checkLock", () => {
    it("returns locked:false for unknown IP", () => {
      expect(checkLock("1.2.3.4")).toEqual({ locked: false });
    });

    it("returns locked:false after fewer than 5 failures", () => {
      for (let i = 0; i < 4; i++) recordFail("1.2.3.4");
      expect(checkLock("1.2.3.4")).toEqual({ locked: false });
    });

    it("returns locked:true with retryAfter after 5 failures", () => {
      for (let i = 0; i < 5; i++) recordFail("5.5.5.5");
      const result = checkLock("5.5.5.5");
      expect(result.locked).toBe(true);
      expect(result.retryAfter).toBeGreaterThan(0);
    });
  });

  describe("recordFail", () => {
    it("returns remaining count before lock", () => {
      const r1 = recordFail("2.2.2.2");
      expect(r1.remainingBeforeLock).toBe(4);

      const r2 = recordFail("2.2.2.2");
      expect(r2.remainingBeforeLock).toBe(3);
    });

    it("resets fails counter after lock triggers", () => {
      for (let i = 0; i < 5; i++) recordFail("3.3.3.3");
      // After lock triggers, fails resets to 0
      const result = recordFail("3.3.3.3");
      expect(result.remainingBeforeLock).toBe(4);
    });
  });

  describe("recordSuccess", () => {
    it("clears all state for the IP", () => {
      for (let i = 0; i < 5; i++) recordFail("4.4.4.4");
      expect(checkLock("4.4.4.4").locked).toBe(true);

      recordSuccess("4.4.4.4");
      expect(checkLock("4.4.4.4")).toEqual({ locked: false });
    });
  });

  describe("getClientIp", () => {
    it("returns x-9r-real-ip when present", () => {
      const request = {
        headers: { get: (name) => name === "x-9r-real-ip" ? "10.0.0.1" : null },
      };
      expect(getClientIp(request)).toBe("10.0.0.1");
    });

    it("returns XFF first entry when TRUST_PROXY is true", () => {
      const origEnv = process.env.TRUST_PROXY;
      process.env.TRUST_PROXY = "true";
      const request = {
        headers: {
          get: (name) => {
            if (name === "x-9r-real-ip") return null;
            if (name === "x-forwarded-for") return "8.8.8.8, 1.1.1.1";
            return null;
          },
        },
      };
      expect(getClientIp(request)).toBe("8.8.8.8");
      process.env.TRUST_PROXY = origEnv;
    });

    it("returns 'unknown' when no identifying header present", () => {
      const request = {
        headers: { get: () => null },
      };
      expect(getClientIp(request)).toBe("unknown");
    });

    it("ignores XFF when TRUST_PROXY is not true", () => {
      const origEnv = process.env.TRUST_PROXY;
      delete process.env.TRUST_PROXY;
      const request = {
        headers: {
          get: (name) => {
            if (name === "x-9r-real-ip") return null;
            if (name === "x-forwarded-for") return "8.8.8.8";
            return null;
          },
        },
      };
      expect(getClientIp(request)).toBe("unknown");
      if (origEnv !== undefined) process.env.TRUST_PROXY = origEnv;
    });
  });
});
