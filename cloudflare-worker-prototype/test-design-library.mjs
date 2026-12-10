import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import test from "node:test";
import worker from "./src/index.mjs";

const userId = "123e4567-e89b-42d3-a456-426614174000";
const projectId = "123e4567-e89b-42d3-a456-426614174001";
const otherUserId = "123e4567-e89b-42d3-a456-426614174002";
const adminId = "123e4567-e89b-42d3-a456-426614174003";
const jwtSecret = "local-design-library-test-jwt-secret";
const assetSecret = "local-design-library-test-asset-secret";
const now = Math.floor(Date.now() / 1000);

function accessToken(id = userId) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({ sub: id, id, ver: 0, typ: "access", jti: randomUUID(), iat: now, exp: now + 900 });
  const signature = createHmac("sha256", jwtSecret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

function createEnv() {
  const assets = new Map();
  const libraryRows = new Map();
  const projects = new Map();
  const statements = [];
  const users = new Map([
    [userId, { id: userId, first_name: "Test", last_name: "Design", email: "test@example.invalid", role: "user", auth_version: 0 }],
    [otherUserId, { id: otherUserId, first_name: "Other", last_name: "User", email: "other@example.invalid", role: "user", auth_version: 0 }],
    [adminId, { id: adminId, first_name: "Local", last_name: "Admin", email: "admin@example.invalid", role: "admin", auth_version: 0 }],
  ]);
  const product = {
    id: "tee-classic", category: "textil", name: "Remera", variant_schema: "{}",
    print_surfaces: '[{"id":"front","label":"Frente","widthMm":300,"heightMm":400,"physicalDimensionsVerified":true}]',
    production_template: "{}", active: 1, catalog_status: "production_enabled",
    dimension_evidence: '{"source":"fixture","reference":"test-proof"}',
    dimensions_verified_at: "2026-01-01T00:00:00.000Z", dimensions_verified_by: userId,
    production_enabled_at: "2026-01-01T00:00:00.000Z", production_enabled_by: userId,
  };
  const env = {
    JWT_SECRET: jwtSecret,
    ASSET_URL_SECRET: assetSecret,
    FRONTEND_ORIGINS: "http://localhost:5173",
    PRIVATE_ASSETS: {
      async put(key, value, options = {}) { assets.set(key, { value: new Uint8Array(value), ...options }); },
      async head(key) {
        const item = assets.get(key);
        return item ? { size: item.value.byteLength, customMetadata: item.customMetadata, httpMetadata: item.httpMetadata } : null;
      },
      async get(key) {
        const item = assets.get(key);
        if (!item) return null;
        return {
          body: item.value,
          httpEtag: '"test-etag"',
          customMetadata: item.customMetadata,
          writeHttpMetadata(headers) { headers.set("content-type", item.httpMetadata.contentType); },
        };
      },
      async delete(key) { assets.delete(key); },
      async list({ prefix }) {
        return { objects: [...assets.entries()].filter(([key]) => key.startsWith(prefix)).map(([key, item]) => ({ key, size: item.value.byteLength })), truncated: false };
      },
    },
  };
  env.DB = {
    prepare(sql) {
      statements.push(sql.trim().replace(/\s+/g, " "));
      return {
        first() { return this.bind().first(); },
        bind(...values) {
          return {
            async first() {
              if (sql.includes("FROM users WHERE id = ?")) {
                const matchedUser = users.get(values[0]);
                return sql.includes("SELECT role") ? (matchedUser ? { role: matchedUser.role } : null) : matchedUser || null;
              }
              if (sql.includes("sqlite_master") && sql.includes("design_library_assets")) return { available: 1 };
              if (sql.includes("FROM design_library_assets WHERE object_key = ? AND owner_id = ?")) {
                return [...libraryRows.values()].find((row) => row.object_key === values[0] && row.owner_id === values[1]) || null;
              }
              if (sql.includes("FROM design_library_assets WHERE object_key = ?")) {
                return [...libraryRows.values()].find((row) => row.object_key === values[0]) || null;
              }
              if (sql.includes("FROM design_library_assets WHERE id = ?")) {
                const matched = libraryRows.get(values[0]);
                return sql.includes("owner_id = ?") && matched?.owner_id !== values[1] ? null : matched || null;
              }
              if (sql.includes("FROM design_projects WHERE id = ?")) return projects.get(values[0]) || null;
              if (sql.includes("FROM product_models WHERE id = ?")) return values[0] === product.id ? product : null;
              if (sql.includes("FROM design_projects WHERE id = ? AND owner_id = ?")) {
                return projects.get(values[0])?.owner_id === values[1] ? projects.get(values[0]) : null;
              }
              return null;
            },
            async all() {
              if (sql.includes("FROM design_library_assets WHERE")) {
                let parameter = 0;
                const ownerId = values[parameter++];
                let rows = [...libraryRows.values()].filter((row) => row.owner_id === ownerId);
                if (sql.includes("category = ?")) rows = rows.filter((row) => row.category === values[parameter++]);
                if (sql.includes("subcategory = ?")) rows = rows.filter((row) => row.subcategory === values[parameter++]);
                if (sql.includes("favorite = 1")) rows = rows.filter((row) => row.favorite === 1);
                if (sql.includes("lower(name) LIKE ?")) {
                  const search = values[parameter++].replaceAll("%", "");
                  const tagSearch = values[parameter].replaceAll("%", "");
                  rows = rows.filter((row) => row.name.toLowerCase().includes(search) || row.tags.includes(tagSearch));
                }
                return { results: rows };
              }
              return { results: [] };
            },
            async run() {
              if (sql.includes("INSERT INTO design_library_assets")) {
                const [id, owner_id, name, category, subcategory, tags, format, object_key, created_at, provenance, license_status, bytes,
                  license_evidence_key, license_evidence_sha256, license_evidence_type, license_verified_at, license_verified_by] = values;
                libraryRows.set(id, { id, owner_id, name, category, subcategory, tags, format, object_key, created_at, favorite: 0, provenance, license_status, bytes,
                  license_evidence_key, license_evidence_sha256, license_evidence_type, license_verified_at, license_verified_by });
              } else if (sql.includes("UPDATE design_library_assets SET license_status")) {
                const [license_evidence_key, license_evidence_sha256, license_verified_at, license_verified_by, id] = values;
                Object.assign(libraryRows.get(id), { license_status: "commercial_authorized", license_evidence_key, license_evidence_sha256,
                  license_evidence_type: "commercial_license", license_verified_at, license_verified_by });
              } else if (sql.includes("UPDATE design_library_assets SET favorite")) {
                const row = libraryRows.get(values[1]);
                if (row?.owner_id === values[2]) row.favorite = values[0];
                else return { meta: { changes: 0 } };
              } else if (sql.includes("INSERT INTO design_projects")) {
                const [id, owner_id, name, product_ref, product_category, variant, canvas, preview_url, production, created_at, updated_at] = values;
                projects.set(id, { id, owner_id, name, product_ref, product_category, variant, canvas, preview_url, production, created_at, updated_at });
              }
              return { meta: { changes: 1 } };
            },
          };
        },
      };
    },
  };
  return { env, assets, libraryRows, projects, statements };
}

function authHeaders() { return { authorization: `Bearer ${accessToken()}` }; }
function headersFor(id) { return { authorization: `Bearer ${accessToken(id)}` }; }

test("uploads, classifies, searches, favorites, serves and places a private library design", async () => {
  const harness = createEnv();
  const { env, assets, libraryRows, projects } = harness;
  const form = new FormData();
  form.set("image", new File([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], "jesus.png", { type: "image/png" }));
  form.set("category", "cristianos");
  form.set("subcategory", "Jesús y Cristo");
  form.set("tags", "Fe, DTF");
  form.set("licenseStatus", "own");
  form.set("provenance", "Archivo propio");

  const uploadedResponse = await worker.fetch(new Request("http://localhost/api/design-library", { method: "POST", headers: authHeaders(), body: form }), env);
  assert.equal(uploadedResponse.status, 201);
  const { asset } = await uploadedResponse.json();
  assert.equal(asset.category, "cristianos");
  assert.equal(asset.subcategory, "Jesús y Cristo");
  assert.deepEqual(asset.tags, ["fe", "dtf"]);
  assert.equal(asset.format, "png");
  assert.equal(asset.license_status, "own");
  assert.equal(libraryRows.size, 1);
  assert.equal(assets.size, 1);

  const searchResponse = await worker.fetch(new Request("http://localhost/api/design-library?search=DTF&category=cristianos", { headers: authHeaders() }), env);
  assert.equal(searchResponse.status, 200);
  assert.equal((await searchResponse.json()).assets.length, 1);

  const favoriteResponse = await worker.fetch(new Request(`http://localhost/api/design-library/${asset.id}`, {
    method: "PUT", headers: { ...authHeaders(), "content-type": "application/json" }, body: JSON.stringify({ favorite: true }),
  }), env);
  assert.equal(favoriteResponse.status, 200);
  const favorites = await worker.fetch(new Request("http://localhost/api/design-library?favorites=true", { headers: authHeaders() }), env);
  assert.equal((await favorites.json()).assets[0].favorite, 1);

  const assetUrl = new URL(asset.url);
  const objectResponse = await worker.fetch(new Request(assetUrl), env);
  assert.equal(objectResponse.status, 200);
  assert.equal(objectResponse.headers.get("content-type"), "image/png");

  const projectResponse = await worker.fetch(new Request("http://localhost/api/projects", {
    method: "POST",
    headers: { ...authHeaders(), "content-type": "application/json" },
    body: JSON.stringify({
      draftId: projectId,
      productRef: "tee-classic",
      productCategory: "textil",
      canvas: { surfaces: {}, objects: [{ type: "image", privateAssetPath: asset.object_key, src: `private-asset:${asset.object_key}` }] },
    }),
  }), env);
  const projectData = await projectResponse.json();
  assert.equal(projectResponse.status, 201, `Worker SQL before failure: ${harness.statements.slice(-6).join(" | ")}`);
  assert.equal(projectData.project.id, projectId);
  assert.equal(projects.get(projectId).owner_id, userId);
  assert.equal(JSON.parse(projects.get(projectId).canvas).objects[0].privateAssetPath, asset.object_key);
});

test("requires authentication and rejects invalid classification and unsafe image uploads", async () => {
  const { env, assets, libraryRows } = createEnv();
  const unauthorized = await worker.fetch(new Request("http://localhost/api/design-library"), env);
  assert.equal(unauthorized.status, 401);

  const form = new FormData();
  form.set("image", new File(["not an image"], "bad.png", { type: "image/png" }));
  form.set("category", "unknown");
  form.set("subcategory", "anything");
  form.set("licenseStatus", "own");
  const response = await worker.fetch(new Request("http://localhost/api/design-library", { method: "POST", headers: authHeaders(), body: form }), env);
  assert.equal(response.status, 422);

  const unsafeForm = new FormData();
  unsafeForm.set("image", new File(["not an image"], "bad.png", { type: "image/png" }));
  unsafeForm.set("category", "cristianos");
  unsafeForm.set("subcategory", "Salmos");
  unsafeForm.set("licenseStatus", "own");
  const unsafeResponse = await worker.fetch(new Request("http://localhost/api/design-library", { method: "POST", headers: authHeaders(), body: unsafeForm }), env);
  assert.equal(unsafeResponse.status, 415);
  assert.equal(assets.size, 0);
  assert.equal(libraryRows.size, 0);
});

test("Worker enforces ownership and only allows verified own or commercial designs to be used", async () => {
  const { env, assets, libraryRows } = createEnv();
  async function upload(status, extra = {}) {
    const form = new FormData();
    form.set("image", new File([Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])], `${status}.png`, { type: "image/png" }));
    form.set("name", `Test ${status}`);
    form.set("category", "cristianos");
    form.set("subcategory", "Jesús y Cristo");
    form.set("licenseStatus", status);
    for (const [key, value] of Object.entries(extra)) form.set(key, value);
    return worker.fetch(new Request("http://localhost/api/design-library", { method: "POST", headers: authHeaders(), body: form }), env);
  }
  async function tryUse(asset, owner = userId) {
    return worker.fetch(new Request("http://localhost/api/projects", {
      method: "POST", headers: { ...headersFor(owner), "content-type": "application/json" },
      body: JSON.stringify({ draftId: randomUUID(), productRef: "tee-classic", canvas: { surfaces: {}, objects: [{ type: "image", privateAssetPath: asset.object_key }] } }),
    }), env);
  }

  const ownResponse = await upload("own");
  assert.equal(ownResponse.status, 201);
  const own = (await ownResponse.json()).asset;
  assert.equal((await tryUse(own)).status, 201, "server-attested own design should be usable");

  const foreignRead = await worker.fetch(new Request(`http://localhost/api/private-assets/file?path=${encodeURIComponent(own.object_key)}`, { headers: headersFor(otherUserId) }), env);
  assert.equal(foreignRead.status, 403, "a different account cannot mint a URL for the asset");
  assert.equal((await tryUse(own, otherUserId)).status, 403, "a different account cannot attach the asset to a project");
  const otherLibrary = await worker.fetch(new Request("http://localhost/api/design-library", { headers: headersFor(otherUserId) }), env);
  assert.equal((await otherLibrary.json()).assets.length, 0, "another account cannot list the owner's library metadata");
  libraryRows.get(own.id).license_status = "restricted";
  assert.equal((await worker.fetch(new Request(own.url), env)).status, 403, "a previously issued signed URL stops serving after restriction");
  libraryRows.get(own.id).license_status = "own";

  for (const status of ["inspiration", "pending_verification", "restricted"]) {
    const response = await upload(status);
    assert.equal(response.status, 201);
    const asset = (await response.json()).asset;
    assert.equal(asset.url, null);
    assert.equal((await tryUse(asset)).status, 403, `${status} must not be usable in a project`);
    const recover = await worker.fetch(new Request(`http://localhost/api/private-assets/file?path=${encodeURIComponent(asset.object_key)}`, { headers: authHeaders() }), env);
    assert.equal(recover.status, 403, `${status} must not be recovered as an image`);
  }
  const privateList = await worker.fetch(new Request("http://localhost/api/private-assets?scope=all", { headers: authHeaders() }), env);
  const listedPaths = (await privateList.json()).assets.map((item) => item.path);
  for (const [id, asset] of libraryRows) {
    if (["inspiration", "pending_verification", "restricted"].includes(asset.license_status)) {
      assert.equal(listedPaths.includes(asset.object_key), false, `${asset.license_status} is omitted from private asset recovery`);
    }
  }

  const commercialWithoutEvidence = await upload("commercial_authorized");
  assert.equal(commercialWithoutEvidence.status, 422);
  assert.equal((await commercialWithoutEvidence.json()).code, "license_evidence_required");

  const commercial = await upload("commercial_authorized", { licenseEvidence: new File(["%PDF-1.7\nlocal synthetic license evidence"], "license.pdf", { type: "application/pdf" }) });
  assert.equal(commercial.status, 201);
  const pending = (await commercial.json()).asset;
  assert.equal(pending.license_status, "pending_verification");
  assert.equal(pending.url, null);
  assert.equal((await tryUse(pending)).status, 403);

  const verify = await worker.fetch(new Request(`http://localhost/api/design-library/${pending.id}/verify-license`, {
    method: "POST", headers: headersFor(adminId),
  }), env);
  assert.equal(verify.status, 200);
  assert.equal((await verify.json()).license_status, "commercial_authorized");
  const verifiedAsset = libraryRows.get(pending.id);
  const urlResponse = await worker.fetch(new Request(`http://localhost/api/private-assets/file?path=${encodeURIComponent(verifiedAsset.object_key)}`, { headers: authHeaders() }), env);
  assert.equal(urlResponse.status, 200);
  const signed = await urlResponse.json();
  const recovered = await worker.fetch(new Request(signed.url), env);
  assert.equal(recovered.status, 200);
  assert.equal((await tryUse(verifiedAsset)).status, 201, "commercial design with integrity-checked evidence and admin verification is usable");

  assert.equal(assets.size, 6, "all synthetic image and evidence files remain isolated in the test R2 bucket");
});
