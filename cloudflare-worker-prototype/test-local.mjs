import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

const base = process.env.WORKER_TEST_URL || "http://127.0.0.1:8787";
const testDir = resolve(process.env.WORKER_TEST_DATA_DIR || ".wrangler/phase1c-test-data");
const manifestPath = resolve(testDir, "manifest.json");
const pngBytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jAkAAAAAASUVORK5CYII=", "base64");

async function saveManifest(value) {
  await mkdir(dirname(manifestPath), { recursive: true });
  await writeFile(manifestPath, JSON.stringify(value, null, 2));
}

async function expectJson(response, status) {
  const data = await response.json();
  assert.equal(response.status, status, JSON.stringify(data));
  return data;
}

async function authRequest(path, token, options = {}) {
  const headers = new Headers(options.headers || {});
  if (token) headers.set("authorization", `Bearer ${token}`);
  return fetch(`${base}${path}`, { ...options, headers });
}

async function localAccessSecret() {
  const varsPath = resolve(process.env.WORKER_TEST_DEV_VARS || ".dev.vars");
  const lines = (await readFile(varsPath, "utf8")).split(/\r?\n/);
  const entry = lines.find((line) => line.startsWith("JWT_SECRET="));
  assert.ok(entry, "local-only test JWT secret exists");
  return entry.slice("JWT_SECRET=".length);
}

function expiredAccessToken(userId, secret) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "HS256", typ: "JWT" });
  const payload = encode({ sub: userId, id: userId, ver: 0, typ: "access", exp: Math.floor(Date.now() / 1000) - 1 });
  const signature = createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

const health = await expectJson(await fetch(`${base}/health`), 200);
assert.equal(health.persistence, "d1+r2");
for (const [header, expected] of [
  ["cache-control", "private, no-store"],
  ["x-content-type-options", "nosniff"],
  ["x-frame-options", "DENY"],
  ["referrer-policy", "no-referrer"],
]) assert.equal((await fetch(`${base}/health`)).headers.get(header), expected);
assert.equal((await fetch(`${base}/api/auth/me`)).status, 401);
assert.equal((await fetch(`${base}/api/projects`)).status, 401);
assert.equal((await fetch(`${base}/api/private-assets`)).status, 401);
assert.equal((await fetch(`${base}/api/private-assets/file?path=avatars/${randomUUID()}/private.png`)).status, 401,
  "private object URL issuance requires an authenticated owner");
assert.equal((await fetch(`${base}/api/assets?scope=mine`)).status, 401,
  "private asset listing requires authentication");

const cors = await fetch(`${base}/api/projects`, {
  method: "OPTIONS",
  headers: { origin: "http://localhost:5173", "access-control-request-method": "POST" },
});
assert.equal(cors.status, 204);
assert.equal(cors.headers.get("access-control-allow-origin"), "http://localhost:5173");
assert.equal(cors.headers.get("access-control-allow-credentials"), "true");
const deniedCors = await fetch(`${base}/api/projects`, {
  method: "OPTIONS",
  headers: { origin: "https://attacker.example", "access-control-request-method": "POST" },
});
assert.equal(deniedCors.headers.get("access-control-allow-origin"), null);

const models = await expectJson(await fetch(`${base}/api/products/models`), 200);
const model = models.models.find((entry) => entry.id === "tee-classic");
assert.ok(model);
assert.deepEqual(model.print_surfaces.map(({ id }) => id), ["front", "back"]);

const runId = randomUUID();
const draftId = randomUUID();
const users = [
  { firstName: "Worker", lastName: "Owner", email: `phase1c-${runId}@example.invalid`, password: "Local-Worker-48291" },
  { firstName: "Worker", lastName: "Other", email: `phase1c-other-${runId}@example.invalid`, password: "Local-Worker-58291" },
];
const registrations = await Promise.all(users.map(async (user) => {
  const response = await fetch(`${base}/api/auth/register`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(user),
  });
  const data = await expectJson(response, 201);
  assert.match(response.headers.get("set-cookie") || "", /HttpOnly/i);
  assert.match(response.headers.get("set-cookie") || "", /SameSite=Lax/i);
  assert.ok(data.accessToken);
  return { ...user, id: data.user.id, token: data.accessToken, cookie: response.headers.get("set-cookie").split(";")[0] };
}));
const [owner, other] = registrations;
assert.equal((await authRequest("/api/auth/me", expiredAccessToken(owner.id, await localAccessSecret()))).status, 401,
  "expired access tokens are rejected");
const manifest = {
  owner: { email: owner.email, password: owner.password, id: owner.id, token: owner.token },
  other: { email: other.email, password: other.password, id: other.id, token: other.token },
};
await saveManifest(manifest);

const profile = (await expectJson(await authRequest("/api/users/profile", owner.token), 200)).user;
assert.equal(profile.email, owner.email);
assert.equal(Object.hasOwn(profile, "password_hash"), false);
const profileUpdate = (await expectJson(await authRequest("/api/users/profile", owner.token, {
  method: "PUT", headers: { "content-type": "application/json" },
  body: JSON.stringify({ role: "admin", owner_id: other.id, bio: "Perfil actualizado en prueba local", address: { city: "Córdoba" }, preferences: { newsletter: false, theme: "dark" } }),
}), 200)).user;
assert.equal(profileUpdate.bio, "Perfil actualizado en prueba local");
assert.equal(profileUpdate.address.city, "Córdoba");
assert.equal(profileUpdate.preferences.newsletter, false);
assert.equal(profileUpdate.role, "user", "profile updates must not grant admin role");
assert.equal((await authRequest("/api/users/profile", owner.token, {method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({preferences:{preview:"data:image/png;base64,AAAA"}})})).status,400);

const avatarForm = new FormData();
avatarForm.append("avatar", new Blob([pngBytes], {type:"image/png"}), "avatar.png");
const firstAvatar = await expectJson(await authRequest("/api/users/avatar", owner.token, {method:"POST",body:avatarForm}),201);
manifest.avatarUrl = firstAvatar.avatar_url; await saveManifest(manifest);
assert.equal(firstAvatar.expiresIn,300);
const avatarBytes = await fetch(firstAvatar.avatar_url); assert.equal(avatarBytes.status,200);
assert.deepEqual(Buffer.from(await avatarBytes.arrayBuffer()),pngBytes);
assert.equal((await authRequest(`/api/private-assets/file?path=${encodeURIComponent(`avatars/${owner.id}/${randomUUID()}.png`)}`,other.token)).status,404);
const ownerAvatar = await expectJson(await authRequest("/api/users/avatar",owner.token),200);
assert.ok(ownerAvatar.avatar_url);
const replaceForm = new FormData(); replaceForm.append("avatar",new Blob([pngBytes],{type:"image/png"}),"avatar-new.png");
const replacedAvatar = await expectJson(await authRequest("/api/users/avatar",owner.token,{method:"POST",body:replaceForm}),201);
assert.equal((await fetch(firstAvatar.avatar_url)).status,404,"replacing an avatar removes the previous R2 object");
manifest.avatarUrl=replacedAvatar.avatar_url; await saveManifest(manifest);
const invalidAvatar = new FormData(); invalidAvatar.append("avatar",new Blob(["not-image"],{type:"image/png"}),"bad.png");
assert.equal((await authRequest("/api/users/avatar",owner.token,{method:"POST",body:invalidAvatar})).status,415);
const invalidAvatarMime = new FormData(); invalidAvatarMime.append("avatar",new Blob([pngBytes],{type:"application/pdf"}),"bad.pdf");
assert.equal((await authRequest("/api/users/avatar",owner.token,{method:"POST",body:invalidAvatarMime})).status,415);
const oversizedAvatar = new FormData(); oversizedAvatar.append("avatar",new Blob([new Uint8Array(5*1024*1024+1)],{type:"image/png"}),"large.png");
assert.equal((await authRequest("/api/users/avatar",owner.token,{method:"POST",body:oversizedAvatar})).status,413);

const makeOrder = async (token, overrides={}) => authRequest("/api/orders",token,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({items:[{id:"1",name:"Neural Web Tee",price:12000,quantity:1,selectedSize:"M"}],shippingAddress:{city:"Córdoba"},...overrides})});
const order = (await expectJson(await makeOrder(owner.token),201)).order;
manifest.orderId=order.id; await saveManifest(manifest);
assert.equal(order.total,13500);
assert.equal((await makeOrder(owner.token,{items:[{id:"1",name:"Neural Web Tee",price:1,quantity:1,selectedSize:"M"}]})).status,422);
assert.equal((await makeOrder(owner.token,{items:[{id:"1",name:"Neural Web Tee",price:12000,quantity:1,selectedSize:"BAD"}]})).status,422);
assert.equal((await makeOrder(owner.token,{items:[{id:"1",name:"Neural Web Tee",price:12000,quantity:11,selectedSize:"M"}]})).status,422);
assert.equal((await authRequest(`/api/orders/${order.id}`,other.token)).status,404);
assert.equal((await authRequest(`/api/orders/${randomUUID()}`,owner.token)).status,404);
assert.equal((await expectJson(await authRequest("/api/users/orders",owner.token),200)).orders.length,1);
assert.equal((await expectJson(await authRequest("/api/users/orders",other.token),200)).orders.length,0);
assert.equal((await expectJson(await authRequest(`/api/orders/${order.id}`,owner.token),200)).order.id,order.id);
const preference = await expectJson(await authRequest("/api/payments/create_preference",owner.token,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({orderId:order.id})}),201);
manifest.paymentId=preference.paymentId; await saveManifest(manifest);
assert.equal(preference.simulation,true);
const sandbox = await fetch(preference.init_point); assert.equal(sandbox.status,200); assert.match(await sandbox.text(),/no realiza cobros/);
assert.equal((await authRequest(`/api/payments/${preference.paymentId}`,other.token)).status,404);
const paid = await expectJson(await authRequest(`/api/payments/${preference.paymentId}/simulate`,owner.token,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({status:"approved"})}),200);
assert.equal(paid.payment.status,"approved");
const paidDetail=(await expectJson(await authRequest(`/api/orders/${order.id}`,owner.token),200)).order;
assert.equal(paidDetail.status,"paid");
assert.ok(paidDetail.history.some((event)=>event.to_status==="paid"));
assert.ok(paidDetail.payment.history.some((event)=>event.to_status==="approved"));
assert.equal((await authRequest(`/api/payments/${preference.paymentId}/simulate`,owner.token,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({status:"rejected"})})).status,409);
const cancelledOrder=(await expectJson(await makeOrder(owner.token),201)).order;
assert.equal((await authRequest(`/api/orders/${cancelledOrder.id}/status`,owner.token,{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({status:"paid"})})).status,403);
assert.equal((await expectJson(await authRequest(`/api/orders/${cancelledOrder.id}/status`,owner.token,{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({status:"cancelled",reason:"test"})}),200)).order.status,"cancelled");
assert.equal((await authRequest(`/api/orders/${cancelledOrder.id}/status`,other.token,{method:"PUT",headers:{"content-type":"application/json"},body:JSON.stringify({status:"paid"})})).status,404);
const guestRejected = await expectJson(await fetch(`${base}/api/payments/create_preference`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cart:[{id:"2",name:"Void Minimal Tee",price:10000,quantity:1,selectedSize:"S"}]})}),201);
const guestCancelled = await expectJson(await fetch(`${base}/api/payments/create_preference`,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({cart:[{id:"2",name:"Void Minimal Tee",price:10000,quantity:1,selectedSize:"S"}]})}),201);
manifest.guestOrderIds=[guestRejected.orderId,guestCancelled.orderId]; await saveManifest(manifest);
for (const [flow,status] of [[guestRejected,"rejected"],[guestCancelled,"cancelled"]]) {
  const checkout=new URL(flow.init_point); const form=new URLSearchParams({token:checkout.searchParams.get("token"),status});
  assert.equal((await fetch(`${base}/api/payments/${flow.paymentId}/simulate`,{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:form,redirect:"manual"})).status,303);
  assert.match(await (await fetch(flow.init_point)).text(),new RegExp(status));
}

const projectBody = {
  id: randomUUID(),
  draftId,
  owner_id: other.id,
  name: "Remera persistente Fase 1C",
  productRef: "tee-classic",
  productCategory: "textil",
  variant: { catalogProductId: "4", size: "L", color: "#0486D7", surfaceId: "front" },
  canvas: {
    version: "7.4.0",
    width: 450,
    height: 600,
    products: { "tee-classic": { surfaces: {
      front: { version: "7.4.0", width: 450, height: 600, objects: [{ type: "textbox", text: "Frente inicial" }] },
      back: { version: "7.4.0", width: 450, height: 600, objects: [{ type: "textbox", text: "Espalda inicial" }] },
    } } },
  },
  production: { source: "local-integration-test" },
};
const createResult = await expectJson(await authRequest("/api/projects", owner.token, {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(projectBody),
}), 201);
const project = createResult.project;
manifest.projectId = project.id;
await saveManifest(manifest);
assert.equal(project.id, draftId);
assert.equal(project.product_ref, "tee-classic");
assert.deepEqual(project.variant, projectBody.variant);
assert.equal(project.production.products["tee-classic"].surfaces.front.widthPx, 3543);
assert.equal(project.production.products["tee-classic"].surfaces.back.heightPx, 4724);
assert.equal(Object.hasOwn(project, "owner_id"), false);

const form = new FormData();
form.append("projectId", project.id);
form.append("image", new Blob([pngBytes], { type: "image/png" }), "private-mark.png");
const uploaded = (await expectJson(await authRequest("/api/private-assets", owner.token, { method: "POST", body: form }), 201)).asset;
manifest.assetPath = uploaded.path;
await saveManifest(manifest);
assert.ok(uploaded.path.startsWith(`${owner.id}/${project.id}/`));
assert.equal(uploaded.expiresIn, 300);

const firstCanvas = project.canvas.products["tee-classic"].surfaces.front;
firstCanvas.objects.push({
  type: "image",
  privateAssetPath: uploaded.path,
  src: `private-asset:${uploaded.path}`,
});
project.canvas.products["tee-classic"].surfaces.back.objects.push({ type: "textbox", text: "Dorso actualizado" });
const updateBody = {
  ...projectBody,
  id: randomUUID(),
  draftId: randomUUID(),
  name: "Remera guardada con imagen privada",
  canvas: project.canvas,
};
const updated = (await expectJson(await authRequest(`/api/projects/${project.id}`, owner.token, {
  method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(updateBody),
}), 200)).project;
assert.equal(updated.id, project.id, "PUT must update only the URL ID");
assert.equal(updated.name, updateBody.name);
assert.equal(updated.variant.catalogProductId, "4");
assert.equal(updated.variant.size, "L");
assert.equal(updated.variant.color, "#0486D7");
assert.equal(updated.canvas.products["tee-classic"].surfaces.front.objects[1].privateAssetPath, uploaded.path);
assert.equal(updated.canvas.products["tee-classic"].surfaces.back.objects[1].text, "Dorso actualizado");

const listed = (await expectJson(await authRequest("/api/projects", owner.token), 200)).projects;
assert.equal(listed.length, 1);
assert.equal(listed[0].id, project.id);
assert.deepEqual((await expectJson(await authRequest(`/api/projects/${project.id}`, owner.token), 200)).project.canvas, updated.canvas);
assert.deepEqual((await expectJson(await authRequest("/api/projects", other.token), 200)).projects, []);
assert.equal((await authRequest(`/api/projects/${project.id}`, other.token)).status, 404);
assert.equal((await authRequest(`/api/projects/${project.id}`, other.token, {
  method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "foreign edit" }),
})).status, 404);
assert.equal((await authRequest(`/api/projects/${project.id}`, other.token, { method: "DELETE" })).status, 404);

const privateParams = new URLSearchParams({ path: uploaded.path });
assert.equal((await fetch(`${base}/api/private-assets/file?${privateParams}`)).status, 401,
  "an unauthenticated user cannot request a signed private asset URL");
assert.equal((await authRequest(`/api/private-assets/file?${privateParams}`, other.token)).status, 403);
const listedAssets = (await expectJson(await authRequest(`/api/private-assets?projectId=${project.id}`, owner.token), 200)).assets;
assert.equal(listedAssets.length, 1);
assert.equal(listedAssets[0].path, uploaded.path);
assert.equal(listedAssets[0].expiresIn, 300);
const renewed = (await expectJson(await authRequest(`/api/private-assets/file?${privateParams}`, owner.token), 200));
assert.equal(renewed.expiresIn, 300);
const downloaded = await fetch(renewed.url);
assert.equal(downloaded.status, 200);
assert.equal(downloaded.headers.get("cache-control"), "private, no-store");
assert.equal(downloaded.headers.get("referrer-policy"), "no-referrer");
assert.deepEqual(Buffer.from(await downloaded.arrayBuffer()), pngBytes);
const tampered = new URL(renewed.url);
tampered.searchParams.set("path", `${other.id}/${project.id}/${uploaded.path.split("/").at(-1)}`);
assert.equal((await fetch(tampered)).status, 403);

const assetForm = new FormData();
assetForm.append("image", new Blob([pngBytes], { type: "image/png" }), "catalog-mark.png");
assetForm.append("name", "Catálogo de prueba");
assetForm.append("category", "streetwear");
assetForm.append("subcategory", "remeras");
assetForm.append("license", "test-only");
assetForm.append("tags", "neon,worker");
assetForm.append("metadata", JSON.stringify({ source: "local-test" }));
const uploadedCatalogAsset = (await expectJson(await authRequest("/api/assets", owner.token, {
  method: "POST", body: assetForm,
}), 201)).asset;
manifest.catalogAssetId = uploadedCatalogAsset.id;
await saveManifest(manifest);
assert.equal(uploadedCatalogAsset.is_public, false);
assert.ok(uploadedCatalogAsset.url.includes("/api/private-assets/file?"));
const myAssets = (await expectJson(await authRequest("/api/assets?scope=mine&page=1&limit=18", owner.token), 200));
assert.equal(myAssets.pagination.total, 1);
assert.equal(myAssets.assets[0].id, uploadedCatalogAsset.id);
assert.equal((await expectJson(await authRequest(`/api/assets/${uploadedCatalogAsset.id}`, owner.token), 200)).asset.name, "Catálogo de prueba");
assert.equal((await authRequest(`/api/assets/${uploadedCatalogAsset.id}`, other.token)).status, 404);
assert.equal((await authRequest(`/api/assets/${uploadedCatalogAsset.id}`, other.token, {
  method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "foreign edit" }),
})).status, 403);
assert.equal((await authRequest(`/api/assets/${uploadedCatalogAsset.id}`, other.token, { method: "DELETE" })).status, 403);
assert.equal((await fetch(`${base}/api/assets?limit=18&page=1`).then((response) => response.json())).pagination.total, 0,
  "private assets must not appear in the public catalog");
const updatedCatalogAsset = (await expectJson(await authRequest(`/api/assets/${uploadedCatalogAsset.id}`, owner.token, {
  method: "PUT", headers: { "content-type": "application/json" },
  body: JSON.stringify({ name: "Asset actualizado", tags: ["actualizado"], metadata: { source: "updated-test" } }),
}), 200)).asset;
assert.equal(updatedCatalogAsset.name, "Asset actualizado");
assert.deepEqual(updatedCatalogAsset.tags, ["actualizado"]);
const openedAsset = await fetch(updatedCatalogAsset.url);
assert.equal(openedAsset.status, 200);
assert.deepEqual(Buffer.from(await openedAsset.arrayBuffer()), pngBytes);
assert.equal((await authRequest(`/api/assets/${randomUUID()}`, owner.token)).status, 404);
assert.equal((await authRequest(`/api/private-assets/file?path=${encodeURIComponent(`catalog/${owner.id}/../${randomUUID()}.png`)}`, owner.token)).status, 403);
const invalidAssetForm = new FormData();
invalidAssetForm.append("image", new Blob(["not an image"], { type: "image/png" }), "invalid.png");
assert.equal((await authRequest("/api/assets", owner.token, { method: "POST", body: invalidAssetForm })).status, 415);

const designForm = new FormData();
designForm.append("image", new Blob([pngBytes], { type: "image/png" }), "community-design.png");
designForm.append("title", "Diseño comunitario local");
designForm.append("description", "Registro sintético para integración");
designForm.append("category", "streetwear");
designForm.append("tags", "worker,local");
designForm.append("isPublic", "true");
designForm.append("projectId", project.id);
designForm.append("productRef", "tee-classic");
designForm.append("designData", JSON.stringify({ surfaces: ["front"] }));
const createdDesign = (await expectJson(await authRequest("/api/designs", owner.token, {
  method: "POST", body: designForm,
}), 201)).design;
manifest.designId = createdDesign.id;
await saveManifest(manifest);
assert.equal(createdDesign.owner_id, owner.id);
assert.equal(createdDesign.status, "pending", "public designs remain hidden until approved");
assert.equal((await expectJson(await authRequest("/api/designs/mine?page=1&limit=12", owner.token), 200)).pagination.total, 1);
assert.equal((await expectJson(await fetch(`${base}/api/designs?page=1&limit=12`), 200)).pagination.total, 0);
assert.equal((await authRequest(`/api/designs/${createdDesign.id}`, other.token)).status, 404);
assert.equal((await authRequest(`/api/designs/${createdDesign.id}`, other.token, {
  method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ title: "intrusión" }),
})).status, 403);
assert.equal((await authRequest(`/api/designs/${createdDesign.id}`, other.token, { method: "DELETE" })).status, 403);
assert.equal((await authRequest(`/api/designs/${randomUUID()}`, owner.token)).status, 404);
const openedDesign = (await expectJson(await authRequest(`/api/designs/${createdDesign.id}`, owner.token), 200)).design;
assert.equal(openedDesign.title, "Diseño comunitario local");
const changedDesign = (await expectJson(await authRequest(`/api/designs/${createdDesign.id}`, owner.token, {
  method: "PUT", headers: { "content-type": "application/json" },
  body: JSON.stringify({ title: "Diseño actualizado", description: "Persistir cambios", tags: ["edited"] }),
}), 200)).design;
assert.equal(changedDesign.title, "Diseño actualizado");
assert.deepEqual(changedDesign.tags, ["edited"]);
assert.equal((await authRequest(`/api/designs/${createdDesign.id}`, owner.token, {
  method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ status: "approved" }),
})).status, 403, "normal users cannot moderate designs");
const foreignProjectDesign = new FormData();
foreignProjectDesign.append("image", new Blob([pngBytes], { type: "image/png" }), "foreign-project.png");
foreignProjectDesign.append("projectId", project.id);
assert.equal((await authRequest("/api/designs", other.token, { method: "POST", body: foreignProjectDesign })).status, 404,
  "design creation must reject another user's project");
const inlineDesignForm = new FormData();
inlineDesignForm.append("image", new Blob([pngBytes], { type: "image/png" }), "inline-test.png");
inlineDesignForm.append("designData", JSON.stringify({ src: "data:image/png;base64,AAAA" }));
assert.equal((await authRequest("/api/designs", owner.token, { method: "POST", body: inlineDesignForm })).status, 400,
  "design route must reject data URI payloads in JSON metadata");

const refreshResponse = await fetch(`${base}/api/auth/refresh`, {
  method: "POST", headers: { cookie: owner.cookie, origin: "http://localhost:5173" },
});
const refreshData = await expectJson(refreshResponse, 200);
assert.ok(refreshData.accessToken);
const rotatedCookie = refreshResponse.headers.get("set-cookie").split(";")[0];
assert.equal((await fetch(`${base}/api/auth/refresh`, { method: "POST", headers: { cookie: owner.cookie, origin: "http://localhost:5173" } })).status, 401);
assert.equal((await fetch(`${base}/api/auth/refresh`, { method: "POST", headers: { cookie: rotatedCookie, origin: "https://attacker.example" } })).status, 403);
assert.equal((await authRequest("/api/auth/me", refreshData.accessToken)).status, 200);

const changedPassword = "Local-Worker-68291";
await expectJson(await authRequest("/api/users/change-password", refreshData.accessToken, {
  method: "PUT", headers: { "content-type": "application/json" },
  body: JSON.stringify({ currentPassword: owner.password, newPassword: changedPassword }),
}), 200);
owner.password = changedPassword;
assert.equal((await fetch(`${base}/api/auth/login`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: owner.email, password: "Local-Worker-48291" }),
})).status, 401);
const validLogin = await fetch(`${base}/api/auth/login`, {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ email: owner.email, password: owner.password }),
});
assert.equal(validLogin.status, 200);
const validLoginData = await validLogin.json();
const validLoginCookie = validLogin.headers.get("set-cookie").split(";")[0];
assert.equal((await authRequest("/api/auth/me", refreshData.accessToken)).status, 401, "password change revokes previous access tokens");
assert.equal((await authRequest("/api/auth/logout", validLoginData.accessToken, { method: "POST" })).status, 200);
assert.equal((await authRequest("/api/auth/me", validLoginData.accessToken)).status, 401, "logout revokes access tokens immediately");
assert.equal((await fetch(`${base}/api/auth/refresh`, {
  method: "POST", headers: { cookie: validLoginCookie, origin: "http://localhost:5173" },
})).status, 401, "logout revokes the refresh token");

let rateLimitResponse;
for (let attempt = 0; attempt < 110; attempt += 1) {
  rateLimitResponse = await fetch(`${base}/api/auth/register`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "invalid" }),
  });
  if (rateLimitResponse.status === 429) break;
  assert.equal(rateLimitResponse.status, 422);
}
assert.equal(rateLimitResponse.status, 429, "repeated registration attempts are rate limited");

let likeRateLimitResponse;
for (let attempt = 0; attempt < 31; attempt += 1) {
  likeRateLimitResponse = await fetch(`${base}/api/designs/${randomUUID()}/like`, { method: "POST" });
  if (likeRateLimitResponse.status === 429) break;
  assert.equal(likeRateLimitResponse.status, 404);
}
assert.equal(likeRateLimitResponse.status, 429, "anonymous design likes are rate limited per IP");

await saveManifest({
  ...manifest,
  owner: { ...manifest.owner, password: owner.password },
  catalogAssetId: uploadedCatalogAsset.id,
  designId: createdDesign.id,
  rotatedRefreshCookie: rotatedCookie,
});

console.log("LOCAL D1/R2 phase: auth/profile/preferences, password change, avatar replacement, orders, simulated payments, project/assets/design CRUD passed");
console.log("Owner isolation, invalid prices/variants/files, payment transitions, private signed URLs and foreign-user rejection passed");
console.log("Restart phase manifest saved locally; the wrapper restarts workerd before the persistence check.");
