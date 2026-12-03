function validateWorkerHost(value) {
  const host = String(value || "").trim();
  if (!host || /[/:?#@\\]/.test(host)) {
    throw new Error("Set CLOUDFLARE_WORKER_HOST to the Worker hostname only (without scheme or path).");
  }

  let parsed;
  try {
    parsed = new URL(`https://${host}`);
  } catch {
    throw new Error("CLOUDFLARE_WORKER_HOST is not a valid hostname.");
  }
  if (parsed.protocol !== "https:" || parsed.host !== host.toLowerCase() || parsed.pathname !== "/") {
    throw new Error("CLOUDFLARE_WORKER_HOST must be a hostname only, without port, scheme, or path.");
  }
  return host.toLowerCase();
}

export function createVercelConfig(workerHost) {
  const origin = `https://${validateWorkerHost(workerHost)}`;

  return {
    rewrites: [
      { source: "/api/:path*", destination: `${origin}/api/:path*` },
      { source: "/health", destination: `${origin}/health` },
      { source: "/(.*)", destination: "/" },
    ],
    headers: [
      { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "private, no-store" }] },
      { source: "/health", headers: [{ key: "Cache-Control", value: "no-store" }] },
    ],
  };
}
