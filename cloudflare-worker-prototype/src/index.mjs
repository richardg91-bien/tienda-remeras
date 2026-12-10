import {
  containsInlineImage,
  isValidPrivateProjectAssetKey,
  isValidStoredObjectKey,
  normalizeTags,
} from "./assets-designs-utils.mjs";
import { calculateShippingCents, canTransitionOrder, canTransitionPayment, orderStatusForPayment, priceToCents } from "./commerce-utils.mjs";
import { DESIGN_LIBRARY_CATEGORIES, DESIGN_LICENSE_STATUSES } from "../../src/data/designLibraryCategories.js";

const ACCESS_TTL_SECONDS = 15 * 60;
const REFRESH_TTL_SECONDS = 30 * 24 * 60 * 60;
const SIGNED_ASSET_TTL_SECONDS = 5 * 60;
const PBKDF2_ITERATIONS = 600_000;
const MAX_JSON_BYTES = 9 * 1024 * 1024;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

class ApiError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const encoder = new TextEncoder();
const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", ...headers },
});

function recordSecurityEvent(event, outcome, status) {
  console.warn("security_event", { event, outcome, status });
}

function encodeBase64Url(value) {
  const bytes = typeof value === "string" ? encoder.encode(value) : value;
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
}

function decodeBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

async function hmacKey(secret) {
  if (!secret) throw new ApiError(503, "Autenticación no configurada.", "auth_unavailable");
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function signToken(claims, secret) {
  const header = encodeBase64Url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = encodeBase64Url(JSON.stringify(claims));
  const input = `${header}.${payload}`;
  const signature = await crypto.subtle.sign("HMAC", await hmacKey(secret), encoder.encode(input));
  return `${input}.${encodeBase64Url(new Uint8Array(signature))}`;
}

async function verifyToken(token, secret, expectedType) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw new ApiError(401, "Token inválido.", "invalid_token");
  let header;
  let claims;
  let signature;
  try {
    header = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0])));
    claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1])));
    signature = decodeBase64Url(parts[2]);
  } catch {
    throw new ApiError(401, "Token inválido.", "invalid_token");
  }
  if (header.alg !== "HS256" || header.typ !== "JWT" || claims.typ !== expectedType
      || !claims.sub || !Number.isInteger(claims.exp) || claims.exp <= Math.floor(Date.now() / 1000)) {
    throw new ApiError(401, "Token inválido o vencido.", "invalid_token");
  }
  const valid = await crypto.subtle.verify("HMAC", await hmacKey(secret), signature, encoder.encode(`${parts[0]}.${parts[1]}`));
  if (!valid) throw new ApiError(401, "Token inválido.", "invalid_token");
  return claims;
}

async function digestHex(value) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function passwordHash(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS }, material, 256);
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${encodeBase64Url(salt)}$${encodeBase64Url(new Uint8Array(bits))}`;
}

async function verifyPassword(password, encoded) {
  const [algorithm, iterationText, saltText, hashText, extra] = String(encoded || "").split("$");
  const iterations = Number(iterationText);
  if (algorithm !== "pbkdf2-sha256" || iterations !== PBKDF2_ITERATIONS || !saltText || !hashText || extra) return false;
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: decodeBase64Url(saltText), iterations }, material, 256);
  const actual = new Uint8Array(bits);
  const expected = decodeBase64Url(hashText);
  if (actual.length !== expected.length) return false;
  let mismatch = 0;
  for (let i = 0; i < actual.length; i += 1) mismatch |= actual[i] ^ expected[i];
  return mismatch === 0;
}

function parseCookie(request, name) {
  const value = request.headers.get("cookie") || "";
  for (const part of value.split(";")) {
    const separator = part.indexOf("=");
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    return decodeURIComponent(part.slice(separator + 1).trim());
  }
  return "";
}

function refreshCookie(request, token, maxAge = REFRESH_TTL_SECONDS) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `refreshToken=${encodeURIComponent(token)}; HttpOnly${secure}; SameSite=Lax; Path=/api/auth; Max-Age=${maxAge}`;
}

function userResponse(user, avatarUrl = "") {
  return {
    id: user.id,
    first_name: user.first_name,
    last_name: user.last_name,
    email: user.email,
    phone: user.phone || "",
    role: user.role || "user",
    is_verified: Boolean(user.is_verified),
    avatar_url: avatarUrl,
    bio: user.bio || "",
    address: parseJson(user.address, {}),
    preferences: parseJson(user.preferences, {}),
    created_at: user.created_at,
  };
}

async function userResponseForRequest(request, env, user) {
  let avatarUrl = "";
  if (user.avatar_url && isValidStoredObjectKey(user.avatar_url)) {
    const segments = user.avatar_url.split("/");
    if (segments[0] === "avatars" && segments[1] === user.id && await env.PRIVATE_ASSETS.head(user.avatar_url)) {
      avatarUrl = await signAssetUrl(request, env, user.avatar_url);
    }
  }
  return userResponse(user, avatarUrl);
}

function parseJson(value, fallback) {
  if (value && typeof value === "object") return value;
  try { return JSON.parse(value); } catch { return fallback; }
}

async function issueTokens(env, user) {
  const now = Math.floor(Date.now() / 1000);
  const version = Number(user.auth_version) || 0;
  const accessToken = await signToken({ sub: user.id, id: user.id, ver: version, typ: "access", jti: encodeBase64Url(crypto.getRandomValues(new Uint8Array(16))), iat: now, exp: now + ACCESS_TTL_SECONDS }, env.JWT_SECRET);
  const refreshToken = await signToken({ sub: user.id, id: user.id, ver: version, typ: "refresh", jti: encodeBase64Url(crypto.getRandomValues(new Uint8Array(16))), iat: now, exp: now + REFRESH_TTL_SECONDS }, env.JWT_REFRESH_SECRET);
  const refreshHash = await digestHex(refreshToken);
  await env.DB.prepare("UPDATE users SET refresh_token_hash = ?, updated_at = ? WHERE id = ?")
    .bind(refreshHash, new Date().toISOString(), user.id).run();
  return { accessToken, refreshToken };
}

async function authenticatedUser(request, env) {
  const header = request.headers.get("authorization") || "";
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) throw new ApiError(401, "No autenticado. Token requerido.", "unauthorized");
  const claims = await verifyToken(match[1], env.JWT_SECRET, "access");
  const user = await env.DB.prepare(`
    SELECT id, first_name, last_name, email, phone, role, is_verified, avatar_url, bio, address, preferences, created_at, auth_version
    FROM users WHERE id = ?
  `).bind(claims.sub).first();
  if (!user) throw new ApiError(401, "Usuario no encontrado.", "unauthorized");
  if (Number(claims.ver) !== Number(user.auth_version)) throw new ApiError(401, "Sesión revocada.", "session_revoked");
  return user;
}

async function applyAuthRateLimit(request, env, { scope = "auth", maxAttempts: requestedMaxAttempts } = {}) {
  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const bucketStart = Math.floor(Date.now() / 900_000) * 900_000;
  const clientKey = await digestHex(`${env.RATE_LIMIT_SECRET || env.JWT_SECRET}:${scope}:${ip}`);
  const result = await env.DB.prepare(`
    INSERT INTO auth_rate_limits (client_key, window_start, attempts)
    VALUES (?, ?, 1)
    ON CONFLICT(client_key, window_start) DO UPDATE SET attempts = attempts + 1
    RETURNING attempts
  `).bind(clientKey, bucketStart).first();
  const maxAttempts = Math.max(1, Math.min(100, Number(requestedMaxAttempts) || Number(env.AUTH_RATE_LIMIT) || 10));
  if (result?.attempts > maxAttempts) throw new ApiError(429, "Demasiados intentos. Esperá 15 minutos.", "rate_limited");
  if (result?.attempts === 1) {
    await env.DB.prepare("DELETE FROM auth_rate_limits WHERE window_start < ?").bind(bucketStart - 3_600_000).run();
  }
}

async function register(request, env) {
  await applyAuthRateLimit(request, env);
  const body = await readJson(request);
  const firstName = String(body.firstName || "").trim();
  const lastName = String(body.lastName || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const phone = String(body.phone || "").trim();
  if (!firstName || firstName.length > 50 || !lastName || lastName.length > 50
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254
      || password.length < 8 || password.length > 128 || !/[A-Za-z]/.test(password) || !/\d/.test(password)
      || phone.length > 30) {
    throw new ApiError(422, "Revisá los datos ingresados.", "invalid_registration");
  }
  const id = crypto.randomUUID();
  const hash = await passwordHash(password);
  try {
    await env.DB.prepare(`
      INSERT INTO users (id, first_name, last_name, email, phone, password_hash, role, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, 'user', ?, ?)
    `).bind(id, firstName, lastName, email, phone, hash, new Date().toISOString(), new Date().toISOString()).run();
  } catch (error) {
    if (String(error?.message || "").toLowerCase().includes("unique")) {
      throw new ApiError(409, "Ya existe una cuenta con ese email.", "email_exists");
    }
    throw error;
  }
  const user = await env.DB.prepare(`
    SELECT id, first_name, last_name, email, phone, role, is_verified, avatar_url, bio, address, preferences, created_at
    FROM users WHERE id = ?
  `).bind(id).first();
  const tokens = await issueTokens(env, user);
  const response = json({ message: "Cuenta creada exitosamente.", accessToken: tokens.accessToken, user: await userResponseForRequest(request, env, user) }, 201);
  response.headers.append("set-cookie", refreshCookie(request, tokens.refreshToken));
  recordSecurityEvent("auth.register", "success", 201);
  return response;
}

async function login(request, env) {
  await applyAuthRateLimit(request, env);
  const body = await readJson(request);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const user = await env.DB.prepare("SELECT * FROM users WHERE email = ?").bind(email).first();
  if (!user || !(await verifyPassword(password, user.password_hash))) {
    recordSecurityEvent("auth.login", "rejected", 401);
    throw new ApiError(401, "Email o contraseña incorrectos.", "invalid_credentials");
  }
  const tokens = await issueTokens(env, user);
  const response = json({ message: "Login exitoso.", accessToken: tokens.accessToken, user: await userResponseForRequest(request, env, user) });
  response.headers.append("set-cookie", refreshCookie(request, tokens.refreshToken));
  recordSecurityEvent("auth.login", "success", 200);
  return response;
}

async function refresh(request, env) {
  const token = parseCookie(request, "refreshToken");
  if (!token) throw new ApiError(401, "Refresh token requerido.", "refresh_required");
  const claims = await verifyToken(token, env.JWT_REFRESH_SECRET, "refresh");
  const storedHash = await digestHex(token);
  const user = await env.DB.prepare(`
    SELECT id, first_name, last_name, email, phone, role, is_verified, avatar_url, bio, address, preferences, created_at,
      refresh_token_hash, auth_version
    FROM users WHERE id = ?
  `).bind(claims.sub).first();
  if (!user || Number(claims.ver) !== Number(user.auth_version) || user.refresh_token_hash !== storedHash) {
    throw new ApiError(401, "Refresh token inválido o revocado.", "invalid_refresh_token");
  }
  const tokens = await issueTokens(env, user);
  const response = json({ accessToken: tokens.accessToken });
  response.headers.append("set-cookie", refreshCookie(request, tokens.refreshToken));
  return response;
}

async function logout(request, env, user) {
  await env.DB.prepare("UPDATE users SET refresh_token_hash = NULL, auth_version = auth_version + 1, updated_at = ? WHERE id = ?")
    .bind(new Date().toISOString(), user.id).run();
  const response = json({ message: "Sesión cerrada." });
  response.headers.append("set-cookie", refreshCookie(request, "", 0));
  recordSecurityEvent("auth.logout", "success", 200);
  return response;
}

async function updateProfile(request, env, user) {
  const body = await readJson(request);
  const current = await env.DB.prepare("SELECT first_name, last_name, phone, bio, address, preferences FROM users WHERE id = ?")
    .bind(user.id).first();
  const firstName = body.firstName === undefined ? current.first_name : String(body.firstName).trim();
  const lastName = body.lastName === undefined ? current.last_name : String(body.lastName).trim();
  const phone = body.phone === undefined ? current.phone : String(body.phone).trim();
  const bio = body.bio === undefined ? current.bio : String(body.bio).trim();
  const address = body.address === undefined ? parseJson(current.address, {}) : {
    ...parseJson(current.address, {}), ...(body.address && typeof body.address === "object" && !Array.isArray(body.address) ? body.address : {}),
  };
  const preferences = body.preferences === undefined ? parseJson(current.preferences, {}) : {
    ...parseJson(current.preferences, {}), ...(body.preferences && typeof body.preferences === "object" && !Array.isArray(body.preferences) ? body.preferences : {}),
  };
  if (body.address !== undefined && (!body.address || typeof body.address !== "object" || Array.isArray(body.address))) {
    throw new ApiError(422, "La dirección debe ser un objeto.", "invalid_profile");
  }
  if (body.preferences !== undefined && (!body.preferences || typeof body.preferences !== "object" || Array.isArray(body.preferences))) {
    throw new ApiError(422, "Las preferencias deben ser un objeto.", "invalid_profile");
  }
  if (Object.entries(address).some(([key, value]) => key.length > 40 || String(value).length > 200)
      || Object.entries(preferences).length > 30 || JSON.stringify(preferences).length > 4096) {
    throw new ApiError(422, "Dirección o preferencias inválidas.", "invalid_profile");
  }
  rejectInlineImages(preferences);
  if (!firstName || firstName.length > 50 || !lastName || lastName.length > 50
      || (phone && !/^\+?[\d\s\-()]{7,20}$/.test(phone)) || bio.length > 200) {
    throw new ApiError(422, "Revisá los datos del perfil.", "invalid_profile");
  }
  await env.DB.prepare("UPDATE users SET first_name=?, last_name=?, phone=?, bio=?, address=?, preferences=?, updated_at=? WHERE id=?")
    .bind(firstName, lastName, phone, bio, JSON.stringify(address), JSON.stringify(preferences), new Date().toISOString(), user.id).run();
  const updated = await env.DB.prepare(`SELECT id, first_name, last_name, email, phone, role, is_verified, avatar_url, bio, address, preferences, created_at FROM users WHERE id = ?`)
    .bind(user.id).first();
  return json({ message: "Perfil actualizado.", user: await userResponseForRequest(request, env, updated) });
}

async function changePassword(request, env, user) {
  const body = await readJson(request);
  const currentPassword = String(body.currentPassword || "");
  const newPassword = String(body.newPassword || "");
  const stored = await env.DB.prepare("SELECT password_hash FROM users WHERE id = ?").bind(user.id).first();
  if (!stored || !(await verifyPassword(currentPassword, stored.password_hash))) {
    throw new ApiError(401, "Contraseña actual incorrecta.", "invalid_current_password");
  }
  if (newPassword.length < 8 || newPassword.length > 128 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
    throw new ApiError(422, "La contraseña debe tener al menos 8 caracteres e incluir letras y números.", "invalid_password");
  }
  const hash = await passwordHash(newPassword);
  await env.DB.prepare("UPDATE users SET password_hash=?, refresh_token_hash=NULL, auth_version = auth_version + 1, updated_at=? WHERE id=?")
    .bind(hash, new Date().toISOString(), user.id).run();
  recordSecurityEvent("auth.password_change", "success", 200);
  return json({ message: "Contraseña actualizada exitosamente." });
}

async function readJson(request) {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_JSON_BYTES) throw new ApiError(413, "La solicitud supera el tamaño permitido.", "payload_too_large");
  let value;
  try { value = await request.json(); }
  catch { throw new ApiError(400, "JSON inválido.", "invalid_json"); }
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ApiError(400, "Se esperaba un objeto JSON.", "invalid_json_shape");
  }
  return value;
}

function projectRecord(row) {
  return {
    ...row,
    variant: parseJson(row.variant, {}),
    canvas: parseJson(row.canvas, {}),
    production: parseJson(row.production, {}),
  };
}

async function loadProductModel(env, productRef) {
  const row = await env.DB.prepare(`
    SELECT id, category, name, variant_schema, print_surfaces, production_template, active,
      catalog_status, dimension_evidence, dimensions_verified_at, dimensions_verified_by,
      production_enabled_at, production_enabled_by
    FROM product_models WHERE id = ?
  `).bind(productRef).first();
  if (!row) throw new ApiError(400, "El producto seleccionado no existe o no está activo.", "invalid_product");
  assertProductModelState(row);
  if (Number(row.active) !== 1 || row.catalog_status !== "production_enabled") {
    throw new ApiError(400, "El producto seleccionado no existe o no está activo.", "invalid_product");
  }
  return {
    ...row,
    variant_schema: parseJson(row.variant_schema, {}),
    print_surfaces: parseJson(row.print_surfaces, []),
    production_template: parseJson(row.production_template, {}),
  };
}

function productModelSurfacesAreVerified(value) {
  const surfaces = parseJson(value, []);
  return Array.isArray(surfaces) && surfaces.length > 0 && surfaces.every((surface) => {
    if (surface?.physicalDimensionsVerified !== true) return false;
    const diameter = Number(surface.diameterMm);
    const width = Number(surface.widthMm) || diameter;
    const height = Number(surface.heightMm) || diameter;
    return Number.isFinite(width) && width > 0 && Number.isFinite(height) && height > 0;
  });
}

function productModelEvidenceIsPresent(value) {
  const evidence = parseJson(value, null);
  return Boolean(evidence && typeof evidence === "object" && !Array.isArray(evidence)
    && String(evidence.source || "").trim() && String(evidence.reference || "").trim());
}

function productModelStateIsConsistent(row) {
  const active = Number(row.active);
  const verified = productModelEvidenceIsPresent(row.dimension_evidence)
    && Boolean(row.dimensions_verified_at) && Boolean(row.dimensions_verified_by)
    && productModelSurfacesAreVerified(row.print_surfaces);
  if (row.catalog_status === "draft") {
    return active === 0 && !row.dimensions_verified_at && !row.dimensions_verified_by
      && !row.production_enabled_at && !row.production_enabled_by;
  }
  if (row.catalog_status === "verified") {
    return active === 0 && verified && !row.production_enabled_at && !row.production_enabled_by;
  }
  if (row.catalog_status === "production_enabled") {
    return active === 1 && verified && Boolean(row.production_enabled_at) && Boolean(row.production_enabled_by);
  }
  return false;
}

function assertProductModelState(row) {
  if (!productModelStateIsConsistent(row)) {
    throw new ApiError(503, "El estado del modelo de catálogo no es coherente.", "product_model_state_invalid");
  }
}

function productModelRecord(row, { includeDrafts = false } = {}) {
  const isDraft = row.catalog_status === "draft";
  const isProductionEnabled = row.catalog_status === "production_enabled";
  const record = {
    id: row.id,
    category: row.category,
    name: row.name,
    variant_schema: isDraft ? {} : parseJson(row.variant_schema, {}),
    print_surfaces: isDraft ? [] : parseJson(row.print_surfaces, []),
    production_template: isProductionEnabled ? parseJson(row.production_template, {}) : {},
  };
  return includeDrafts ? { ...record, active: Number(row.active), catalog_status: row.catalog_status } : record;
}

function collectPrivateAssetPaths(value, paths = new Set()) {
  if (!value || typeof value !== "object") return paths;
  if (Array.isArray(value)) {
    value.forEach((item) => collectPrivateAssetPaths(item, paths));
    return paths;
  }
  if (typeof value.src === "string" && /^data:image\//i.test(value.src)) {
    throw new ApiError(400, "Las imágenes privadas deben subirse a R2 antes de guardar el proyecto.", "inline_image_not_allowed");
  }
  if (value.privateAssetPath !== undefined) {
    if (typeof value.privateAssetPath !== "string") throw new ApiError(400, "Referencia de imagen privada inválida.", "invalid_private_asset_path");
    paths.add(value.privateAssetPath);
  }
  Object.values(value).forEach((item) => collectPrivateAssetPaths(item, paths));
  return paths;
}

function expectedR2Key(path, userId, projectId) {
  if (typeof path !== "string") return false;
  const segments = path.split("/");
  if (segments.length !== 3 || segments[0] !== userId || segments[1] !== projectId) return false;
  return /^[0-9a-f-]{36}\.(png|jpe?g|webp|svg)$/i.test(segments[2]);
}

async function ensureProjectAssets(env, userId, projectId, canvas) {
  const paths = collectPrivateAssetPaths(canvas);
  for (const path of paths) {
    if (!expectedR2Key(path, userId, projectId)) {
      const libraryTable = await env.DB.prepare("SELECT 1 AS available FROM sqlite_master WHERE type = 'table' AND name = 'design_library_assets'").first();
      const libraryAsset = libraryTable
        ? await env.DB.prepare("SELECT * FROM design_library_assets WHERE object_key = ? AND owner_id = ?").bind(path, userId).first()
        : null;
      if (!libraryAsset) throw new ApiError(403, "La imagen no pertenece a este usuario y proyecto.", "private_asset_forbidden");
      await assertUsableDesignLibraryAsset(env, libraryAsset);
    }
    if (!(await env.PRIVATE_ASSETS.head(path))) {
      throw new ApiError(400, "No se encontró una imagen privada referenciada por el diseño.", "private_asset_missing");
    }
  }
  return paths;
}

function surfaceIdsFromCanvas(canvas, productRef) {
  const surfaces = canvas?.products?.[productRef]?.surfaces || canvas?.surfaces || {};
  if (!surfaces || typeof surfaces !== "object" || Array.isArray(surfaces)) {
    throw new ApiError(400, "Superficies del diseño inválidas.", "invalid_surfaces");
  }
  return Object.keys(surfaces);
}

function prepareProduction(production, model, variant) {
  const dpi = Number(model.production_template.resolutionDpi) || 300;
  const surfaces = {};
  for (const surface of model.print_surfaces) {
    const widthMm = Number(surface.widthMm || surface.diameterMm || 0);
    const heightMm = Number(surface.heightMm || surface.diameterMm || 0);
    if (!widthMm || !heightMm) continue;
    surfaces[surface.id] = {
      widthMm,
      heightMm,
      dpi,
      widthPx: Math.round(widthMm / 25.4 * dpi),
      heightPx: Math.round(heightMm / 25.4 * dpi),
    };
  }
  const base = production && typeof production === "object" && !Array.isArray(production) ? production : {};
  const products = base.products && typeof base.products === "object" && !Array.isArray(base.products) ? { ...base.products } : {};
  products[model.id] = { ...(products[model.id] || {}), template: model.production_template, surfaces };
  return { ...base, productRef: model.id, productCategory: model.category, variant, products };
}

async function listProjects(env, userId) {
  const { results } = await env.DB.prepare(`
    SELECT id, name, product_ref, product_category, variant, canvas, preview_url, production, created_at, updated_at
    FROM design_projects WHERE owner_id = ? ORDER BY updated_at DESC
  `).bind(userId).all();
  return json({ projects: (results || []).map(projectRecord) });
}

async function getProject(env, userId, projectId) {
  const row = await env.DB.prepare(`
    SELECT id, name, product_ref, product_category, variant, canvas, preview_url, production, created_at, updated_at
    FROM design_projects WHERE id = ? AND owner_id = ?
  `).bind(projectId, userId).first();
  if (!row) throw new ApiError(404, "Proyecto no encontrado.", "project_not_found");
  return json({ project: projectRecord(row) });
}

async function saveProject(request, env, userId, projectId = null) {
  const body = await readJson(request);
  const name = String(body.name || "Proyecto sin título").trim().slice(0, 120) || "Proyecto sin título";
  const productRef = String(body.productRef || "tee-classic");
  const model = await loadProductModel(env, productRef);
  const productCategory = String(body.productCategory || model.category);
  if (productCategory !== model.category) throw new ApiError(400, "La categoría no coincide con el producto seleccionado.", "product_category_mismatch");
  const variant = body.variant && typeof body.variant === "object" && !Array.isArray(body.variant) ? body.variant : {};
  const canvas = body.canvas && typeof body.canvas === "object" && !Array.isArray(body.canvas) ? body.canvas : {};
  const selectedSurfaces = surfaceIdsFromCanvas(canvas, model.id);
  const configured = new Set(model.print_surfaces.map((surface) => surface.id));
  if (selectedSurfaces.some((surfaceId) => !configured.has(surfaceId))) {
    throw new ApiError(400, "El diseño incluye una superficie que no pertenece al producto.", "invalid_product_surface");
  }
  if (variant.size && Array.isArray(model.variant_schema.sizes)
      && !model.variant_schema.sizes.some((size) => String(typeof size === "object" ? size.id || size.value || size.label : size) === String(variant.size))) {
    throw new ApiError(400, "El talle no está disponible para el producto seleccionado.", "invalid_product_size");
  }
  if (variant.catalogProductId !== undefined && !/^\d{1,8}$/.test(String(variant.catalogProductId))) {
    throw new ApiError(400, "La referencia de catálogo no es válida.", "invalid_catalog_product");
  }
  const id = projectId || String(body.draftId || crypto.randomUUID());
  if (!UUID_PATTERN.test(id)) throw new ApiError(400, "Identificador de proyecto inválido.", "invalid_project_id");
  const assetPaths = await ensureProjectAssets(env, userId, id, canvas);
  const previewUrl = typeof body.previewUrl === "string" ? body.previewUrl.slice(0, 2048) : "";
  const production = prepareProduction(body.production, model, variant);
  const now = new Date().toISOString();

  if (projectId) {
    const previous = await env.DB.prepare(`
      SELECT id, canvas FROM design_projects WHERE id = ? AND owner_id = ?
    `).bind(projectId, userId).first();
    if (!previous) throw new ApiError(404, "Proyecto no encontrado.", "project_not_found");
    await env.DB.prepare(`
      UPDATE design_projects
      SET name = ?, product_ref = ?, product_category = ?, variant = ?, canvas = ?, preview_url = ?, production = ?, updated_at = ?
      WHERE id = ? AND owner_id = ?
    `).bind(name, productRef, productCategory, JSON.stringify(variant), JSON.stringify(canvas), previewUrl,
      JSON.stringify(production), now, projectId, userId).run();
    const priorPaths = collectPrivateAssetPaths(parseJson(previous.canvas, {}));
    await deleteR2Keys(env, [...priorPaths].filter((path) => !assetPaths.has(path) && expectedR2Key(path, userId, projectId)));
    return getProject(env, userId, projectId);
  }

  try {
    await env.DB.prepare(`
      INSERT INTO design_projects (id, owner_id, name, product_ref, product_category, variant, canvas, preview_url, production, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(id, userId, name, productRef, productCategory, JSON.stringify(variant), JSON.stringify(canvas),
      previewUrl, JSON.stringify(production), now, now).run();
  } catch (error) {
    if (String(error?.message || "").toLowerCase().includes("unique")) {
      throw new ApiError(409, "El borrador ya existe. Abrilo desde tu biblioteca para continuar.", "project_exists");
    }
    throw error;
  }
  return getProject(env, userId, id).then(async (response) => {
    const created = await response.json();
    return json(created, 201);
  });
}

async function listR2Objects(env, prefix) {
  const objects = [];
  let cursor;
  do {
    const page = await env.PRIVATE_ASSETS.list({ prefix, limit: 1000, ...(cursor ? { cursor } : {}) });
    objects.push(...page.objects);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return objects;
}

async function deleteR2Keys(env, keys) {
  for (let index = 0; index < keys.length; index += 1000) {
    const chunk = keys.slice(index, index + 1000);
    if (chunk.length) await env.PRIVATE_ASSETS.delete(chunk);
  }
}

async function deleteProject(env, userId, projectId) {
  const result = await env.DB.prepare("DELETE FROM design_projects WHERE id = ? AND owner_id = ?")
    .bind(projectId, userId).run();
  if (!result.meta?.changes) throw new ApiError(404, "Proyecto no encontrado.", "project_not_found");
  try {
    const objects = await listR2Objects(env, `${userId}/${projectId}/`);
    await deleteR2Keys(env, objects.map((object) => object.key));
  } catch (error) {
    console.warn("project_asset_cleanup_failed", { code: error?.code || "unknown" });
  }
  return json({ deleted: true });
}

function imageExtension(file) {
  const type = String(file.type || "").toLowerCase();
  const fileName = String(file.name || "");
  const ext = fileName.toLowerCase().split(".").pop();
  const allowed = new Map([["image/png", "png"], ["image/jpeg", ext === "jpeg" ? "jpeg" : "jpg"], ["image/webp", "webp"], ["image/svg+xml", "svg"]]);
  return allowed.get(type) || null;
}

function imageSignatureIsValid(bytes, contentType) {
  if (contentType === "image/png") return bytes.length >= 8 && [137, 80, 78, 71, 13, 10, 26, 10].every((byte, index) => bytes[index] === byte);
  if (contentType === "image/jpeg") return bytes.length >= 3 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
  if (contentType === "image/webp") return bytes.length >= 12 && String.fromCharCode(...bytes.slice(0, 4)) === "RIFF" && String.fromCharCode(...bytes.slice(8, 12)) === "WEBP";
  if (contentType === "image/svg+xml") return /<svg(?:\s|>)/i.test(new TextDecoder().decode(bytes.slice(0, 1024)));
  return false;
}

async function uploadPrivateAsset(request, env, userId) {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > MAX_IMAGE_BYTES + 64 * 1024) throw new ApiError(413, "La imagen supera el límite de 8 MB.", "image_too_large");
  let form;
  try { form = await request.formData(); }
  catch { throw new ApiError(400, "Formulario de imagen inválido.", "invalid_multipart"); }
  const image = form.get("image");
  const projectId = String(form.get("projectId") || "");
  if (!(image instanceof File) || !image.size) throw new ApiError(400, "Se requiere una imagen.", "image_required");
  if (!UUID_PATTERN.test(projectId)) throw new ApiError(400, "Identificador de proyecto inválido.", "invalid_project_id");
  if (image.size > MAX_IMAGE_BYTES) throw new ApiError(413, "La imagen supera el límite de 8 MB.", "image_too_large");
  const extension = imageExtension(image);
  if (!extension) throw new ApiError(415, "Formato no permitido. Usá PNG, JPEG, WebP o SVG.", "unsupported_image_type");
  const bytes = new Uint8Array(await image.arrayBuffer());
  if (!imageSignatureIsValid(bytes, image.type.toLowerCase())) throw new ApiError(415, "El contenido no coincide con el formato de imagen declarado.", "invalid_image_signature");
  const existing = await env.DB.prepare("SELECT owner_id FROM design_projects WHERE id = ?").bind(projectId).first();
  if (existing && existing.owner_id !== userId) throw new ApiError(403, "Acceso denegado.", "project_forbidden");
  const key = `${userId}/${projectId}/${crypto.randomUUID()}.${extension}`;
  await env.PRIVATE_ASSETS.put(key, bytes, {
    httpMetadata: { contentType: image.type.toLowerCase(), cacheControl: "private, no-store" },
    customMetadata: { ownerId: userId, projectId, name: String(image.name || "image").slice(0, 160) },
  });
  const signedUrl = await signAssetUrl(request, env, key);
  return json({ asset: { path: key, name: image.name || "image", mimeType: image.type.toLowerCase(), bytes: image.size, url: signedUrl, expiresIn: SIGNED_ASSET_TTL_SECONDS } }, 201);
}

function designLibraryCategoryIsValid(category, subcategory) {
  const selected = DESIGN_LIBRARY_CATEGORIES.find((item) => item.value === category);
  return Boolean(selected && selected.subcategories.includes(subcategory));
}

function designLibraryTags(value) {
  try { return normalizeTags(value, { maxItems: 30, maxLength: 40 }); }
  catch { throw new ApiError(422, "Revisá las etiquetas (máximo 30 de hasta 40 caracteres).", "invalid_design_tags"); }
}

async function assertUsableDesignLibraryAsset(env, asset) {
  const hashPattern = /^[a-f0-9]{64}$/;
  const image = await env.PRIVATE_ASSETS.head(asset.object_key);
  if (!asset.object_key.startsWith(`${asset.owner_id}/`)
      || image?.customMetadata?.ownerId !== asset.owner_id) {
    throw new ApiError(403, "La imagen no pertenece al propietario del diseño.", "private_asset_forbidden");
  }
  if (asset.license_status === "own") {
    if (asset.license_evidence_type === "owner_attestation"
        && asset.license_verified_by === asset.owner_id
        && asset.license_verified_at
        && hashPattern.test(asset.license_evidence_sha256 || "")
        && image.customMetadata.sha256 === asset.license_evidence_sha256) return;
  }
  if (asset.license_status === "commercial_authorized"
      && asset.license_evidence_type === "commercial_license"
      && asset.license_evidence_key === `license-evidence/${asset.owner_id}/${asset.id}.pdf`
      && hashPattern.test(asset.license_evidence_sha256 || "")
      && asset.license_verified_at && asset.license_verified_by) {
    const verifier = await env.DB.prepare("SELECT role FROM users WHERE id = ?").bind(asset.license_verified_by).first();
    if (verifier?.role === "admin") {
      const evidence = await env.PRIVATE_ASSETS.get(asset.license_evidence_key);
      if (evidence && await digestBytesHex(new Uint8Array(await new Response(evidence.body).arrayBuffer())) === asset.license_evidence_sha256) return;
    }
  }
  throw new ApiError(403, "La licencia del diseño no está verificada para su uso.", "design_license_not_usable");
}

async function storeLicenseEvidence(form, env, ownerId, assetId) {
  const evidence = form.get("licenseEvidence");
  if (!(evidence instanceof File) || !evidence.size) {
    throw new ApiError(422, "Se requiere el documento de licencia para su verificación.", "license_evidence_required");
  }
  if (evidence.size > 2 * 1024 * 1024 || evidence.type.toLowerCase() !== "application/pdf") {
    throw new ApiError(415, "La evidencia debe ser un PDF de hasta 2 MB.", "invalid_license_evidence");
  }
  const bytes = new Uint8Array(await evidence.arrayBuffer());
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== "%PDF-") {
    throw new ApiError(415, "El contenido de la evidencia no es un PDF válido.", "invalid_license_evidence");
  }
  const key = `license-evidence/${ownerId}/${assetId}.pdf`;
  const sha256 = await digestBytesHex(bytes);
  await env.PRIVATE_ASSETS.put(key, bytes, {
    httpMetadata: { contentType: "application/pdf", cacheControl: "private, no-store" },
    customMetadata: { ownerId, recordType: "design-license-evidence", sha256 },
  });
  return { key, sha256 };
}

async function uploadDesignLibraryAsset(request, env, userId) {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > MAX_IMAGE_BYTES + 64 * 1024) throw new ApiError(413, "La imagen supera el límite de 8 MB.", "image_too_large");
  let form;
  try { form = await request.formData(); }
  catch { throw new ApiError(400, "Formulario de imagen inválido.", "invalid_multipart"); }
  const image = form.get("image");
  const name = String(form.get("name") || image?.name || "").trim().slice(0, 160);
  const category = String(form.get("category") || "");
  const subcategory = String(form.get("subcategory") || "");
  const requestedLicenseStatus = String(form.get("licenseStatus") || "pending");
  const licenseStatus = requestedLicenseStatus === "commercial_authorized" ? "pending_verification" : requestedLicenseStatus;
  const provenance = String(form.get("provenance") || "").trim().slice(0, 500);
  if (!(image instanceof File) || !image.size) throw new ApiError(400, "Se requiere una imagen.", "image_required");
  if (image.size > MAX_IMAGE_BYTES) throw new ApiError(413, "La imagen supera el límite de 8 MB.", "image_too_large");
  if (!name || !designLibraryCategoryIsValid(category, subcategory)) throw new ApiError(422, "Elegí un nombre, categoría y subcategoría válidos.", "invalid_design_classification");
  if (!new Set([...DESIGN_LICENSE_STATUSES.map((status) => status.value), "pending_verification"]).has(requestedLicenseStatus)) {
    throw new ApiError(422, "Estado de licencia inválido.", "invalid_design_license");
  }
  const extension = imageExtension(image);
  if (!extension) throw new ApiError(415, "Formato no permitido. Usá PNG, JPEG, WebP o SVG.", "unsupported_image_type");
  const bytes = new Uint8Array(await image.arrayBuffer());
  if (!imageSignatureIsValid(bytes, image.type.toLowerCase())) throw new ApiError(415, "El contenido no coincide con el formato de imagen declarado.", "invalid_image_signature");
  const tags = designLibraryTags(form.get("tags") || "");
  const id = crypto.randomUUID();
  const libraryFolder = crypto.randomUUID();
  const objectKey = `${userId}/${libraryFolder}/${id}.${extension}`;
  const now = new Date().toISOString();
  const usableOwn = licenseStatus === "own";
  const evidenceHash = usableOwn ? await digestBytesHex(bytes) : null;
  const licenseEvidence = requestedLicenseStatus === "commercial_authorized"
    ? await storeLicenseEvidence(form, env, userId, id) : null;
  await env.PRIVATE_ASSETS.put(objectKey, bytes, {
    httpMetadata: { contentType: image.type.toLowerCase(), cacheControl: "private, no-store" },
    customMetadata: { ownerId: userId, projectId: libraryFolder, name, ...(evidenceHash ? { sha256: evidenceHash } : {}) },
  });
  try {
    await env.DB.prepare(`INSERT INTO design_library_assets
      (id, owner_id, name, category, subcategory, tags, format, object_key, created_at, provenance, license_status, bytes,
       license_evidence_key, license_evidence_sha256, license_evidence_type, license_verified_at, license_verified_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, userId, name, category, subcategory, JSON.stringify(tags), extension, objectKey, now, provenance, licenseStatus, image.size,
        licenseEvidence?.key || null, licenseEvidence?.sha256 || evidenceHash,
        usableOwn ? "owner_attestation" : null, usableOwn ? now : null, usableOwn ? userId : null).run();
  } catch (error) {
    await env.PRIVATE_ASSETS.delete(objectKey);
    if (licenseEvidence) await env.PRIVATE_ASSETS.delete(licenseEvidence.key);
    throw error;
  }
  const asset = await env.DB.prepare("SELECT * FROM design_library_assets WHERE id = ? AND owner_id = ?")
    .bind(id, userId).first();
  return json({ asset: { ...asset, tags, url: usableOwn ? await signAssetUrl(request, env, objectKey) : null } }, 201);
}

async function listDesignLibraryAssets(request, env, userId, url) {
  const category = url.searchParams.get("category") || "";
  const subcategory = url.searchParams.get("subcategory") || "";
  const search = (url.searchParams.get("search") || "").trim().slice(0, 100).toLowerCase();
  const favoritesOnly = url.searchParams.get("favorites") === "true";
  const clauses = ["owner_id = ?"];
  const values = [userId];
  if (category) { clauses.push("category = ?"); values.push(category); }
  if (subcategory) { clauses.push("subcategory = ?"); values.push(subcategory); }
  if (favoritesOnly) clauses.push("favorite = 1");
  if (search) {
    clauses.push("(lower(name) LIKE ? OR EXISTS (SELECT 1 FROM json_each(design_library_assets.tags) WHERE lower(value) LIKE ?))");
    values.push(`%${search}%`, `%${search}%`);
  }
  const rows = await env.DB.prepare(`SELECT * FROM design_library_assets WHERE ${clauses.join(" AND ")} ORDER BY favorite DESC, created_at DESC`)
    .bind(...values).all();
  const assets = await Promise.all((rows.results || []).map(async (row) => ({
    ...row,
    tags: parseJson(row.tags, []),
    url: await assertUsableDesignLibraryAsset(env, row).then(() => signAssetUrl(request, env, row.object_key)).catch(() => null),
  })));
  return json({ assets });
}

async function verifyDesignLibraryLicense(request, env, user, assetId) {
  if (user.role !== "admin") throw new ApiError(403, "Solo un administrador puede verificar licencias.", "admin_required");
  if (!UUID_PATTERN.test(assetId)) throw new ApiError(404, "Diseño no encontrado.", "design_not_found");
  const asset = await env.DB.prepare("SELECT * FROM design_library_assets WHERE id = ?").bind(assetId).first();
  if (!asset) throw new ApiError(404, "Diseño no encontrado.", "design_not_found");
  const evidenceKey = `license-evidence/${asset.owner_id}/${asset.id}.pdf`;
  const evidence = await env.PRIVATE_ASSETS.get(evidenceKey);
  if (!evidence) throw new ApiError(422, "No hay evidencia de licencia disponible.", "license_evidence_required");
  const bytes = new Uint8Array(await new Response(evidence.body).arrayBuffer());
  const sha256 = await digestBytesHex(bytes);
  if (evidence.customMetadata?.ownerId !== asset.owner_id
      || evidence.customMetadata?.recordType !== "design-license-evidence"
      || evidence.customMetadata?.sha256 !== sha256) {
    throw new ApiError(422, "La evidencia de licencia no superó la validación de integridad.", "invalid_license_evidence");
  }
  const now = new Date().toISOString();
  await env.DB.prepare(`UPDATE design_library_assets SET license_status = 'commercial_authorized',
    license_evidence_key = ?, license_evidence_sha256 = ?, license_evidence_type = 'commercial_license',
    license_verified_at = ?, license_verified_by = ? WHERE id = ?`)
    .bind(evidenceKey, sha256, now, user.id, asset.id).run();
  const updated = await env.DB.prepare("SELECT * FROM design_library_assets WHERE id = ?").bind(asset.id).first();
  await assertUsableDesignLibraryAsset(env, updated);
  return json({ verified: true, license_status: "commercial_authorized" });
}

async function updateDesignLibraryAsset(request, env, userId, assetId) {
  if (!UUID_PATTERN.test(assetId)) throw new ApiError(404, "Diseño no encontrado.", "design_not_found");
  const body = await readJson(request);
  if (typeof body.favorite !== "boolean") throw new ApiError(422, "Indicá el estado del favorito.", "invalid_favorite");
  const result = await env.DB.prepare("UPDATE design_library_assets SET favorite = ? WHERE id = ? AND owner_id = ?")
    .bind(body.favorite ? 1 : 0, assetId, userId).run();
  if (!result.meta?.changes) throw new ApiError(404, "Diseño no encontrado.", "design_not_found");
  return json({ favorite: body.favorite });
}

async function designLibraryRoute(request, env, user, url) {
  if (request.method === "POST" && url.pathname === "/api/design-library") return uploadDesignLibraryAsset(request, env, user.id);
  if (request.method === "GET" && url.pathname === "/api/design-library") return listDesignLibraryAssets(request, env, user.id, url);
  const verifyMatch = /^\/api\/design-library\/([^/]+)\/verify-license$/.exec(url.pathname);
  if (request.method === "POST" && verifyMatch) return verifyDesignLibraryLicense(request, env, user, decodeURIComponent(verifyMatch[1]));
  const favoriteMatch = /^\/api\/design-library\/([^/]+)$/.exec(url.pathname);
  if (request.method === "PUT" && favoriteMatch) return updateDesignLibraryAsset(request, env, user.id, decodeURIComponent(favoriteMatch[1]));
  throw new ApiError(404, "Ruta no encontrada.", "not_found");
}

async function listPrivateAssets(request, env, userId) {
  const url = new URL(request.url);
  const projectId = String(url.searchParams.get("projectId") || "");
  const scope = url.searchParams.get("scope");
  if (url.searchParams.has("userId")) {
    throw new ApiError(400, "No se acepta un propietario enviado por el cliente.", "invalid_asset_scope");
  }
  if (scope !== null && scope !== "all") {
    throw new ApiError(400, "Alcance de archivos inválido.", "invalid_asset_scope");
  }
  if (scope === "all" && projectId) {
    throw new ApiError(400, "Elegí el alcance global o un proyecto.", "invalid_asset_scope");
  }
  const listAll = scope === "all";
  if (!listAll && !UUID_PATTERN.test(projectId)) {
    throw new ApiError(400, "Identificador de proyecto inválido.", "invalid_project_id");
  }
  if (!listAll) {
    const project = await env.DB.prepare("SELECT owner_id FROM design_projects WHERE id = ?").bind(projectId).first();
    if (project && project.owner_id !== userId) throw new ApiError(404, "Proyecto no encontrado.", "project_not_found");
  }
  const prefix = listAll ? `${userId}/` : `${userId}/${projectId}/`;
  const objects = await listR2Objects(env, prefix);
  const assets = await Promise.all(objects.map(async (object) => {
    if (!isValidPrivateProjectAssetKey(object.key, userId)) return null;
    const [, objectProjectId] = object.key.split("/");
    if (!listAll && objectProjectId !== projectId) return null;
    const stored = await env.PRIVATE_ASSETS.head(object.key);
    if (!stored
        || stored.customMetadata?.ownerId !== userId
        || stored.customMetadata?.projectId !== objectProjectId) return null;
    const libraryAsset = await env.DB.prepare("SELECT * FROM design_library_assets WHERE object_key = ?").bind(object.key).first();
    if (libraryAsset) {
      try { await assertUsableDesignLibraryAsset(env, libraryAsset); }
      catch { return null; }
    }
    return {
      path: object.key,
      name: stored.customMetadata?.name || object.key.split("/").pop(),
      mimeType: stored.httpMetadata?.contentType || "application/octet-stream",
      bytes: stored.size,
      url: await signAssetUrl(request, env, object.key),
      expiresIn: SIGNED_ASSET_TTL_SECONDS,
    };
  }));
  return json({ assets: assets.filter(Boolean) });
}

async function assetSignature(path, expires, secret) {
  const key = await hmacKey(secret);
  const data = `${path}\n${expires}`;
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return encodeBase64Url(new Uint8Array(signature));
}

async function signAssetUrl(request, env, path) {
  const expires = Math.floor(Date.now() / 1000) + SIGNED_ASSET_TTL_SECONDS;
  const signature = await assetSignature(path, expires, env.ASSET_URL_SECRET);
  const url = new URL("/api/private-assets/file", request.url);
  url.searchParams.set("path", path);
  url.searchParams.set("expires", String(expires));
  url.searchParams.set("sig", signature);
  return url.toString();
}

async function getPrivateAssetUrl(request, env, userId) {
  const url = new URL(request.url);
  const path = url.searchParams.get("path") || "";
  if (!isValidStoredObjectKey(path)) throw new ApiError(403, "Acceso denegado.", "private_asset_forbidden");
  const segments = path.split("/");
  if (UUID_PATTERN.test(segments[0])) {
    if (segments[0] !== userId) throw new ApiError(403, "Acceso denegado.", "private_asset_forbidden");
    const libraryAsset = await env.DB.prepare("SELECT * FROM design_library_assets WHERE object_key = ?").bind(path).first();
    if (libraryAsset) {
      if (libraryAsset.owner_id !== userId) throw new ApiError(404, "Archivo no encontrado.", "asset_not_found");
      await assertUsableDesignLibraryAsset(env, libraryAsset);
    } else {
      const project = await env.DB.prepare("SELECT owner_id FROM design_projects WHERE id = ?").bind(segments[1]).first();
      if (project && project.owner_id !== userId) throw new ApiError(403, "Acceso denegado.", "private_asset_forbidden");
    }
  } else if (segments[0] === "avatars") {
    if (segments[1] !== userId) throw new ApiError(404, "Archivo no encontrado.", "asset_not_found");
    const avatar = await env.DB.prepare("SELECT avatar_url FROM users WHERE id=?").bind(userId).first();
    if (!avatar || avatar.avatar_url !== path) throw new ApiError(404, "Archivo no encontrado.", "asset_not_found");
  } else if (segments[0] === "catalog") {
    const asset = await env.DB.prepare("SELECT uploaded_by, is_public FROM design_assets WHERE object_key = ?").bind(path).first();
    if (!asset) throw new ApiError(404, "Archivo no encontrado.", "asset_not_found");
    if (asset.uploaded_by !== userId && !asset.is_public) throw new ApiError(404, "Archivo no encontrado.", "asset_not_found");
  } else {
    const design = await env.DB.prepare("SELECT owner_id, is_public, status FROM community_designs WHERE preview_object_key = ?").bind(path).first();
    if (!design) throw new ApiError(404, "Archivo no encontrado.", "asset_not_found");
    if (design.owner_id !== userId && !(design.is_public && design.status === "approved")) {
      throw new ApiError(404, "Archivo no encontrado.", "asset_not_found");
    }
  }
  if (!(await env.PRIVATE_ASSETS.head(path))) throw new ApiError(404, "Archivo no encontrado.", "asset_not_found");
  return json({ url: await signAssetUrl(request, env, path), expiresIn: SIGNED_ASSET_TTL_SECONDS });
}

async function serveSignedAsset(request, env) {
  const url = new URL(request.url);
  const path = url.searchParams.get("path") || "";
  const expires = Number(url.searchParams.get("expires"));
  const signature = url.searchParams.get("sig") || "";
  if (!isValidStoredObjectKey(path) || !Number.isInteger(expires)
      || expires <= Math.floor(Date.now() / 1000) || expires > Math.floor(Date.now() / 1000) + SIGNED_ASSET_TTL_SECONDS + 5) {
    throw new ApiError(403, "URL temporal inválida o vencida.", "invalid_signed_url");
  }
  let valid = false;
  try {
    valid = await crypto.subtle.verify("HMAC", await hmacKey(env.ASSET_URL_SECRET), decodeBase64Url(signature), encoder.encode(`${path}\n${expires}`));
  } catch {}
  if (!valid) throw new ApiError(403, "URL temporal inválida o vencida.", "invalid_signed_url");
  if (path.startsWith("license-evidence/")) throw new ApiError(404, "Archivo no encontrado.", "asset_not_found");
  if (UUID_PATTERN.test(path.split("/")[0])) {
    const libraryAsset = await env.DB.prepare("SELECT * FROM design_library_assets WHERE object_key = ?").bind(path).first();
    if (libraryAsset) await assertUsableDesignLibraryAsset(env, libraryAsset);
  }
  const object = await env.PRIVATE_ASSETS.get(path);
  if (!object) throw new ApiError(404, "Archivo no encontrado.", "asset_not_found");
  const headers = new Headers({
    "cache-control": "private, no-store",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
  });
  object.writeHttpMetadata(headers);
  headers.set("cache-control", "private, no-store");
  headers.set("x-content-type-options", "nosniff");
  headers.set("content-security-policy", "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox");
  if (object.httpEtag) headers.set("etag", object.httpEtag);
  return new Response(object.body, { headers });
}

async function privateAssetsRoute(request, env, userId) {
  const url = new URL(request.url);
  if (request.method === "POST" && url.pathname === "/api/private-assets") return uploadPrivateAsset(request, env, userId);
  if (request.method === "GET" && url.pathname === "/api/private-assets") return listPrivateAssets(request, env, userId);
  if (request.method === "GET" && url.pathname === "/api/private-assets/file") return getPrivateAssetUrl(request, env, userId);
  throw new ApiError(404, "Ruta no encontrada.", "not_found");
}

async function optionalAuthenticatedUser(request, env) {
  const header = request.headers.get("authorization") || "";
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) throw new ApiError(401, "Token inválido.", "invalid_token");
  const claims = await verifyToken(match[1], env.JWT_SECRET, "access");
  const user = await env.DB.prepare(`SELECT id, first_name, last_name, email, phone, role, is_verified, avatar_url, bio, address, preferences, created_at, auth_version FROM users WHERE id = ?`)
    .bind(claims.sub).first();
  if (!user) throw new ApiError(401, "Usuario no encontrado.", "unauthorized");
  if (Number(claims.ver) !== Number(user.auth_version)) throw new ApiError(401, "Sesión revocada.", "session_revoked");
  return user;
}

async function avatarRoute(request, env, user) {
  const current = await env.DB.prepare("SELECT avatar_url FROM users WHERE id=?").bind(user.id).first();
  const oldKey = current?.avatar_url || "";
  if (request.method === "GET") {
    const signed = oldKey && isValidStoredObjectKey(oldKey) && oldKey.startsWith(`avatars/${user.id}/`) && await env.PRIVATE_ASSETS.head(oldKey)
      ? await signAssetUrl(request, env, oldKey) : "";
    return json({ avatar_url: signed, expiresIn: signed ? SIGNED_ASSET_TTL_SECONDS : 0 });
  }
  if (request.method === "DELETE") {
    await env.DB.prepare("UPDATE users SET avatar_url='', updated_at=? WHERE id=?").bind(new Date().toISOString(), user.id).run();
    if (oldKey.startsWith(`avatars/${user.id}/`)) await env.PRIVATE_ASSETS.delete(oldKey);
    return json({ message: "Avatar eliminado.", avatar_url: "" });
  }
  if (request.method !== "POST") throw new ApiError(405, "Método no permitido.", "method_not_allowed");
  const { image, extension, mimeType, bytes } = await readImageForm(request, { fieldName: "avatar", maxBytes: MAX_AVATAR_BYTES });
  const key = `avatars/${user.id}/${crypto.randomUUID()}.${extension}`;
  await env.PRIVATE_ASSETS.put(key, bytes, {
    httpMetadata: { contentType: mimeType, cacheControl: "private, no-store" },
    customMetadata: { ownerId: user.id, recordType: "avatar", name: String(image.name || "avatar").slice(0, 120) },
  });
  try {
    await env.DB.prepare("UPDATE users SET avatar_url=?, updated_at=? WHERE id=?").bind(key, new Date().toISOString(), user.id).run();
  } catch (error) { await env.PRIVATE_ASSETS.delete(key); throw error; }
  if (oldKey.startsWith(`avatars/${user.id}/`)) await env.PRIVATE_ASSETS.delete(oldKey);
  return json({ message: "Avatar actualizado.", avatar_url: await signAssetUrl(request, env, key), expiresIn: SIGNED_ASSET_TTL_SECONDS }, 201);
}

function parseFormList(form, key, { lowercase = false, maxItems = 30, maxLength = 60 } = {}) {
  const values = form.getAll(key).flatMap((value) => String(value).split(","));
  const cleaned = [...new Set(values.map((value) => value.trim()).filter(Boolean))];
  if (cleaned.length > maxItems || cleaned.some((value) => value.length > maxLength)) {
    throw new ApiError(422, `El campo ${key} supera los límites permitidos.`, "invalid_metadata");
  }
  return lowercase ? cleaned.map((value) => value.toLowerCase()) : cleaned;
}

function parseFormObject(form, key, fallback = {}) {
  const value = form.get(key);
  if (value == null || value === "") return fallback;
  try {
    const parsed = JSON.parse(String(value));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("shape");
    rejectInlineImages(parsed);
    return parsed;
  } catch {
    throw new ApiError(400, `El campo ${key} debe ser un objeto JSON válido.`, "invalid_metadata");
  }
}

function rejectInlineImages(value) {
  if (containsInlineImage(value)) {
    throw new ApiError(400, "Las imágenes deben almacenarse en R2, no como Base64 en D1.", "inline_image_not_allowed");
  }
}

async function digestBytesHex(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function checkedBoolean(value, fallback = false) {
  if (value == null || value === "") return fallback;
  if (value === true || value === "true" || value === "1") return true;
  if (value === false || value === "false" || value === "0") return false;
  throw new ApiError(422, "Valor booleano inválido.", "invalid_boolean");
}

function pageParams(url, { defaultLimit, maxLimit }) {
  const page = Number.parseInt(url.searchParams.get("page") || "1", 10);
  const requestedLimit = Number.parseInt(url.searchParams.get("limit") || String(defaultLimit), 10);
  if (!Number.isSafeInteger(page) || page < 1 || !Number.isSafeInteger(requestedLimit) || requestedLimit < 1) {
    throw new ApiError(400, "Paginación inválida.", "invalid_pagination");
  }
  const limit = Math.min(requestedLimit, maxLimit);
  const offset = (page - 1) * limit;
  if (!Number.isSafeInteger(offset) || offset > 10_000_000) throw new ApiError(400, "Paginación inválida.", "invalid_pagination");
  return { page, limit, offset };
}

async function readImageForm(request, { fieldName = "image", maxBytes = MAX_IMAGE_BYTES } = {}) {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > maxBytes + 128 * 1024) throw new ApiError(413, "La imagen supera el límite permitido.", "image_too_large");
  let form;
  try { form = await request.formData(); }
  catch { throw new ApiError(400, "Formulario de imagen inválido.", "invalid_multipart"); }
  const image = form.get(fieldName);
  if (!(image instanceof File) || !image.size) throw new ApiError(400, "Se requiere una imagen.", "image_required");
  if (image.size > maxBytes) throw new ApiError(413, "La imagen supera el límite permitido.", "image_too_large");
  const extension = imageExtension(image);
  const mimeType = String(image.type || "").toLowerCase();
  if (!extension) throw new ApiError(415, "Formato no permitido. Usá PNG, JPEG, WebP o SVG.", "unsupported_image_type");
  const bytes = new Uint8Array(await image.arrayBuffer());
  if (!imageSignatureIsValid(bytes, mimeType)) throw new ApiError(415, "El contenido no coincide con el formato declarado.", "invalid_image_signature");
  return { form, image, extension, mimeType, bytes };
}

async function signedObjectUrl(request, env, key) {
  return signAssetUrl(request, env, key);
}

function assetResponse(row, url) {
  const metadata = parseJson(row.metadata, {});
  return {
    id: row.id, name: row.name, url, image_url: url,
    image_meta: { ...metadata, width: row.width, height: row.height, format: row.format, bytes: row.bytes },
    category: row.category, subcategory: row.subcategory, license: row.license,
    tags: parseJson(row.tags, []), formats: parseJson(row.formats, []),
    width: row.width, height: row.height, format: row.format, bytes: row.bytes,
    is_system: false, is_public: Boolean(row.is_public), uploaded_by: row.uploaded_by,
    created_at: row.created_at, updated_at: row.updated_at,
  };
}

async function hydratedAsset(request, env, row) {
  return assetResponse(row, await signedObjectUrl(request, env, row.object_key));
}

async function listAssets(request, env, user, url) {
  const { page, limit, offset } = pageParams(url, { defaultLimit: 24, maxLimit: 100 });
  const ownOnly = url.searchParams.get("scope") === "mine";
  if (ownOnly && !user) throw new ApiError(401, "No autenticado. Token requerido.", "unauthorized");
  const clauses = [ownOnly ? "uploaded_by = ?" : "is_public = 1"];
  const bindings = ownOnly ? [user.id] : [];
  const add = (clause, ...values) => { clauses.push(clause); bindings.push(...values); };
  for (const key of ["category", "subcategory", "license"]) {
    const value = url.searchParams.get(key);
    if (value) add(`${key} = ?`, value.slice(0, 120));
  }
  const search = (url.searchParams.get("search") || "").trim().slice(0, 200);
  if (search) add("name LIKE ? COLLATE NOCASE", `%${search}%`);
  const tags = (url.searchParams.get("tags") || "").split(",").map((tag) => tag.trim().toLowerCase()).filter(Boolean).slice(0, 20);
  if (tags.length) {
    const placeholders = tags.map(() => "?").join(",");
    add(`EXISTS (SELECT 1 FROM json_each(design_assets.tags) WHERE lower(value) IN (${placeholders}))`, ...tags);
  }
  const where = clauses.join(" AND ");
  const count = await env.DB.prepare(`SELECT COUNT(*) AS total FROM design_assets WHERE ${where}`).bind(...bindings).first();
  const { results } = await env.DB.prepare(`SELECT * FROM design_assets WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
    .bind(...bindings, limit, offset).all();
  return json({
    assets: await Promise.all((results || []).map((row) => hydratedAsset(request, env, row))),
    pagination: { page, limit, total: count.total, pages: Math.ceil(count.total / limit) },
  });
}

async function listAssetCategories(env) {
  const { results } = await env.DB.prepare(`SELECT category, subcategory, COUNT(*) AS count FROM design_assets WHERE is_public = 1 GROUP BY category, subcategory`).all();
  const counts = new Map();
  for (const row of results || []) {
    const data = counts.get(row.category) || { count: 0, subcategories: {} };
    data.count += Number(row.count);
    if (row.subcategory) data.subcategories[row.subcategory] = (data.subcategories[row.subcategory] || 0) + Number(row.count);
    counts.set(row.category, data);
  }
  const known = [
    ["todos", "Todos"], ["cyberpunk", "Cyberpunk"], ["streetwear", "Streetwear"], ["graficos", "Gráficos"],
    ["logos", "Logos"], ["minimalista", "Minimalista"], ["texturas", "Texturas"], ["iconos", "Íconos"], ["general", "General"],
  ];
  const categories = known.map(([value, label]) => ({ value, label, ...(counts.get(value) || { count: 0, subcategories: {} }) }));
  for (const [value, data] of counts) {
    if (!known.some(([knownValue]) => knownValue === value)) categories.push({ value, label: value.replace(/[-_]/g, " "), ...data });
  }
  for (const category of categories) {
    category.subcategories = Object.entries(category.subcategories).map(([value, count]) => ({ value, count }));
  }
  return json({ categories });
}

async function uploadCatalogAsset(request, env, user) {
  const { form, image, extension, mimeType, bytes } = await readImageForm(request);
  const name = String(form.get("name") || image.name || "Sin nombre").trim();
  const category = String(form.get("category") || "general").trim().toLowerCase();
  const subcategory = String(form.get("subcategory") || "").trim().toLowerCase();
  const license = String(form.get("license") || "unknown").trim();
  if (!name || name.length > 160 || !/^[a-z0-9_-]{1,60}$/.test(category) || subcategory.length > 80 || license.length > 100) {
    throw new ApiError(422, "Metadatos del asset inválidos.", "invalid_asset_metadata");
  }
  const requestedPublic = checkedBoolean(form.get("isPublic"), false);
  if (requestedPublic && user.role !== "admin") throw new ApiError(403, "Solo un administrador puede publicar recursos.", "admin_required");
  const tags = parseFormList(form, "tags", { lowercase: true });
  const formats = parseFormList(form, "formats", { lowercase: true });
  const metadata = parseFormObject(form, "metadata", {});
  const imageHash = await digestBytesHex(bytes);
  const duplicate = await env.DB.prepare("SELECT id, name FROM design_assets WHERE uploaded_by = ? AND image_hash = ? LIMIT 1")
    .bind(user.id, imageHash).first();
  if (duplicate) throw new ApiError(409, "Esta imagen ya existe en tu biblioteca.", "duplicate_asset");
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const key = `catalog/${user.id}/${id}.${extension}`;
  await env.PRIVATE_ASSETS.put(key, bytes, {
    httpMetadata: { contentType: mimeType, cacheControl: "private, no-store" },
    customMetadata: { ownerId: user.id, assetId: id, recordType: "catalog-asset", name: name.slice(0, 160) },
  });
  try {
    await env.DB.prepare(`INSERT INTO design_assets
      (id, name, object_key, mime_type, bytes, category, subcategory, tags, license, metadata, is_public, uploaded_by, created_at, updated_at, image_hash, width, height, format, formats)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)`)
      .bind(id, name, key, mimeType, bytes.byteLength, category, subcategory, JSON.stringify(tags), license,
        JSON.stringify(metadata), requestedPublic ? 1 : 0, user.id, now, now, imageHash, extension, JSON.stringify(formats.length ? formats : [extension])).run();
  } catch (error) {
    await env.PRIVATE_ASSETS.delete(key);
    throw error;
  }
  const row = await env.DB.prepare("SELECT * FROM design_assets WHERE id = ?").bind(id).first();
  return json({ message: "Imagen subida al banco.", asset: await hydratedAsset(request, env, row) }, 201);
}

async function getCatalogAsset(request, env, id, user) {
  if (!UUID_PATTERN.test(id)) throw new ApiError(400, "Identificador de asset inválido.", "invalid_asset_id");
  const row = await env.DB.prepare("SELECT * FROM design_assets WHERE id = ?").bind(id).first();
  if (!row) throw new ApiError(404, "Imagen no encontrada.", "asset_not_found");
  if (!row.is_public && row.uploaded_by !== user?.id && user?.role !== "admin") throw new ApiError(404, "Imagen no encontrada.", "asset_not_found");
  if (!(await env.PRIVATE_ASSETS.head(row.object_key))) throw new ApiError(404, "Archivo no encontrado.", "asset_not_found");
  return json({ asset: await hydratedAsset(request, env, row) });
}

async function updateCatalogAsset(request, env, id, user) {
  if (!UUID_PATTERN.test(id)) throw new ApiError(400, "Identificador de asset inválido.", "invalid_asset_id");
  const row = await env.DB.prepare("SELECT * FROM design_assets WHERE id = ?").bind(id).first();
  if (!row) throw new ApiError(404, "Imagen no encontrada.", "asset_not_found");
  if (row.uploaded_by !== user.id && user.role !== "admin") throw new ApiError(403, "No podés editar esta imagen.", "asset_forbidden");
  const body = await readJson(request);
  const fields = {};
  if (body.name !== undefined) {
    fields.name = String(body.name).trim();
    if (!fields.name || fields.name.length > 160) throw new ApiError(422, "Nombre inválido.", "invalid_asset_metadata");
  }
  if (body.category !== undefined) {
    fields.category = String(body.category).trim().toLowerCase();
    if (!/^[a-z0-9_-]{1,60}$/.test(fields.category)) throw new ApiError(422, "Categoría inválida.", "invalid_asset_metadata");
  }
  if (body.subcategory !== undefined) {
    fields.subcategory = String(body.subcategory).trim().toLowerCase();
    if (fields.subcategory.length > 80) throw new ApiError(422, "Subcategoría inválida.", "invalid_asset_metadata");
  }
  if (body.license !== undefined) {
    fields.license = String(body.license).trim();
    if (fields.license.length > 100) throw new ApiError(422, "Licencia inválida.", "invalid_asset_metadata");
  }
  if (body.tags !== undefined) {
    if (!Array.isArray(body.tags) || body.tags.length > 30) throw new ApiError(422, "Tags inválidos.", "invalid_asset_metadata");
    fields.tags = JSON.stringify([...new Set(body.tags.map((tag) => String(tag).trim().toLowerCase()).filter(Boolean))]);
  }
  if (body.metadata !== undefined) {
    if (!body.metadata || typeof body.metadata !== "object" || Array.isArray(body.metadata)) throw new ApiError(422, "Metadatos inválidos.", "invalid_asset_metadata");
    rejectInlineImages(body.metadata);
    fields.metadata = JSON.stringify(body.metadata);
  }
  if (body.isPublic !== undefined) {
    const isPublic = checkedBoolean(body.isPublic);
    if (isPublic && user.role !== "admin") throw new ApiError(403, "Solo un administrador puede publicar recursos.", "admin_required");
    fields.is_public = isPublic ? 1 : 0;
  }
  const entries = Object.entries(fields);
  if (entries.length) {
    const assignments = entries.map(([field]) => `${field} = ?`).join(", ");
    await env.DB.prepare(`UPDATE design_assets SET ${assignments}, updated_at = ? WHERE id = ?`)
      .bind(...entries.map(([, value]) => value), new Date().toISOString(), id).run();
  }
  const updated = await env.DB.prepare("SELECT * FROM design_assets WHERE id = ?").bind(id).first();
  return json({ message: "Imagen actualizada.", asset: await hydratedAsset(request, env, updated) });
}

async function deleteCatalogAsset(env, id, user) {
  if (!UUID_PATTERN.test(id)) throw new ApiError(400, "Identificador de asset inválido.", "invalid_asset_id");
  const row = await env.DB.prepare("SELECT object_key, uploaded_by FROM design_assets WHERE id = ?").bind(id).first();
  if (!row) throw new ApiError(404, "Imagen no encontrada.", "asset_not_found");
  if (row.uploaded_by !== user.id && user.role !== "admin") throw new ApiError(403, "No podés eliminar esta imagen.", "asset_forbidden");
  await env.PRIVATE_ASSETS.delete(row.object_key);
  await env.DB.prepare("DELETE FROM design_assets WHERE id = ?").bind(id).run();
  return json({ message: "Imagen eliminada del banco." });
}

async function assetsRoute(request, env, user, url) {
  if (url.pathname === "/api/assets/categories" && request.method === "GET") return listAssetCategories(env);
  if (url.pathname === "/api/assets" && request.method === "GET") return listAssets(request, env, user, url);
  if (url.pathname === "/api/assets" && request.method === "POST") {
    if (!user) throw new ApiError(401, "No autenticado. Token requerido.", "unauthorized");
    return uploadCatalogAsset(request, env, user);
  }
  const match = /^\/api\/assets\/([^/]+)$/.exec(url.pathname);
  if (!match) throw new ApiError(404, "Ruta no encontrada.", "not_found");
  const id = decodeURIComponent(match[1]);
  if (request.method === "GET") return getCatalogAsset(request, env, id, user);
  if (request.method === "PUT") {
    if (!user) throw new ApiError(401, "No autenticado. Token requerido.", "unauthorized");
    return updateCatalogAsset(request, env, id, user);
  }
  if (request.method === "DELETE") {
    if (!user) throw new ApiError(401, "No autenticado. Token requerido.", "unauthorized");
    return deleteCatalogAsset(env, id, user);
  }
  throw new ApiError(405, "Método no permitido.", "method_not_allowed");
}

function normalizeDesignTags(tags) {
  try { return normalizeTags(tags); }
  catch { throw new ApiError(422, "Tags inválidos.", "invalid_design_metadata"); }
}

async function hydratedDesign(request, env, row) {
  const imageUrl = await signedObjectUrl(request, env, row.preview_object_key);
  const ownerAvatarKey = row.owner_avatar_url || "";
  const ownerAvatar = ownerAvatarKey.startsWith(`avatars/${row.owner_id}/`) && isValidStoredObjectKey(ownerAvatarKey)
    && await env.PRIVATE_ASSETS.head(ownerAvatarKey) ? await signAssetUrl(request, env, ownerAvatarKey) : "";
  return {
    id: row.id, owner_id: row.owner_id,
    owner: row.owner_id ? { id: row.owner_id, first_name: row.owner_first_name || "", last_name: row.owner_last_name || "", avatar_url: ownerAvatar } : undefined,
    project_id: row.project_id, title: row.title, description: row.description, tags: parseJson(row.tags, []), category: row.category,
    image_url: imageUrl, image_meta: parseJson(row.image_meta, {}),
    likes: row.likes, views: row.views, is_public: Boolean(row.is_public), status: row.status,
    product_ref: row.product_ref, created_at: row.created_at, updated_at: row.updated_at,
  };
}

async function loadDesign(env, id) {
  return env.DB.prepare(`SELECT d.*, u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.avatar_url AS owner_avatar_url
    FROM community_designs d JOIN users u ON u.id = d.owner_id WHERE d.id = ?`).bind(id).first();
}

async function createDesign(request, env, user) {
  const { form, extension, mimeType, bytes } = await readImageForm(request);
  const title = String(form.get("title") || "Sin título").trim();
  const description = String(form.get("description") || "").trim();
  const category = String(form.get("category") || "otro").trim().toLowerCase();
  if (!title || title.length > 80 || description.length > 300 || !/^[a-z0-9_-]{1,60}$/.test(category)) {
    throw new ApiError(422, "Metadatos del diseño inválidos.", "invalid_design_metadata");
  }
  const tags = normalizeDesignTags(form.getAll("tags"));
  const isPublic = checkedBoolean(form.get("isPublic"), false);
  const projectId = String(form.get("projectId") || "");
  const productRef = String(form.get("productRef") || "tee-classic");
  const designData = parseFormObject(form, "designData", {});
  await loadProductModel(env, productRef);
  if (projectId) {
    if (!UUID_PATTERN.test(projectId)) throw new ApiError(400, "Identificador de proyecto inválido.", "invalid_project_id");
    const project = await env.DB.prepare("SELECT id, owner_id FROM design_projects WHERE id = ?").bind(projectId).first();
    if (!project || project.owner_id !== user.id) throw new ApiError(404, "Proyecto no encontrado.", "project_not_found");
    await ensureProjectAssets(env, user.id, projectId, designData);
  } else if (collectPrivateAssetPaths(designData).size) {
    throw new ApiError(400, "Los recursos privados del diseño requieren un proyecto asociado.", "project_required");
  }
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const key = `designs/${user.id}/${id}.${extension}`;
  await env.PRIVATE_ASSETS.put(key, bytes, {
    httpMetadata: { contentType: mimeType, cacheControl: "private, no-store" },
    customMetadata: { ownerId: user.id, designId: id, recordType: "community-design", name: title },
  });
  try {
    await env.DB.prepare(`INSERT INTO community_designs
      (id, owner_id, project_id, title, description, preview_object_key, product_ref, design_data, is_public, likes, views, created_at, updated_at, image_meta, tags, category, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, 'pending')`)
      .bind(id, user.id, projectId || null, title, description, key, productRef, JSON.stringify(designData), isPublic ? 1 : 0,
        now, now, JSON.stringify({ format: extension, bytes: bytes.byteLength }), JSON.stringify(tags), category).run();
  } catch (error) {
    await env.PRIVATE_ASSETS.delete(key);
    throw error;
  }
  return json({ message: "Diseño subido exitosamente.", design: await hydratedDesign(request, env, await loadDesign(env, id)) }, 201);
}

async function listDesigns(request, env, user, url, mine = false) {
  if (mine && !user) throw new ApiError(401, "No autenticado. Token requerido.", "unauthorized");
  const { page, limit, offset } = pageParams(url, { defaultLimit: 12, maxLimit: 50 });
  const clauses = mine ? ["d.owner_id = ?"] : ["d.is_public = 1", "d.status = 'approved'"];
  const bindings = mine ? [user.id] : [];
  const category = url.searchParams.get("category");
  if (category) { clauses.push("d.category = ?"); bindings.push(category.slice(0, 60)); }
  const tags = (url.searchParams.get("tags") || "").split(",").map((tag) => tag.trim().toLowerCase()).filter(Boolean).slice(0, 20);
  if (tags.length) {
    const placeholders = tags.map(() => "?").join(",");
    clauses.push(`EXISTS (SELECT 1 FROM json_each(d.tags) WHERE lower(value) IN (${placeholders}))`);
    bindings.push(...tags);
  }
  const where = clauses.join(" AND ");
  const total = await env.DB.prepare(`SELECT COUNT(*) AS total FROM community_designs d WHERE ${where}`).bind(...bindings).first();
  const { results } = await env.DB.prepare(`SELECT d.*, u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.avatar_url AS owner_avatar_url
    FROM community_designs d JOIN users u ON u.id=d.owner_id WHERE ${where} ORDER BY d.created_at DESC LIMIT ? OFFSET ?`)
    .bind(...bindings, limit, offset).all();
  return json({ designs: await Promise.all((results || []).map((row) => hydratedDesign(request, env, row))),
    pagination: { page, limit, total: total.total, pages: Math.ceil(total.total / limit) } });
}

async function getDesign(request, env, id, user) {
  if (!UUID_PATTERN.test(id)) throw new ApiError(400, "Identificador de diseño inválido.", "invalid_design_id");
  const row = await loadDesign(env, id);
  if (!row) throw new ApiError(404, "Diseño no encontrado.", "design_not_found");
  if (row.owner_id !== user?.id && !(row.is_public && row.status === "approved")) throw new ApiError(404, "Diseño no encontrado.", "design_not_found");
  await env.DB.prepare("UPDATE community_designs SET views = views + 1 WHERE id = ?").bind(id).run();
  return json({ design: await hydratedDesign(request, env, { ...row, views: row.views + 1 }) });
}

async function updateDesign(request, env, id, user) {
  if (!UUID_PATTERN.test(id)) throw new ApiError(400, "Identificador de diseño inválido.", "invalid_design_id");
  const row = await loadDesign(env, id);
  if (!row) throw new ApiError(404, "Diseño no encontrado.", "design_not_found");
  if (row.owner_id !== user.id && user.role !== "admin") throw new ApiError(403, "No podés editar este diseño.", "design_forbidden");
  const body = await readJson(request);
  const fields = {};
  if (body.title !== undefined) {
    fields.title = String(body.title).trim();
    if (!fields.title || fields.title.length > 80) throw new ApiError(422, "Título inválido.", "invalid_design_metadata");
  }
  if (body.description !== undefined) {
    fields.description = String(body.description).trim();
    if (fields.description.length > 300) throw new ApiError(422, "Descripción inválida.", "invalid_design_metadata");
  }
  if (body.category !== undefined) {
    fields.category = String(body.category).trim().toLowerCase();
    if (!/^[a-z0-9_-]{1,60}$/.test(fields.category)) throw new ApiError(422, "Categoría inválida.", "invalid_design_metadata");
  }
  if (body.tags !== undefined) fields.tags = JSON.stringify(normalizeDesignTags(body.tags));
  if (body.isPublic !== undefined) fields.is_public = checkedBoolean(body.isPublic) ? 1 : 0;
  if (body.status !== undefined) {
    if (user.role !== "admin") throw new ApiError(403, "Solo un administrador puede moderar diseños.", "admin_required");
    if (!["pending", "approved", "rejected"].includes(String(body.status))) throw new ApiError(422, "Estado inválido.", "invalid_design_status");
    fields.status = String(body.status);
  }
  const changesApprovedContent = Object.keys(fields).some((field) => field !== "is_public");
  const republishing = fields.is_public === 1 && !row.is_public;
  if (user.role !== "admin" && row.status === "approved" && (changesApprovedContent || republishing)) {
    fields.status = "pending";
  }
  const entries = Object.entries(fields);
  if (entries.length) {
    await env.DB.prepare(`UPDATE community_designs SET ${entries.map(([field]) => `${field} = ?`).join(", ")}, updated_at = ? WHERE id = ?`)
      .bind(...entries.map(([, value]) => value), new Date().toISOString(), id).run();
  }
  return json({ message: "Diseño actualizado.", design: await hydratedDesign(request, env, await loadDesign(env, id)) });
}

async function deleteDesign(env, id, user) {
  if (!UUID_PATTERN.test(id)) throw new ApiError(400, "Identificador de diseño inválido.", "invalid_design_id");
  const row = await env.DB.prepare("SELECT owner_id, preview_object_key FROM community_designs WHERE id = ?").bind(id).first();
  if (!row) throw new ApiError(404, "Diseño no encontrado.", "design_not_found");
  if (row.owner_id !== user.id && user.role !== "admin") throw new ApiError(403, "No podés eliminar este diseño.", "design_forbidden");
  await env.PRIVATE_ASSETS.delete(row.preview_object_key);
  await env.DB.prepare("DELETE FROM community_designs WHERE id = ?").bind(id).run();
  return json({ message: "Diseño eliminado." });
}

async function likeDesign(request, env, id) {
  if (!UUID_PATTERN.test(id)) throw new ApiError(400, "Identificador de diseño inválido.", "invalid_design_id");
  await applyAuthRateLimit(request, env, { scope: "design-like", maxAttempts: 30 });
  const result = await env.DB.prepare("UPDATE community_designs SET likes = likes + 1 WHERE id = ? AND is_public = 1 AND status = 'approved' RETURNING likes")
    .bind(id).first();
  if (!result) throw new ApiError(404, "Diseño no encontrado.", "design_not_found");
  return json({ likes: result.likes });
}

async function designsRoute(request, env, user, url) {
  if (url.pathname === "/api/designs" && request.method === "GET") return listDesigns(request, env, user, url);
  if (url.pathname === "/api/designs" && request.method === "POST") {
    if (!user) throw new ApiError(401, "No autenticado. Token requerido.", "unauthorized");
    return createDesign(request, env, user);
  }
  if (url.pathname === "/api/designs/mine" && request.method === "GET") return listDesigns(request, env, user, url, true);
  const likeMatch = /^\/api\/designs\/([^/]+)\/like$/.exec(url.pathname);
  if (likeMatch && request.method === "POST") return likeDesign(request, env, decodeURIComponent(likeMatch[1]));
  const match = /^\/api\/designs\/([^/]+)$/.exec(url.pathname);
  if (!match) throw new ApiError(404, "Ruta no encontrada.", "not_found");
  const id = decodeURIComponent(match[1]);
  if (request.method === "GET") return getDesign(request, env, id, user);
  if (request.method === "PUT") {
    if (!user) throw new ApiError(401, "No autenticado. Token requerido.", "unauthorized");
    return updateDesign(request, env, id, user);
  }
  if (request.method === "DELETE") {
    if (!user) throw new ApiError(401, "No autenticado. Token requerido.", "unauthorized");
    return deleteDesign(env, id, user);
  }
  throw new ApiError(405, "Método no permitido.", "method_not_allowed");
}

async function projectRoute(request, env, user, url) {
  if (url.pathname === "/api/projects" && request.method === "GET") return listProjects(env, user.id);
  if (url.pathname === "/api/projects" && request.method === "POST") return saveProject(request, env, user.id);
  const match = /^\/api\/projects\/([^/]+)$/.exec(url.pathname);
  if (!match) throw new ApiError(404, "Ruta no encontrada.", "not_found");
  const projectId = decodeURIComponent(match[1]);
  if (!UUID_PATTERN.test(projectId)) throw new ApiError(400, "Identificador de proyecto inválido.", "invalid_project_id");
  if (request.method === "GET") return getProject(env, user.id, projectId);
  if (request.method === "PUT") return saveProject(request, env, user.id, projectId);
  if (request.method === "DELETE") return deleteProject(env, user.id, projectId);
  throw new ApiError(405, "Método no permitido.", "method_not_allowed");
}

async function productModels(request, env) {
  const includeDrafts = new URL(request.url).searchParams.get("includeDrafts") === "true";
  const { results } = await env.DB.prepare(`
    SELECT id, category, name, variant_schema, print_surfaces, production_template, active,
      catalog_status, dimension_evidence, dimensions_verified_at, dimensions_verified_by,
      production_enabled_at, production_enabled_by
    FROM product_models ${includeDrafts ? "" : "WHERE active = 1"} ORDER BY category, name
  `).all();
  const rows = results || [];
  rows.forEach(assertProductModelState);
  const models = rows.filter((row) => includeDrafts || row.catalog_status === "production_enabled")
    .map((row) => productModelRecord(row, { includeDrafts }));
  return json({ models });
}

async function productModel(env, id) {
  const row = await env.DB.prepare(`
    SELECT id, category, name, variant_schema, print_surfaces, production_template, active,
      catalog_status, dimension_evidence, dimensions_verified_at, dimensions_verified_by,
      production_enabled_at, production_enabled_by
    FROM product_models WHERE id = ?
  `).bind(id).first();
  if (!row) throw new ApiError(404, "Modelo de producto no encontrado.", "product_not_found");
  assertProductModelState(row);
  if (Number(row.active) !== 1 || row.catalog_status !== "production_enabled") {
    throw new ApiError(404, "Modelo de producto no encontrado.", "product_not_found");
  }
  return json({ model: productModelRecord(row) });
}

function orderResponse(row) {
  return { id: row.id, user_id: row.user_id, items: parseJson(row.items, []), subtotal: row.subtotal_cents / 100,
    shipping: row.shipping_cents / 100, total: row.total_cents / 100, shipping_address: parseJson(row.shipping_address, {}),
    payment_method: row.payment_method, status: row.status, created_at: row.created_at, updated_at: row.updated_at };
}

async function createOrder(env, user, body, { allowGuest = false } = {}) {
  const inputItems = body.items || body.cart;
  if (!Array.isArray(inputItems) || inputItems.length < 1 || inputItems.length > 30) throw new ApiError(422, "El pedido requiere entre 1 y 30 productos.", "invalid_order");
  const items = [];
  let subtotal = 0;
  for (const input of inputItems) {
    if (!input || typeof input !== "object") throw new ApiError(422, "Producto inválido.", "invalid_order_item");
    const id = String(input.product_id ?? input.productId ?? input.id ?? "");
    let product = id ? await env.DB.prepare("SELECT * FROM store_products WHERE id=? AND active=1").bind(id).first() : null;
    if (!product && input.name) product = await env.DB.prepare("SELECT * FROM store_products WHERE name=? COLLATE NOCASE AND active=1").bind(String(input.name).trim()).first();
    if (!product || (input.name && String(input.name).trim() !== product.name)) throw new ApiError(422, "Producto inválido o inactivo.", "invalid_product");
    const quantity = Number(input.quantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10) throw new ApiError(422, "Cantidad inválida.", "invalid_quantity");
    const size = String(input.selected_size ?? input.selectedSize ?? input.size ?? "").toUpperCase();
    if (!parseJson(product.sizes, []).includes(size)) throw new ApiError(422, "Talle no disponible para el producto.", "invalid_variant");
    const suppliedPrice = input.price === undefined ? product.price_cents : priceToCents(Number(input.price));
    if (suppliedPrice !== product.price_cents) throw new ApiError(422, "El precio del producto cambió. Actualizá el carrito.", "price_mismatch");
    subtotal += product.price_cents * quantity;
    items.push({ product_id: product.id, name: product.name, price: product.price_cents / 100, price_cents: product.price_cents,
      quantity, selected_size: size, image: "" });
  }
  const shipping = calculateShippingCents(subtotal);
  const address = body.shippingAddress ?? body.shipping_address ?? {};
  if (!address || typeof address !== "object" || Array.isArray(address) || Object.entries(address).some(([k,v]) => k.length > 40 || String(v).length > 200)) {
    throw new ApiError(422, "Dirección de envío inválida.", "invalid_shipping_address");
  }
  const method = String(body.paymentMethod || body.payment_method || "simulation");
  if (!new Set(["simulation", "mercadopago", "whatsapp", "transfer"]).has(method)) throw new ApiError(422, "Método de pago inválido.", "invalid_payment_method");
  if (!user && !allowGuest) throw new ApiError(401, "Autenticación requerida.", "unauthorized");
  const id = crypto.randomUUID(); const now = new Date().toISOString(); const total = subtotal + shipping;
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO orders(id,user_id,guest_email,items,subtotal_cents,shipping_cents,total_cents,shipping_address,payment_method,status,created_at,updated_at)
      VALUES(?,?,?,?,?,?,?,?,?,'pending',?,?)`).bind(id, user?.id || null, user ? "" : String(body.email || body.guestEmail || "").trim().toLowerCase(), JSON.stringify(items), subtotal, shipping, total, JSON.stringify(address), method, now, now),
    env.DB.prepare("INSERT INTO order_status_events(order_id,actor_user_id,from_status,to_status,reason,created_at) VALUES(?,?,NULL,'pending','order_created',?)")
      .bind(id, user?.id || null, now),
  ]);
  return await env.DB.prepare("SELECT * FROM orders WHERE id=?").bind(id).first();
}

async function orderRoutes(request, env, user, url) {
  if (url.pathname === "/api/orders" && request.method === "POST") {
    const row = await createOrder(env, user, await readJson(request));
    return json({ message: "Orden creada.", order: orderResponse(row) }, 201);
  }
  if (url.pathname === "/api/orders" && request.method === "GET" || url.pathname === "/api/users/orders" && request.method === "GET") {
    const { page, limit, offset } = pageParams(url, { defaultLimit: 20, maxLimit: 100 });
    const result = await env.DB.prepare("SELECT * FROM orders WHERE user_id=? ORDER BY created_at DESC LIMIT ? OFFSET ?").bind(user.id, limit, offset).all();
    return json({ orders: (result.results || []).map(orderResponse), page, limit });
  }
  const match = /^\/api\/orders\/([^/]+)(?:\/(status))?$/.exec(url.pathname);
  if (!match) throw new ApiError(404, "Ruta no encontrada.", "not_found");
  const id = decodeURIComponent(match[1]);
  if (!UUID_PATTERN.test(id)) throw new ApiError(400, "Identificador de orden inválido.", "invalid_order_id");
  const row = await env.DB.prepare("SELECT * FROM orders WHERE id=? AND user_id=?").bind(id, user.id).first();
  if (!row) throw new ApiError(404, "Orden no encontrada.", "order_not_found");
  if (!match[2] && request.method === "GET") {
    const history = await env.DB.prepare("SELECT from_status,to_status,reason,created_at FROM order_status_events WHERE order_id=? ORDER BY id").bind(id).all();
    const payment = await env.DB.prepare("SELECT id,status,amount_cents,currency,provider,created_at,updated_at FROM payments WHERE order_id=?").bind(id).first();
    const paymentHistory = payment ? await env.DB.prepare("SELECT from_status,to_status,reason,created_at FROM payment_status_events WHERE payment_id=(SELECT id FROM payments WHERE order_id=?) ORDER BY id").bind(id).all() : { results: [] };
    return json({ order: { ...orderResponse(row), history: history.results || [], payment: payment ? { ...payment, amount: payment.amount_cents / 100, history: paymentHistory.results || [] } : null } });
  }
  if (match[2] && request.method === "PUT") {
    const body = await readJson(request); const status = String(body.status || "");
    if (user.role !== "admin" && !(row.status === "pending" && status === "cancelled")) throw new ApiError(403, "Operación de estado no autorizada.", "order_transition_forbidden");
    if (!canTransitionOrder(row.status, status)) throw new ApiError(422, "Transición de estado inválida.", "invalid_order_transition");
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("UPDATE orders SET status=?,updated_at=? WHERE id=? AND status=?").bind(status, now, id, row.status),
      env.DB.prepare("INSERT INTO order_status_events(order_id,actor_user_id,from_status,to_status,reason,created_at) SELECT ?,?,?,?,?,? WHERE changes()=1").bind(id,user.id,row.status,status,String(body.reason || "").slice(0,200),now),
    ]);
    return json({ message: "Estado actualizado.", order: orderResponse(await env.DB.prepare("SELECT * FROM orders WHERE id=?").bind(id).first()) });
  }
  throw new ApiError(404, "Ruta no encontrada.", "not_found");
}

async function createPayment(request, env, user) {
  if (String(env.PAYMENT_SIMULATION) !== "true") throw new ApiError(503, "La simulación de pagos está deshabilitada.", "payment_simulation_disabled");
  const body = await readJson(request);
  let order;
  if (body.orderId) {
    if (!user || !UUID_PATTERN.test(String(body.orderId))) throw new ApiError(404, "Orden no encontrada.", "order_not_found");
    order = await env.DB.prepare("SELECT * FROM orders WHERE id=? AND user_id=?").bind(body.orderId,user.id).first();
    if (!order) throw new ApiError(404, "Orden no encontrada.", "order_not_found");
    if (order.status !== "pending") throw new ApiError(409, "La orden ya no está pendiente.", "order_not_pending");
  } else {
    order = await createOrder(env,user,body,{allowGuest:true});
  }
  if (await env.DB.prepare("SELECT id FROM payments WHERE order_id=?").bind(order.id).first()) throw new ApiError(409, "La orden ya tiene un pago asociado.", "payment_exists");
  const id = crypto.randomUUID(); const secret = encodeBase64Url(crypto.getRandomValues(new Uint8Array(32))); const now = new Date().toISOString();
  await env.DB.batch([
    env.DB.prepare("INSERT INTO payments(id,order_id,owner_id,provider,status,amount_cents,currency,checkout_token_hash,created_at,updated_at) VALUES(?,?,?,'simulation','pending',?,'ARS',?,?,?)")
      .bind(id,order.id,order.user_id,order.total_cents,await digestHex(secret),now,now),
    env.DB.prepare("INSERT INTO payment_status_events(payment_id,actor_user_id,from_status,to_status,reason,created_at) VALUES(?,?,NULL,'pending','simulation_created',?)")
      .bind(id,user?.id || null,now),
  ]);
  const checkout = new URL(`/api/payments/sandbox/${id}`, request.url); checkout.searchParams.set("token",secret);
  return json({ preferenceId:id,paymentId:id,orderId:order.id,init_point:checkout.toString(),sandbox_url:checkout.toString(),simulation:true },201);
}

async function sandboxPage(env, id, token) {
  const row = await env.DB.prepare("SELECT checkout_token_hash,status FROM payments WHERE id=?").bind(id).first();
  if (!row || !(await timingSafeTextEquals(row.checkout_token_hash, await digestHex(token)))) throw new ApiError(404,"Pago no encontrado.","payment_not_found");
  const html = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Pago de prueba</title><h1>Pago de prueba</h1><p>Esta simulación no realiza cobros.</p><p>Estado: ${row.status}</p>${row.status === "pending" ? ["approved","rejected","cancelled"].map((s)=>`<form method="post" action="/api/payments/${id}/simulate"><input type="hidden" name="token" value="${token}"><input type="hidden" name="status" value="${s}"><button>${s}</button></form>`).join("") : ""}`;
  return new Response(html,{headers:{"content-type":"text/html; charset=utf-8","cache-control":"no-store","content-security-policy":"default-src 'none'; form-action 'self'; style-src 'unsafe-inline'; base-uri 'none'","referrer-policy":"no-referrer","x-content-type-options":"nosniff"}});
}

async function timingSafeTextEquals(a,b) {
  const aa=encoder.encode(String(a)); const bb=encoder.encode(String(b)); if(aa.length!==bb.length)return false;
  let diff=0; for(let i=0;i<aa.length;i++)diff|=aa[i]^bb[i]; return diff===0;
}

async function simulatePayment(request, env, id, user) {
  if (String(env.PAYMENT_SIMULATION) !== "true") throw new ApiError(503,"La simulación de pagos está deshabilitada.","payment_simulation_disabled");
  const isForm=(request.headers.get("content-type")||"").includes("application/x-www-form-urlencoded");
  let body;
  if(isForm){const form=await request.formData();body={status:form.get("status"),token:form.get("token")};}else body=await readJson(request);
  const status=String(body.status||""); if(!["approved","rejected","cancelled"].includes(status))throw new ApiError(422,"Estado de simulación inválido.","invalid_payment_status");
  const payment=await env.DB.prepare("SELECT p.*,o.status AS order_status FROM payments p JOIN orders o ON o.id=p.order_id WHERE p.id=?").bind(id).first();
  if(!payment)throw new ApiError(404,"Pago no encontrado.","payment_not_found");
  if(user ? payment.owner_id!==user.id && user.role!=="admin" : !(await timingSafeTextEquals(payment.checkout_token_hash,await digestHex(String(body.token||"")))))throw new ApiError(404,"Pago no encontrado.","payment_not_found");
  if(!canTransitionPayment(payment.status,status))throw new ApiError(409,"El pago ya tiene un estado final.","payment_already_final");
  if(payment.status!==status){
    const now=new Date().toISOString(); const orderStatus=orderStatusForPayment(status);
    await env.DB.batch([
      env.DB.prepare("UPDATE payments SET status=?,updated_at=? WHERE id=? AND status='pending'").bind(status,now,id),
      env.DB.prepare("INSERT INTO payment_status_events(payment_id,actor_user_id,from_status,to_status,reason,created_at) SELECT ?,?,?,?,?,? WHERE changes()=1").bind(id,user?.id||null,payment.status,status,"simulation",now),
      env.DB.prepare("UPDATE orders SET status=?,updated_at=? WHERE id=? AND status='pending'").bind(orderStatus,now,payment.order_id),
      env.DB.prepare("INSERT INTO order_status_events(order_id,actor_user_id,from_status,to_status,reason,created_at) SELECT ?,?,?,?,?,? WHERE changes()=1").bind(payment.order_id,user?.id||null,payment.order_status,orderStatus,"payment_simulation",now),
    ]);
  }
  if(isForm)return Response.redirect(new URL(`/api/payments/sandbox/${id}?token=${encodeURIComponent(body.token)}`,request.url),303);
  return json({payment:{id:payment.id,order_id:payment.order_id,status,amount:payment.amount_cents/100,currency:payment.currency,provider:payment.provider}});
}

async function paymentRoutes(request, env, user, url) {
  if(url.pathname==="/api/payments/create_preference"&&request.method==="POST")return createPayment(request,env,user);
  const sandbox=/^\/api\/payments\/sandbox\/([^/]+)$/.exec(url.pathname);
  if(sandbox&&request.method==="GET")return sandboxPage(env,decodeURIComponent(sandbox[1]),url.searchParams.get("token")||"");
  const sim=/^\/api\/payments\/([^/]+)\/simulate$/.exec(url.pathname);
  if(sim&&request.method==="POST")return simulatePayment(request,env,decodeURIComponent(sim[1]),user);
  const byOrder=/^\/api\/payments\/order\/([^/]+)$/.exec(url.pathname);
  if(byOrder&&request.method==="GET"){
    const order=await env.DB.prepare("SELECT id FROM orders WHERE id=? AND user_id=?").bind(decodeURIComponent(byOrder[1]),user.id).first();
    if(!order)throw new ApiError(404,"Orden no encontrada.","order_not_found");
    const payment=await env.DB.prepare("SELECT id,order_id,status,amount_cents,currency,provider,created_at,updated_at FROM payments WHERE order_id=?").bind(order.id).first();
    return json({payment:payment?{...payment,amount:payment.amount_cents/100}:null});
  }
  const get=/^\/api\/payments\/([^/]+)$/.exec(url.pathname);
  if(get&&request.method==="GET"){
    const p=await env.DB.prepare("SELECT id,order_id,owner_id,status,amount_cents,currency,provider,created_at,updated_at FROM payments WHERE id=? AND owner_id=?").bind(decodeURIComponent(get[1]),user.id).first();
    if(!p)throw new ApiError(404,"Pago no encontrado.","payment_not_found"); return json({payment:{...p,amount:p.amount_cents/100}});
  }
  throw new ApiError(404,"Ruta no encontrada.","not_found");
}

function allowedOrigin(request, env) {
  const origin = request.headers.get("origin");
  if (!origin) return "";
  const configured = String(env.FRONTEND_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173")
    .split(",").map((value) => value.trim()).filter(Boolean);
  return configured.includes(origin) ? origin : "";
}

function addCors(request, env, response) {
  const origin = allowedOrigin(request, env);
  if (!origin) return response;
  const headers = new Headers(response.headers);
  headers.set("access-control-allow-origin", origin);
  headers.set("access-control-allow-credentials", "true");
  headers.set("access-control-allow-methods", "GET, POST, PUT, DELETE, OPTIONS");
  headers.set("access-control-allow-headers", "Authorization, Content-Type");
  headers.append("vary", "Origin");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function addSecurityHeaders(request, response) {
  const headers = new Headers(response.headers);
  headers.set("cache-control", "private, no-store");
  headers.set("x-content-type-options", "nosniff");
  headers.set("x-frame-options", "DENY");
  headers.set("referrer-policy", "no-referrer");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  if (!headers.has("content-security-policy")) {
    headers.set("content-security-policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'");
  }
  if (new URL(request.url).protocol === "https:") headers.set("strict-transport-security", "max-age=15552000");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function fetchHandler(request, env) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  const url = new URL(request.url);
  if (request.method === "GET" && url.pathname === "/health") {
    return json({ ok: true, runtime: "cloudflare-workers", persistence: "d1+r2" });
  }
  if (request.method === "GET" && url.pathname === "/api/private-assets/file" && url.searchParams.has("sig")) {
    return serveSignedAsset(request, env);
  }
  if (request.method === "POST" && url.pathname === "/api/auth/register") return register(request, env);
  if (request.method === "POST" && url.pathname === "/api/auth/login") return login(request, env);
  if (request.method === "POST" && url.pathname === "/api/auth/refresh") {
    const origin = request.headers.get("origin");
    if (!origin || !allowedOrigin(request, env)) throw new ApiError(403, "Origen no autorizado.", "origin_forbidden");
    return refresh(request, env);
  }
  if (request.method === "GET" && url.pathname === "/api/products/models") return productModels(request, env);
  const productModelMatch = /^\/api\/products\/models\/([^/]+)$/.exec(url.pathname);
  if (request.method === "GET" && productModelMatch) return productModel(env, decodeURIComponent(productModelMatch[1]));

  if (url.pathname === "/api/payments/create_preference" && request.method === "POST") {
    const user = await optionalAuthenticatedUser(request, env);
    return paymentRoutes(request, env, user, url);
  }
  if (/^\/api\/payments\/sandbox\/[^/]+$/.test(url.pathname) && request.method === "GET") return paymentRoutes(request, env, null, url);
  if (/^\/api\/payments\/[^/]+\/simulate$/.test(url.pathname) && request.method === "POST") {
    const user = await optionalAuthenticatedUser(request, env);
    return paymentRoutes(request, env, user, url);
  }
  if (url.pathname.startsWith("/api/payments/")) {
    const user = await authenticatedUser(request, env);
    return paymentRoutes(request, env, user, url);
  }
  if (url.pathname === "/api/orders") {
    const user = await authenticatedUser(request, env);
    return orderRoutes(request, env, user, url);
  }
  if (/^\/api\/orders\/[^/]+/.test(url.pathname)) {
    const user = await authenticatedUser(request, env);
    return orderRoutes(request, env, user, url);
  }

  if (url.pathname === "/api/assets" || url.pathname.startsWith("/api/assets/")) {
    const user = await optionalAuthenticatedUser(request, env);
    return assetsRoute(request, env, user, url);
  }
  if (url.pathname === "/api/designs" || url.pathname.startsWith("/api/designs/")) {
    const user = await optionalAuthenticatedUser(request, env);
    return designsRoute(request, env, user, url);
  }

  if (url.pathname === "/api/design-library" || url.pathname.startsWith("/api/design-library/")) {
    const user = await authenticatedUser(request, env);
    return designLibraryRoute(request, env, user, url);
  }

  if (url.pathname.startsWith("/api/projects") || url.pathname.startsWith("/api/private-assets")) {
    const user = await authenticatedUser(request, env);
    if (url.pathname.startsWith("/api/projects")) return projectRoute(request, env, user, url);
    return privateAssetsRoute(request, env, user.id);
  }
  if (request.method === "GET" && url.pathname === "/api/auth/me") {
    const user = await authenticatedUser(request, env);
    return json({ user: await userResponseForRequest(request, env, user) });
  }
  if (request.method === "POST" && url.pathname === "/api/auth/logout") {
    const user = await authenticatedUser(request, env);
    return logout(request, env, user);
  }
  if (url.pathname.startsWith("/api/users/")) {
    const user = await authenticatedUser(request, env);
    if (url.pathname === "/api/users/orders" && request.method === "GET") return orderRoutes(request, env, user, url);
    if (url.pathname === "/api/users/avatar") return avatarRoute(request, env, user);
    if (url.pathname === "/api/users/profile" && request.method === "GET") return json({ user: await userResponseForRequest(request, env, user) });
    if (url.pathname === "/api/users/profile" && request.method === "PUT") return updateProfile(request, env, user);
    if (url.pathname === "/api/users/change-password" && request.method === "PUT") return changePassword(request, env, user);
    if (url.pathname === "/api/users/avatar") return avatarRoute(request, env, user);
    throw new ApiError(404, "Ruta no encontrada.", "not_found");
  }
  throw new ApiError(404, `Ruta ${request.method} ${url.pathname} no encontrada.`, "not_found");
}

export default {
  async fetch(request, env) {
    try {
      return addSecurityHeaders(request, addCors(request, env, await fetchHandler(request, env)));
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 403 || error.status === 429) {
          const event = error.status === 403 ? "authorization.denied" : "request.rate_limited";
          recordSecurityEvent(event, "rejected", error.status);
        }
        return addSecurityHeaders(request, addCors(request, env, json({ message: error.message, code: error.code }, error.status)));
      }
      console.error("worker_request_failed", { code: error?.code || "unknown" });
      return addSecurityHeaders(request, addCors(request, env, json({ message: "Error interno del servidor." }, 500)));
    }
  },
};
