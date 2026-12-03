import { describe, expect, it } from "vitest";
import { createVercelConfig } from "./vercelProxyConfig.js";

describe("Vercel Cloudflare proxy config", () => {
  it("requires a Worker hostname instead of guessing one", () => {
    expect(() => createVercelConfig("")).toThrow("CLOUDFLARE_WORKER_HOST");
    expect(() => createVercelConfig("https://worker.example.test")).toThrow("hostname only");
  });

  it("keeps API and health rewrites before the SPA fallback and disables caching", () => {
    const config = createVercelConfig("worker.example.test");
    expect(config.rewrites).toEqual([
      { source: "/api/:path*", destination: "https://worker.example.test/api/:path*" },
      { source: "/health", destination: "https://worker.example.test/health" },
      { source: "/(.*)", destination: "/" },
    ]);
    expect(config.headers).toContainEqual({
      source: "/api/:path*",
      headers: [{ key: "Cache-Control", value: "private, no-store" }],
    });
    expect(config.headers).toContainEqual({
      source: "/health",
      headers: [{ key: "Cache-Control", value: "no-store" }],
    });
    expect(config.rewrites.every((rewrite) => !Object.hasOwn(rewrite, "methods"))).toBe(true);
  });
});
