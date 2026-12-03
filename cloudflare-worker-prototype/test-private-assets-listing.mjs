import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import worker from "./src/index.mjs";

const ownerA = "123e4567-e89b-42d3-a456-426614174000";
const ownerB = "123e4567-e89b-42d3-a456-426614174010";
const projectA = "123e4567-e89b-42d3-a456-426614174001";
const projectB = "123e4567-e89b-42d3-a456-426614174002";
const projectC = "123e4567-e89b-42d3-a456-426614174003";
const projectD = "123e4567-e89b-42d3-a456-426614174004";
const projectE = "123e4567-e89b-42d3-a456-426614174005";
const projectF = "123e4567-e89b-42d3-a456-426614174006";
const assetA = "123e4567-e89b-42d3-a456-426614174020";
const assetB = "123e4567-e89b-42d3-a456-426614174021";
const assetC = "123e4567-e89b-42d3-a456-426614174022";
const assetD = "123e4567-e89b-42d3-a456-426614174023";
const assetE = "123e4567-e89b-42d3-a456-426614174024";
const assetF = "123e4567-e89b-42d3-a456-426614174025";
const assetG = "123e4567-e89b-42d3-a456-426614174026";
const jwtSecret = "synthetic-private-asset-test-jwt-secret";
const assetSecret = "synthetic-private-asset-test-url-secret";

function tokenFor(userId) {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
  const claims = Buffer.from(JSON.stringify({
    sub: userId,
    id: userId,
    ver: 0,
    typ: "access",
    iat: now,
    exp: now + 60,
  })).toString("base64url");
  const body = `${header}.${claims}`;
  return `${body}.${createHmac("sha256", jwtSecret).update(body).digest("base64url")}`;
}

function r2Key(userId, projectId, assetId) {
  return `${userId}/${projectId}/${assetId}.png`;
}

const fixtures = [
  { key: r2Key(ownerA, projectA, assetA), ownerId: ownerA, projectId: projectA },
  { key: r2Key(ownerA, projectB, assetB), ownerId: ownerA, projectId: projectB },
  { key: r2Key(ownerB, projectA, assetC), ownerId: ownerB, projectId: projectA },
  { key: r2Key(ownerA, projectC, assetD), ownerId: ownerB, projectId: projectC },
  { key: r2Key(ownerA, projectD, assetE), ownerId: ownerA, projectId: projectC },
  { key: `${ownerA}/${projectE}/not-a-uuid.png`, ownerId: ownerA, projectId: projectE },
  { key: `${ownerA}/${projectF}/${assetG}.png/extra`, ownerId: ownerA, projectId: projectF },
];

function createEnvironment() {
  const listPrefixes = [];
  const headKeys = [];
  const getKeys = [];
  const projectARecord = { owner_id: ownerA };
  const database = {
    prepare(sql) {
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async first() {
          const query = sql.toLowerCase();
          if (query.includes("from users where id = ?")) {
            const id = values[0];
            if (id !== ownerA && id !== ownerB) return null;
            return {
              id,
              first_name: "Local",
              last_name: "Test",
              email: "private-assets@example.invalid",
              auth_version: 0,
            };
          }
          if (query.includes("from design_projects where id = ?")) {
            return values[0] === projectA ? projectARecord : null;
          }
          throw new Error("Unexpected database query in private asset listing test");
        },
      };
    },
  };
  const metadata = new Map(fixtures.map(({ key, ownerId, projectId }) => [key, {
    size: 12,
    httpMetadata: { contentType: "image/png" },
    customMetadata: { ownerId, projectId, name: "synthetic.png" },
  }]));
  const privateAssets = {
    async list({ prefix }) {
      listPrefixes.push(prefix);
      return { objects: fixtures.filter(({ key }) => key.startsWith(prefix)).map(({ key }) => ({ key })), truncated: false };
    },
    async head(key) {
      headKeys.push(key);
      return metadata.get(key) || null;
    },
    async get(key) {
      getKeys.push(key);
      if (!metadata.has(key)) return null;
      return {
        body: new Uint8Array([1, 2, 3]),
        writeHttpMetadata(headers) { headers.set("content-type", "image/png"); },
      };
    },
  };
  return {
    env: {
      DB: database,
      PRIVATE_ASSETS: privateAssets,
      JWT_SECRET: jwtSecret,
      JWT_REFRESH_SECRET: "unused-synthetic-refresh-secret",
      ASSET_URL_SECRET: assetSecret,
      FRONTEND_ORIGINS: "http://localhost:5173",
    },
    listPrefixes,
    headKeys,
    getKeys,
  };
}

function request(path, userId = ownerA) {
  return new Request(`http://worker.local${path}`, {
    headers: { authorization: `Bearer ${tokenFor(userId)}`, origin: "http://localhost:5173" },
  });
}

test("global listing is owner-scoped, validates key metadata, and returns private signed URLs", async () => {
  const state = createEnvironment();
  const response = await worker.fetch(request("/api/private-assets?scope=all"), state.env);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("access-control-allow-credentials"), "true");

  const { assets } = await response.json();
  assert.deepEqual(assets.map(({ path }) => path), [
    r2Key(ownerA, projectA, assetA),
    r2Key(ownerA, projectB, assetB),
  ]);
  assert.deepEqual(state.listPrefixes, [`${ownerA}/`]);
  assert.equal(state.headKeys.includes(r2Key(ownerA, projectE, "not-a-uuid")), false);
  assert.equal(state.headKeys.includes(`${ownerA}/${projectF}/${assetG}.png/extra`), false);

  const signedUrl = new URL(assets[0].url);
  const expires = Number(signedUrl.searchParams.get("expires"));
  assert.equal(signedUrl.pathname, "/api/private-assets/file");
  assert.ok(signedUrl.searchParams.get("sig"));
  assert.ok(expires > Math.floor(Date.now() / 1000));
  assert.ok(expires <= Math.floor(Date.now() / 1000) + 300);

  const fileResponse = await worker.fetch(new Request(assets[0].url), state.env);
  assert.equal(fileResponse.status, 200);
  assert.equal(fileResponse.headers.get("cache-control"), "private, no-store");
  assert.deepEqual([...new Uint8Array(await fileResponse.arrayBuffer())], [1, 2, 3]);
  assert.deepEqual(state.getKeys, [assets[0].path]);
});

test("global listing never includes another authenticated user's objects", async () => {
  const state = createEnvironment();
  const response = await worker.fetch(request("/api/private-assets?scope=all", ownerB), state.env);
  assert.equal(response.status, 200);
  const { assets } = await response.json();
  assert.deepEqual(assets.map(({ path }) => path), [r2Key(ownerB, projectA, assetC)]);
  assert.deepEqual(state.listPrefixes, [`${ownerB}/`]);
});

test("project-scoped listing remains compatible with projectId requests", async () => {
  const state = createEnvironment();
  const response = await worker.fetch(request(`/api/private-assets?projectId=${projectA}`), state.env);
  assert.equal(response.status, 200);
  const { assets } = await response.json();
  assert.deepEqual(assets.map(({ path }) => path), [r2Key(ownerA, projectA, assetA)]);
  assert.deepEqual(state.listPrefixes, [`${ownerA}/${projectA}/`]);
});

test("global listing rejects a client-supplied owner and requires authentication", async () => {
  const state = createEnvironment();
  const spoofed = await worker.fetch(request(`/api/private-assets?scope=all&userId=${ownerB}`), state.env);
  assert.equal(spoofed.status, 400);
  assert.deepEqual(state.listPrefixes, []);

  const unauthenticated = await worker.fetch(new Request("http://worker.local/api/private-assets?scope=all"), state.env);
  assert.equal(unauthenticated.status, 401);
  assert.deepEqual(state.listPrefixes, []);
});
