import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const base = process.env.WORKER_TEST_URL || "http://127.0.0.1:8787";
const manifestPath = resolve(process.env.WORKER_TEST_DATA_DIR || ".wrangler/phase1c-test-data", "manifest.json");
const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
const owner = manifest.owner;
if (!owner?.email || !owner?.password || !/^[0-9a-f-]{36}$/i.test(owner?.id || "")) {
  throw new Error("Refusing cleanup: manifest lacks valid synthetic owner credentials.");
}

const loginResponse = await fetch(`${base}/api/auth/login`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: owner.email, password: owner.password }),
});
if (!loginResponse.ok) throw new Error(`Cleanup authentication failed: HTTP ${loginResponse.status}`);
const login = await loginResponse.json();
if (login.user?.id !== owner.id || !login.accessToken) throw new Error("Cleanup authentication returned an unexpected owner.");
const token = login.accessToken;

const records = [
  manifest.designId && `/api/designs/${encodeURIComponent(manifest.designId)}`,
  manifest.catalogAssetId && `/api/assets/${encodeURIComponent(manifest.catalogAssetId)}`,
  manifest.projectId && `/api/projects/${encodeURIComponent(manifest.projectId)}`,
].filter(Boolean);
if (manifest.avatarUrl) {
  const response = await fetch(`${base}/api/users/avatar`, { method: "DELETE", headers: { authorization: `Bearer ${token}` } });
  if (![200, 404].includes(response.status)) throw new Error(`Cleanup failed for avatar: HTTP ${response.status}`);
}
for (const path of records) {
  const response = await fetch(`${base}${path}`, { method: "DELETE", headers: { authorization: `Bearer ${token}` } });
  if (![200, 404].includes(response.status)) {
    throw new Error(`Cleanup failed for ${path}: HTTP ${response.status}`);
  }
}
console.log(`Removed synthetic D1/R2 records for owner ${manifest.owner.id}.`);
