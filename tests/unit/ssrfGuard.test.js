import { describe, it, expect } from "vitest";
import { assertPublicUrl } from "../../src/shared/utils/ssrfGuard.js";

describe("ssrfGuard – assertPublicUrl", () => {
  describe("allows public URLs", () => {
    it("allows https://example.com", () => {
      expect(() => assertPublicUrl("https://example.com")).not.toThrow();
    });

    it("allows https://api.openai.com/v1/models", () => {
      expect(() => assertPublicUrl("https://api.openai.com/v1/models")).not.toThrow();
    });

    it("allows http://203.0.113.50:8080/api", () => {
      expect(() => assertPublicUrl("http://203.0.113.50:8080/api")).not.toThrow();
    });
  });

  describe("blocks private IPs", () => {
    it("blocks 10.x.x.x", () => {
      expect(() => assertPublicUrl("http://10.0.0.1")).toThrow();
    });

    it("blocks 192.168.x.x", () => {
      expect(() => assertPublicUrl("http://192.168.1.1")).toThrow();
    });

    it("blocks 172.16.x.x", () => {
      expect(() => assertPublicUrl("http://172.16.0.1")).toThrow();
    });

    it("blocks 172.31.x.x", () => {
      expect(() => assertPublicUrl("http://172.31.255.255")).toThrow();
    });

    it("blocks 127.x.x.x (loopback)", () => {
      expect(() => assertPublicUrl("http://127.0.0.1")).toThrow();
    });

    it("blocks 0.0.0.0", () => {
      expect(() => assertPublicUrl("http://0.0.0.0")).toThrow();
    });

    it("blocks 169.254.x.x (link-local)", () => {
      expect(() => assertPublicUrl("http://169.254.169.254")).toThrow();
    });
  });

  describe("blocks local hostnames", () => {
    it("blocks localhost", () => {
      expect(() => assertPublicUrl("http://localhost")).toThrow();
    });

    it("blocks localhost with port", () => {
      expect(() => assertPublicUrl("http://localhost:3000")).toThrow();
    });

    it("blocks [::1]", () => {
      expect(() => assertPublicUrl("http://[::1]")).toThrow();
    });
  });

  describe("blocks invalid input", () => {
    it("blocks non-string input", () => {
      expect(() => assertPublicUrl(null)).toThrow();
    });

    it("blocks empty string", () => {
      expect(() => assertPublicUrl("")).toThrow();
    });

    it("blocks invalid URL", () => {
      expect(() => assertPublicUrl("not-a-url")).toThrow();
    });
  });

  describe("allows non-private 172.x.x.x", () => {
    it("allows 172.15.x.x", () => {
      expect(() => assertPublicUrl("http://172.15.0.1")).not.toThrow();
    });

    it("allows 172.32.x.x", () => {
      expect(() => assertPublicUrl("http://172.32.0.1")).not.toThrow();
    });
  });
});
