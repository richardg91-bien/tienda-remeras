import { createVercelConfig } from "./src/lib/vercelProxyConfig.js";

export const config = createVercelConfig(process.env.CLOUDFLARE_WORKER_HOST);
config.headers.find(({ source }) => source === "/api/:path*").headers.push({
  key: "x-vercel-enable-rewrite-caching",
  value: "0",
});
