import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import test from "node:test";
import worker from "./src/index.mjs";

const userId = "123e4567-e89b-42d3-a456-426614174000";
const jwtSecret = "local-product-model-catalog-test-secret";
const now = Math.floor(Date.now() / 1000);
const seedIds = ["tee-classic", "mug-standard", "plate-standard", "bottle-standard", "glass-standard", "cooler-standard"];

function token() {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const head = encode({ alg: "HS256", typ: "JWT" });
  const body = encode({ sub: userId, id: userId, ver: 0, typ: "access", jti: randomUUID(), iat: now, exp: now + 900 });
  return `${head}.${body}.${createHmac("sha256", jwtSecret).update(`${head}.${body}`).digest("base64url")}`;
}

function draft(id, category = "sublimacion") {
  return { id, category, name: id, variant_schema: "{}", print_surfaces: "[]", production_template: "{}",
    active: 0, catalog_status: "draft", dimension_evidence: "{}", dimensions_verified_at: null,
    dimensions_verified_by: null, production_enabled_at: null, production_enabled_by: null };
}

function verified(id = "mug-verified") {
  return { ...draft(id), catalog_status: "verified", print_surfaces: '[{"id":"wrap","label":"Área envolvente","widthMm":200,"heightMm":90,"physicalDimensionsVerified":true}]',
    dimension_evidence: '{"source":"supplier-spec","reference":"local-fixture"}',
    dimensions_verified_at: "2026-01-01T00:00:00.000Z", dimensions_verified_by: userId };
}

function productionEnabled(id = "tee-classic") {
  return { ...verified(id), category: "textil", catalog_status: "production_enabled", active: 1,
    name: "Remera clásica", variant_schema: '{"sizes":["M"]}', production_template: '{"resolutionDpi":300}',
    production_enabled_at: "2026-01-02T00:00:00.000Z", production_enabled_by: userId };
}

function harness(initialModels) {
  const models = new Map(initialModels.map((row) => [row.id, structuredClone(row)]));
  const projects = new Map();
  const user = { id: userId, first_name: "Test", last_name: "Catalog", email: "catalog@example.invalid", role: "user", auth_version: 0 };
  const env = {
    JWT_SECRET: jwtSecret,
    DB: {
      prepare(sql) {
        return {
          async all() {
            if (!sql.includes("FROM product_models")) return { results: [] };
            let result = [...models.values()];
            if (sql.includes("WHERE active = 1")) result = result.filter((row) => row.active === 1);
            return { results: result };
          },
          bind(...values) {
            return {
              async all() {
                if (!sql.includes("FROM product_models")) return { results: [] };
                let result = [...models.values()];
                if (sql.includes("WHERE active = 1")) result = result.filter((row) => row.active === 1);
                return { results: result };
              },
              async first() {
                if (sql.includes("FROM users WHERE id = ?")) return values[0] === userId ? user : null;
                if (sql.includes("FROM product_models WHERE id = ?")) return models.get(values[0]) || null;
                if (sql.includes("FROM design_projects WHERE id = ? AND owner_id = ?")) {
                  const project = projects.get(values[0]);
                  return project?.owner_id === values[1] ? project : null;
                }
                return null;
              },
              async run() {
                if (sql.includes("INSERT INTO design_projects")) {
                  const [id, owner_id, name, product_ref, product_category, variant, canvas, preview_url, production, created_at, updated_at] = values;
                  projects.set(id, { id, owner_id, name, product_ref, product_category, variant, canvas, preview_url, production, created_at, updated_at });
                }
                return { meta: { changes: 1 } };
              },
            };
          },
        };
      },
    },
  };
  return { env, models, projects };
}

function authenticatedRequest(url, body) {
  return new Request(url, { method: "POST", headers: { authorization: `Bearer ${token()}`, "content-type": "application/json" }, body: JSON.stringify(body) });
}

test("draft-aware listing is opt-in, redacts draft manufacturing data, and keeps drafts non-operational", async () => {
  const rows = seedIds.map((id, index) => draft(id, index === 0 ? "textil" : "sublimacion"));
  rows.push(verified(), productionEnabled("tee-operativo-fixture"));
  const { env, projects } = harness(rows);

  const regular = await worker.fetch(new Request("http://localhost/api/products/models"), env);
  assert.equal(regular.status, 200);
  const regularBody = await regular.json();
  assert.equal(regularBody.models.length, 1);
  assert.equal(regularBody.models[0].id, "tee-operativo-fixture");
  assert.deepEqual(Object.keys(regularBody.models[0]).sort(), ["category", "id", "name", "print_surfaces", "production_template", "variant_schema"]);

  const expanded = await worker.fetch(new Request("http://localhost/api/products/models?includeDrafts=true"), env);
  assert.equal(expanded.status, 200);
  const allModels = (await expanded.json()).models;
  assert.equal(allModels.length, 8);
  const drafts = allModels.filter((model) => model.catalog_status === "draft");
  assert.deepEqual(drafts.map((model) => model.id).sort(), seedIds.slice().sort());
  for (const model of drafts) {
    assert.equal(model.active, 0);
    assert.deepEqual(model.variant_schema, {});
    assert.deepEqual(model.print_surfaces, []);
    assert.deepEqual(model.production_template, {});
  }
  assert.equal(allModels.some((model) => model.id === "cap-standard"), false);

  const verifiedModel = allModels.find((model) => model.catalog_status === "verified");
  assert.equal(verifiedModel.active, 0);
  assert.equal(verifiedModel.print_surfaces[0].widthMm, 200);
  assert.deepEqual(verifiedModel.production_template, {});
  assert.equal((await worker.fetch(new Request("http://localhost/api/products/models/mug-standard"), env)).status, 404);
  assert.equal((await worker.fetch(new Request("http://localhost/api/products/models/mug-standard?includeDrafts=true"), env)).status, 404);
  assert.equal((await worker.fetch(new Request("http://localhost/api/products/models/mug-verified"), env)).status, 404);
  const enabledDetail = await worker.fetch(new Request("http://localhost/api/products/models/tee-operativo-fixture"), env);
  assert.equal(enabledDetail.status, 200);
  assert.equal((await enabledDetail.json()).model.id, "tee-operativo-fixture");

  const saveDraft = await worker.fetch(authenticatedRequest("http://localhost/api/projects", {
    draftId: randomUUID(), productRef: "mug-standard", canvas: { surfaces: { wrap: {} } },
  }), env);
  assert.equal(saveDraft.status, 400);
  assert.equal((await saveDraft.json()).code, "invalid_product");
  assert.equal(projects.size, 0);

  const saveVerified = await worker.fetch(authenticatedRequest("http://localhost/api/projects", {
    draftId: randomUUID(), productRef: "mug-verified", canvas: { surfaces: { wrap: {} } },
  }), env);
  assert.equal(saveVerified.status, 400);
  assert.equal(projects.size, 0);

  const saveEnabled = await worker.fetch(authenticatedRequest("http://localhost/api/projects", {
    draftId: randomUUID(), productRef: "tee-operativo-fixture", productCategory: "textil", canvas: { surfaces: { wrap: {} } },
  }), env);
  const saveEnabledBody = await saveEnabled.json();
  assert.equal(saveEnabled.status, 201, JSON.stringify(saveEnabledBody));
  assert.equal(projects.size, 1);
});

test("inconsistent active and catalog states are rejected instead of exposed or used", async () => {
  const inconsistent = { ...draft("broken-model"), active: 1 };
  const { env } = harness([inconsistent]);
  const regular = await worker.fetch(new Request("http://localhost/api/products/models"), env);
  assert.equal(regular.status, 503);
  assert.equal((await regular.json()).code, "product_model_state_invalid");
  const expanded = await worker.fetch(new Request("http://localhost/api/products/models?includeDrafts=true"), env);
  assert.equal(expanded.status, 503);
  assert.equal((await expanded.json()).code, "product_model_state_invalid");
  const save = await worker.fetch(authenticatedRequest("http://localhost/api/projects", {
    draftId: randomUUID(), productRef: "broken-model", canvas: { surfaces: {} },
  }), env);
  assert.equal(save.status, 503);
});
