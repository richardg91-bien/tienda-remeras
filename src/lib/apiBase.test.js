import { afterEach, describe, expect, it, vi } from "vitest";
import { apiUrl } from "./apiBase.js";

afterEach(() => vi.unstubAllEnvs());

describe("apiUrl", () => {
  it("uses same-origin paths when VITE_BACKEND_URL is absent", () => {
    vi.stubEnv("VITE_BACKEND_URL", "");
    expect(apiUrl("/api/auth/refresh")).toBe("/api/auth/refresh");
    expect(apiUrl("health")).toBe("/health");
  });

  it("supports a local Worker override and removes trailing slashes", () => {
    vi.stubEnv("VITE_BACKEND_URL", "http://127.0.0.1:8787/");
    expect(apiUrl("/api/projects?page=2")).toBe("http://127.0.0.1:8787/api/projects?page=2");
  });

  it("uses same-origin API paths in the Cloudflare build even when local env points at a Worker", () => {
    vi.stubEnv("MODE", "cloudflare");
    vi.stubEnv("VITE_BACKEND_URL", "http://127.0.0.1:8787");
    expect(apiUrl("/api/auth/refresh")).toBe("/api/auth/refresh");
  });
});
