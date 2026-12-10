export function apiUrl(path) {
  const configuredBase = import.meta.env.MODE === "cloudflare"
    ? ""
    : String(import.meta.env.VITE_BACKEND_URL || "").trim().replace(/\/+$/, "");
  const route = String(path || "");
  const normalizedRoute = route.startsWith("/") ? route : `/${route}`;
  return `${configuredBase}${normalizedRoute}`;
}
