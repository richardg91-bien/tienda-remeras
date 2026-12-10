import { apiUrl } from "../../lib/apiBase.js";
import { IMAGE_TRANSFORM_PROPERTIES } from "./imageTransformUtils.js";

async function readResponse(response) {
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || `Error de servidor (${response.status}).`);
  }
  return data;
}

function authHeaders() {
  const token = localStorage.getItem("accessToken");
  if (!token) throw new Error("Iniciá sesión para guardar proyectos en tu biblioteca.");
  return { Authorization: `Bearer ${token}` };
}

function currentUserId() {
  const token = localStorage.getItem("accessToken");
  const payload = token?.split(".")[1];
  if (!payload) throw new Error("Iniciá sesión para guardar proyectos en tu biblioteca.");
  try {
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(normalized + "=".repeat((4 - normalized.length % 4) % 4)));
    const userId = claims.id || claims.sub;
    if (typeof userId !== "string" || !userId) throw new Error();
    return userId;
  } catch {
    throw new Error("La sesión no tiene un identificador de usuario válido.");
  }
}

function projectScopeStorageKey() {
  return `designerDraftProjectId:${currentUserId()}`;
}

function currentProjectId() {
  const storageKey = projectScopeStorageKey();
  let projectId = localStorage.getItem(storageKey);
  if (!projectId) {
    projectId = crypto.randomUUID();
    localStorage.setItem(storageKey, projectId);
  }
  return projectId;
}

function setCurrentProjectId(projectId) {
  localStorage.setItem(projectScopeStorageKey(), projectId);
}

async function authenticatedFetch(url, options = {}) {
  const request = () => fetch(url, {
    ...options,
    credentials: "include",
    headers: { ...(options.headers || {}), ...authHeaders() },
  });
  let response = await request();
  if (response.status !== 401) return response;
  const refreshResponse = await fetch(apiUrl("/api/auth/refresh"), { method: "POST", credentials: "include" });
  if (!refreshResponse.ok) return response;
  const { accessToken } = await refreshResponse.json().catch(() => ({}));
  if (!accessToken) return response;
  localStorage.setItem("accessToken", accessToken);
  response = await request();
  return response;
}

export async function listDesignProjects() {
  const data = await readResponse(await authenticatedFetch(apiUrl("/api/projects")));
  return data.projects || [];
}

export async function saveDesignProject(project) {
  const draftId = project.id || currentProjectId();
  const body = project.id ? project : { ...project, draftId };
  const data = await readResponse(await authenticatedFetch(apiUrl(`/api/projects${project.id ? `/${encodeURIComponent(project.id)}` : ""}`), {
    method: project.id ? "PUT" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }));
  setCurrentProjectId(data.project.id);
  return data.project;
}

export async function getDesignProject(id) {
  const data = await readResponse(await authenticatedFetch(apiUrl(`/api/projects/${encodeURIComponent(id)}`)));
  setCurrentProjectId(data.project.id);
  return data.project;
}

export async function uploadPrivateDesignAsset(file) {
  const formData = new FormData();
  formData.append("image", file);
  formData.append("projectId", currentProjectId());
  const data = await readResponse(await authenticatedFetch(apiUrl("/api/private-assets"), {
    method: "POST",
    body: formData,
  }));
  return data.asset;
}

export async function listPrivateDesignAssets() {
  const params = new URLSearchParams({ scope: "all" });
  const data = await readResponse(await authenticatedFetch(apiUrl(`/api/private-assets?${params}`)));
  return data.assets || [];
}

export async function listDesignLibraryAssets(filters = {}) {
  const params = new URLSearchParams();
  for (const key of ["category", "subcategory", "search"]) {
    if (filters[key]) params.set(key, filters[key]);
  }
  if (filters.favoritesOnly) params.set("favorites", "true");
  const query = params.size ? `?${params}` : "";
  const data = await readResponse(await authenticatedFetch(apiUrl(`/api/design-library${query}`)));
  return data.assets || [];
}

export async function uploadDesignLibraryAsset(file, classification) {
  const formData = new FormData();
  formData.append("image", file);
  formData.append("name", classification.name || file.name);
  formData.append("category", classification.category);
  formData.append("subcategory", classification.subcategory || "");
  formData.append("tags", (classification.tags || []).join(","));
  formData.append("licenseStatus", classification.licenseStatus);
  formData.append("provenance", classification.provenance || "");
  const data = await readResponse(await authenticatedFetch(apiUrl("/api/design-library"), {
    method: "POST",
    body: formData,
  }));
  return data.asset;
}

export async function setDesignLibraryFavorite(id, favorite) {
  return readResponse(await authenticatedFetch(apiUrl(`/api/design-library/${encodeURIComponent(id)}`), {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ favorite }),
  }));
}

export async function listProductModels({ includeDrafts = false } = {}) {
  const query = includeDrafts ? "?includeDrafts=true" : "";
  const data = await readResponse(await fetch(apiUrl(`/api/products/models${query}`)));
  return data.models || [];
}

export function splitProductModelsByCatalogStatus(models) {
  const operational = [];
  const informational = [];
  for (const model of Array.isArray(models) ? models : []) {
    const active = Number(model.active) === 1;
    if (active && model.catalog_status === "production_enabled") operational.push(model);
    else if (!active && ["draft", "verified"].includes(model.catalog_status)) informational.push(model);
  }
  return { operational, informational };
}

export async function getPrivateDesignAssetUrl(path) {
  const params = new URLSearchParams({ path });
  const data = await readResponse(await authenticatedFetch(apiUrl(`/api/private-assets/file?${params}`)));
  return data.url;
}

function visitObjects(objects, visit) {
  for (const object of objects || []) {
    visit(object);
    visitObjects(object.objects, visit);
  }
}

export function serializeCanvasObjectsForProject(objects) {
  const serialized = JSON.parse(JSON.stringify(Array.isArray(objects) ? objects : []));
  visitObjects(serialized, (object) => {
    if (typeof object.privateAssetPath === "string" && object.privateAssetPath) {
      object.src = `private-asset:${object.privateAssetPath}`;
    }
  });
  return serialized;
}

function copyPrivateAssetReferences(serializedObjects, liveObjects) {
  if (!Array.isArray(serializedObjects) || !Array.isArray(liveObjects)) return;
  serializedObjects.forEach((serialized, index) => {
    const live = liveObjects[index];
    if (!serialized || !live) return;
    if (typeof live.privateAssetPath === "string" && live.privateAssetPath) {
      serialized.privateAssetPath = live.privateAssetPath;
    }
    copyPrivateAssetReferences(serialized.objects, live.getObjects?.() || live._objects);
  });
}

export function serializeCanvasForProject(canvas) {
  if (!canvas) return { version: "7.4.0", objects: [] };
  const json = canvas.toJSON(IMAGE_TRANSFORM_PROPERTIES);
  copyPrivateAssetReferences(json.objects, canvas.getObjects?.());
  json.objects = serializeCanvasObjectsForProject(json.objects);
  return json;
}

export async function hydrateProjectCanvas(canvasJson) {
  const json = JSON.parse(JSON.stringify(canvasJson || { objects: [] }));
  const paths = new Map();
  const canRefreshPrivateUrls = Boolean(localStorage.getItem("accessToken"));
  visitObjects(json.objects, (object) => {
    if (object.privateAssetPath && (
      object.src?.startsWith("private-asset:") ||
      canRefreshPrivateUrls
    )) {
      object.crossOrigin = "anonymous";
      const objects = paths.get(object.privateAssetPath) || [];
      objects.push(object);
      paths.set(object.privateAssetPath, objects);
    }
  });

  await Promise.all([...paths].map(async ([path, objects]) => {
    const url = await getPrivateDesignAssetUrl(path);
    objects.forEach((object) => { object.src = url; });
  }));
  return json;
}
