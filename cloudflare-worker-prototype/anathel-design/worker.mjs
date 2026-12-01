import worker from "../src/index.mjs";

const commerceDisabledBody = JSON.stringify({
  ok: false,
  error: {
    code: "commerce_disabled",
    message: "Las funciones comerciales están temporalmente deshabilitadas.",
    retryable: false,
  },
});

function isCommercialPath(pathname, method) {
  if (pathname === "/api/orders" || pathname.startsWith("/api/orders/")) return true;
  if (pathname === "/api/payments" || pathname.startsWith("/api/payments/")) return true;
  return method === "GET" && pathname === "/api/users/orders";
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS" || !isCommercialPath(url.pathname, request.method)) {
      return worker.fetch(request, env, ctx);
    }

    // Let the shared Worker build its normal CORS and security headers without
    // dispatching the request to authentication or any commercial SQL handler.
    url.pathname = "/__anathel_design_commerce_disabled__";
    const safeRequest = new Request(url, request);
    const baseResponse = await worker.fetch(safeRequest, env, ctx);
    const headers = new Headers(baseResponse.headers);
    headers.set("Content-Type", "application/json; charset=utf-8");
    headers.set("cache-control", "no-store");
    return new Response(commerceDisabledBody, { status: 503, headers });
  },
};
