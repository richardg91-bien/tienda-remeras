// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getDesignProject,
  hydrateProjectCanvas,
  listDesignLibraryAssets,
  listProductModels,
  listDesignProjects,
  listPrivateDesignAssets,
  saveDesignProject,
  serializeCanvasObjectsForProject,
  serializeCanvasForProject,
  setDesignLibraryFavorite,
  splitProductModelsByCatalogStatus,
  uploadDesignLibraryAsset,
  uploadPrivateDesignAsset,
} from "./designerApi.js";

const testUserId = "2f64a884-8719-4c27-9b40-6ae9d5730c25";
const testProjectId = "32d50c82-7530-486b-a7a5-b96a609e5218";
const accessTokenFor = (id) => `header.${btoa(JSON.stringify({ id })).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_")}.signature`;

afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("private asset persistence in saved canvases", () => {
  it("round-trips image position, proportional scale, rotation and placed size", async () => {
    const transformedImage = {
      type: "Image",
      left: 123.5,
      top: 86.25,
      scaleX: 0.48,
      scaleY: 0.48,
      angle: 27,
      originalScaleX: 0.24,
      originalScaleY: 0.24,
    };
    const saved = serializeCanvasForProject({
      toJSON: () => ({ version: "7.4.0", objects: [{ ...transformedImage }] }),
    });
    const reopened = await hydrateProjectCanvas(saved);

    expect(reopened.objects[0]).toMatchObject(transformedImage);
  });

  it("serializes paths instead of expiring signed URLs and refreshes each path once on restore", async () => {
    localStorage.setItem("accessToken", "synthetic-access-token");
    const saved = serializeCanvasForProject({
      toJSON: (properties) => {
        expect(properties).toContain("originalScaleX");
        expect(properties).toContain("originalScaleY");
        return ({
        version: "7.4.0",
        objects: [
          { type: "Image", src: "https://signed.example/old", privateAssetPath: "user-a/file-a.png", originalScaleX: 0.4, originalScaleY: 0.4 },
          { type: "Group", objects: [
            { type: "Image", src: "https://signed.example/old", privateAssetPath: "user-a/file-a.png" },
          ] },
        ],
        });
      },
    });
    expect(saved.objects[0].src).toBe("private-asset:user-a/file-a.png");
    expect(saved.objects[0]).toMatchObject({ originalScaleX: 0.4, originalScaleY: 0.4 });

    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ url: "https://signed.example/refreshed" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const restored = await hydrateProjectCanvas(saved);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/private-assets/file?");
    expect(restored.objects[0].src).toBe("https://signed.example/refreshed");
    expect(restored.objects[1].objects[0].src).toBe("https://signed.example/refreshed");
    expect(restored.objects[0].crossOrigin).toBe("anonymous");
  });

  it("removes inline bytes when a local-storage object has a private asset reference", () => {
    const localObjects = [
      {
        type: "Image",
        src: "data:image/png;base64,AAABINARY",
        privateAssetPath: "user-a/project-a/asset.png",
        left: 42,
        scaleX: 1.4,
        angle: 17,
      },
      { type: "Group", objects: [{ type: "Image", src: "data:image/jpeg;base64,BB", privateAssetPath: "user-a/project-a/nested.jpg" }] },
    ];

    const serialized = serializeCanvasObjectsForProject(localObjects);

    expect(serialized[0]).toMatchObject({
      src: "private-asset:user-a/project-a/asset.png",
      privateAssetPath: "user-a/project-a/asset.png",
      left: 42,
      scaleX: 1.4,
      angle: 17,
    });
    expect(serialized[1].objects[0].src).toBe("private-asset:user-a/project-a/nested.jpg");
    expect(JSON.stringify(serialized)).not.toContain("data:image");
    expect(JSON.stringify(serialized)).not.toContain("base64");
    expect(JSON.stringify(localObjects)).toContain("data:image");
  });

  it("copies private image metadata from live Fabric objects when toJSON omits it", () => {
    const canvas = {
      toJSON: () => ({
        version: "7.4.0",
        objects: [
          { type: "Image", src: "data:image/png;base64,AAABINARY", left: 15, angle: 22 },
          { type: "Group", objects: [{ type: "Image", src: "data:image/jpeg;base64,BB" }] },
        ],
      }),
      getObjects: () => [
        { privateAssetPath: "user-a/project-a/live.png" },
        { getObjects: () => [{ privateAssetPath: "user-a/project-a/nested-live.jpg" }] },
      ],
    };

    const serialized = serializeCanvasForProject(canvas);

    expect(serialized.objects[0]).toMatchObject({
      src: "private-asset:user-a/project-a/live.png",
      privateAssetPath: "user-a/project-a/live.png",
      left: 15,
      angle: 22,
    });
    expect(serialized.objects[1].objects[0]).toMatchObject({
      src: "private-asset:user-a/project-a/nested-live.jpg",
      privateAssetPath: "user-a/project-a/nested-live.jpg",
    });
    expect(JSON.stringify(serialized)).not.toContain("data:image");
    expect(JSON.stringify(serialized)).not.toContain("base64");
  });

  it("refreshes a legacy inline image URL from its private asset reference", async () => {
    localStorage.setItem("accessToken", "synthetic-access-token");
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ url: "https://signed.example/refreshed" }),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const restored = await hydrateProjectCanvas({
      objects: [{ type: "Image", src: "data:image/png;base64,AA==", privateAssetPath: "user-a/project-a/file-a.png" }],
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toContain("/api/private-assets/file?");
    expect(restored.objects[0].src).toBe("https://signed.example/refreshed");
    expect(restored.objects[0].privateAssetPath).toBe("user-a/project-a/file-a.png");
  });

  it("keeps an unbacked local data URL usable when there is no private reference", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const restored = await hydrateProjectCanvas({
      objects: [{ type: "Image", src: "data:image/png;base64,AA==" }],
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(restored.objects[0].src).toBe("data:image/png;base64,AA==");
  });
});

describe("project API integration", () => {
  it("lists, creates, updates and opens projects through the existing routes", async () => {
    localStorage.setItem("accessToken", accessTokenFor(testUserId));
    localStorage.setItem(`designerDraftProjectId:${testUserId}`, testProjectId);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ projects: [{ id: testProjectId, name: "Mi remera" }] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 201,
        json: async () => ({ project: { id: testProjectId, name: "Mi remera" } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ project: { id: testProjectId, name: "Actualizada" } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          project: {
            id: testProjectId,
            product_ref: "tee-classic",
            variant: { size: "L", catalogProductId: "4", color: "#0486D7" },
          },
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const project = {
      name: "Mi remera",
      productRef: "tee-classic",
      productCategory: "textil",
      variant: { size: "L", catalogProductId: "4", color: "#0486D7" },
      canvas: { products: {} },
      production: {},
    };

    await expect(listDesignProjects()).resolves.toEqual([{ id: testProjectId, name: "Mi remera" }]);
    await expect(saveDesignProject(project)).resolves.toMatchObject({ id: testProjectId });
    await expect(saveDesignProject({ ...project, id: testProjectId, name: "Actualizada" }))
      .resolves.toMatchObject({ name: "Actualizada" });
    await expect(getDesignProject(testProjectId)).resolves.toMatchObject({
      product_ref: "tee-classic",
      variant: { size: "L", catalogProductId: "4" },
    });

    expect(fetchMock.mock.calls[0][0]).toMatch(/\/api\/projects$/);
    expect(fetchMock.mock.calls[1][0]).toMatch(/\/api\/projects$/);
    expect(fetchMock.mock.calls[1][1].method).toBe("POST");
    expect(fetchMock.mock.calls[2][0]).toMatch(new RegExp(`/api/projects/${testProjectId}$`));
    expect(fetchMock.mock.calls[2][1].method).toBe("PUT");
    expect(fetchMock.mock.calls[3][0]).toMatch(new RegExp(`/api/projects/${testProjectId}$`));
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).draftId).toBe(testProjectId);
  });

  it("sends private-image multipart data and preserves project query parameters on same-origin URLs", async () => {
    vi.stubEnv("VITE_BACKEND_URL", "");
    localStorage.setItem("accessToken", accessTokenFor(testUserId));
    localStorage.setItem(`designerDraftProjectId:${testUserId}`, testProjectId);
    const file = new File(["synthetic image"], "mark.png", { type: "image/png" });
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 201, json: async () => ({ asset: { path: "private/key.png" } }) })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ assets: [] }) });
    vi.stubGlobal("fetch", fetchMock);

    await expect(uploadPrivateDesignAsset(file)).resolves.toEqual({ path: "private/key.png" });
    await expect(listPrivateDesignAssets()).resolves.toEqual([]);

    expect(fetchMock.mock.calls[0][0]).toBe("/api/private-assets");
    expect(fetchMock.mock.calls[0][1].method).toBe("POST");
    expect(fetchMock.mock.calls[0][1].body).toBeInstanceOf(FormData);
    expect(fetchMock.mock.calls[0][1].body.get("image")).toBe(file);
    expect(fetchMock.mock.calls[0][1].body.get("projectId")).toBe(testProjectId);
    expect(fetchMock.mock.calls[0][1].headers).not.toHaveProperty("Content-Type");
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toMatch(/^Bearer /);
    expect(fetchMock.mock.calls[1][0]).toBe("/api/private-assets?scope=all");
  });

  it("lists all private files without creating or changing the current draft project id", async () => {
    vi.stubEnv("VITE_BACKEND_URL", "");
    localStorage.setItem("accessToken", accessTokenFor(testUserId));
    const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ assets: [] }) }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(listPrivateDesignAssets()).resolves.toEqual([]);

    expect(fetchMock.mock.calls[0][0]).toBe("/api/private-assets?scope=all");
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toMatch(/^Bearer /);
    expect(localStorage.getItem(`designerDraftProjectId:${testUserId}`)).toBeNull();
  });
});

describe("design library API", () => {
  it("filters the authenticated library and updates a favorite", async () => {
    localStorage.setItem("accessToken", accessTokenFor(testUserId));
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ assets: [{ id: "design-1" }] }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ favorite: true }) });
    vi.stubGlobal("fetch", fetchMock);

    await expect(listDesignLibraryAssets({ category: "cristianos", subcategory: "Salmos", search: "esperanza", favoritesOnly: true }))
      .resolves.toEqual([{ id: "design-1" }]);
    await expect(setDesignLibraryFavorite("design-1", true)).resolves.toEqual({ favorite: true });

    expect(fetchMock.mock.calls[0][0]).toBe("http://localhost:8787/api/design-library?category=cristianos&subcategory=Salmos&search=esperanza&favorites=true");
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toMatch(/^Bearer /);
    expect(fetchMock.mock.calls[1][0]).toBe("http://localhost:8787/api/design-library/design-1");
    expect(fetchMock.mock.calls[1][1].method).toBe("PUT");
    expect(fetchMock.mock.calls[1][1].body).toBe(JSON.stringify({ favorite: true }));
  });

  it("uploads a classified private design without overriding multipart headers", async () => {
    localStorage.setItem("accessToken", accessTokenFor(testUserId));
    const file = new File(["synthetic image"], "jesus.png", { type: "image/png" });
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ asset: { id: "design-1" } }) });
    vi.stubGlobal("fetch", fetchMock);

    await expect(uploadDesignLibraryAsset(file, {
      category: "cristianos", subcategory: "Jesús y Cristo", tags: ["dtf"], licenseStatus: "own", provenance: "Archivo propio",
    })).resolves.toEqual({ id: "design-1" });

    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:8787/api/design-library");
    expect(options.method).toBe("POST");
    expect(options.headers.Authorization).toMatch(/^Bearer /);
    expect(options.headers).not.toHaveProperty("Content-Type");
    expect(options.body.get("image")).toBe(file);
    expect(options.body.get("category")).toBe("cristianos");
    expect(options.body.get("subcategory")).toBe("Jesús y Cristo");
    expect(options.body.get("tags")).toBe("dtf");
    expect(options.body.get("licenseStatus")).toBe("own");
  });
});

describe("product model catalog API", () => {
  it("requests draft visibility only when explicitly requested", async () => {
    vi.stubEnv("VITE_BACKEND_URL", "http://127.0.0.1:8787");
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ models: [] }) }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(listProductModels()).resolves.toEqual([]);
    await expect(listProductModels({ includeDrafts: true })).resolves.toEqual([]);

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "http://127.0.0.1:8787/api/products/models",
      "http://127.0.0.1:8787/api/products/models?includeDrafts=true",
    ]);
  });

  it("keeps inactive drafts and verified models out of the operational list", () => {
    const models = [
      { id: "draft", active: 0, catalog_status: "draft" },
      { id: "verified", active: 0, catalog_status: "verified" },
      { id: "enabled", active: 1, catalog_status: "production_enabled" },
      { id: "inconsistent", active: 1, catalog_status: "draft" },
      { id: "unknown", active: 0, catalog_status: "unknown" },
    ];

    expect(splitProductModelsByCatalogStatus(models)).toEqual({
      operational: [models[2]],
      informational: [models[0], models[1]],
    });
  });

  it("leaves the editor without API models when the catalog contains only drafts", () => {
    const result = splitProductModelsByCatalogStatus([
      { id: "tee-classic", active: 0, catalog_status: "draft" },
      { id: "mug-standard", active: 0, catalog_status: "verified" },
    ]);

    expect(result.operational).toEqual([]);
    expect(result.informational).toHaveLength(2);
  });
});
