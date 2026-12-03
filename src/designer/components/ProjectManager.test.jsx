// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ProjectManager from "./ProjectManager.jsx";
import designerReducer, {
  setSelectedCatalogProductId,
  setSelectedSize,
  setSelectedSurfaceId,
} from "../store/designerSlice.js";

const { getDesignProject, listDesignProjects, saveDesignProject } = vi.hoisted(() => ({
  getDesignProject: vi.fn(),
  listDesignProjects: vi.fn(),
  saveDesignProject: vi.fn(),
}));

vi.mock("../utils/designerApi.js", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, getDesignProject, listDesignProjects, saveDesignProject };
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

beforeEach(() => {
  localStorage.setItem("accessToken", "test-session");
  listDesignProjects.mockResolvedValue([]);
  saveDesignProject.mockResolvedValue({ id: "project-1", name: "Remera" });
});

function renderManager(props = {}) {
  const store = configureStore({ reducer: { designer: designerReducer } });
  store.dispatch(setSelectedSurfaceId("front"));
  store.dispatch(setSelectedCatalogProductId("catalog-tee-1"));
  store.dispatch(setSelectedSize("L"));
  const model = {
    id: "tee-classic",
    category: "textil",
    print_surfaces: [
      { id: "front", label: "Frente", widthMm: 300, heightMm: 400 },
      { id: "back", label: "Espalda", widthMm: 300, heightMm: 400 },
    ],
    production_template: { resolutionDpi: 300 },
  };
  const view = render(
    <Provider store={store}>
      <ProjectManager
        frontCanvas={{ width: 600, height: 800, toJSON: () => ({ version: "7.4.0", objects: [{ text: "FRENTE" }] }) }}
        backCanvas={{ width: 600, height: 800, toJSON: () => ({ version: "7.4.0", objects: [{ text: "ESPALDA" }] }) }}
        tshirtColor="#0486D7"
        productModels={[model]}
        productModel={model}
        {...props}
      />
    </Provider>,
  );
  return { ...view, store };
}

describe("ProjectManager flat surface persistence", () => {
  it("saves front and back designs plus the selected catalog variant", async () => {
    renderManager();
    await waitFor(() => expect(listDesignProjects).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Guardar proyecto" }));

    await waitFor(() => expect(saveDesignProject).toHaveBeenCalledTimes(1));
    const saved = saveDesignProject.mock.calls[0][0];
    expect(saved.variant).toMatchObject({
      catalogProductId: "catalog-tee-1",
      size: "L",
      color: "#0486D7",
    });
    expect(saved.canvas.products["tee-classic"].surfaces).toMatchObject({
      front: { objects: [{ text: "FRENTE" }] },
      back: { objects: [{ text: "ESPALDA" }] },
    });
  });

  it("persists every pattern-piece canvas and the versioned garment configuration", async () => {
    const bodyCanvas = {
      width: 540,
      height: 745,
      toJSON: () => ({ version: "7.4.0", objects: [{
        type: "textbox", text: "PATRÓN", left: 123.5, top: 234.25, scaleX: 1.4, scaleY: 0.8, angle: 27,
      }] }),
    };
    const sleeveCanvas = {
      width: 380,
      height: 330,
      toJSON: () => ({ version: "7.4.0", objects: [{ text: "MANGA" }] }),
    };
    renderManager({
      patternCanvases: { front: bodyCanvas, "sleeve-left": sleeveCanvas },
      garmentDesignerConfig: {
        unit: "cm",
        viewMode: "3d",
        selectedPieceId: "sleeve-left",
        fabricFinish: "sports",
        zoom: 1.25,
        editorLayer: "pattern",
      },
      printGuideSettings: {
        "tee-classic:front": {
          selectedGuideId: "front-full",
          measurementUnit: "mm",
          guideDimensions: { "tee-classic:front::M:front-full": { widthMm: 304.8, heightMm: 355.6 } },
          surfaceMeasurements: {
            circumferenceMm: 236.982,
            printableHeightMm: 101.6,
            printableSurfaces: { wrap: true },
            excludedZones: "Asa y costura",
          },
        },
      },
    });
    await waitFor(() => expect(listDesignProjects).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Guardar proyecto" }));

    await waitFor(() => expect(saveDesignProject).toHaveBeenCalledTimes(1));
    const saved = saveDesignProject.mock.calls[0][0];
    expect(saved.canvas.products["tee-classic"].surfaces).not.toHaveProperty("pattern-front");
    expect(saved.canvas.garmentDesigner).toMatchObject({
      patternId: "tee-knit-basic-draft-v1",
      unit: "cm",
      viewMode: "3d",
      selectedPieceId: "sleeve-left",
      fabricFinish: "sports",
      zoom: 1.25,
      editorLayer: "pattern",
    });
    expect(saved.canvas.garmentDesigner.pieces).toHaveLength(6);
    expect(saved.canvas.garmentDesigner.pieces.find(({ id }) => id === "front")).toMatchObject({
      id: "front",
      widthMm: 540,
      heightMm: 745,
      seamAllowanceMm: 10,
      canvas: {
        objects: [{
          type: "textbox", text: "PATRÓN", left: 123.5, top: 234.25, scaleX: 1.4, scaleY: 0.8, angle: 27,
        }],
        width: 540,
        height: 745,
      },
    });
    expect(saved.canvas.garmentDesigner.pieces.find(({ id }) => id === "sleeve-left")).toMatchObject({
      id: "sleeve-left",
      widthMm: 380,
      heightMm: 330,
      seamAllowanceMm: 10,
      canvas: { objects: [{ text: "MANGA" }], width: 380, height: 330 },
    });
    expect(saved.canvas.printGuideSettings).toMatchObject({
      "tee-classic:front": {
        selectedGuideId: "front-full",
        measurementUnit: "mm",
        surfaceMeasurements: {
          circumferenceMm: 236.982,
          printableHeightMm: 101.6,
          printableSurfaces: { wrap: true },
          excludedZones: "Asa y costura",
        },
      },
    });
  });

  it("restores each stored surface into its own local canvas slot", async () => {
    listDesignProjects.mockResolvedValue([{ id: "project-1", name: "Remera guardada" }]);
    getDesignProject.mockResolvedValue({
      id: "project-1",
      name: "Remera guardada",
      productRef: "tee-classic",
      variant: { surfaceId: "back", size: "L", catalogProductId: "catalog-tee-1", color: "#0486D7" },
      canvas: {
        products: {
          "tee-classic": {
            surfaces: {
              front: { objects: [{ text: "FRENTE RECUPERADO" }] },
              back: { objects: [{ text: "ESPALDA RECUPERADA" }] },
            },
          },
        },
      },
    });
    const { store } = renderManager();
    fireEvent.click(await screen.findByRole("button", { name: "Remera guardada" }));

    await waitFor(() => expect(getDesignProject).toHaveBeenCalledWith("project-1"));
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem("neon-stitch-designer:tee-classic:front")))
        .toEqual([{ text: "FRENTE RECUPERADO" }]);
      expect(JSON.parse(localStorage.getItem("neon-stitch-designer:tee-classic:back")))
        .toEqual([{ text: "ESPALDA RECUPERADA" }]);
    });
    expect(store.getState().designer).toMatchObject({
      selectedSurfaceId: "back",
      selectedSize: "L",
      selectedCatalogProductId: "catalog-tee-1",
      tshirtColor: "#0486D7",
    });
  });

  it("restores pattern-piece JSON and saved editor settings", async () => {
    listDesignProjects.mockResolvedValue([{ id: "project-pattern", name: "Patrón M" }]);
    getDesignProject.mockResolvedValue({
      id: "project-pattern",
      name: "Patrón M",
      productRef: "tee-classic",
      variant: { surfaceId: "front" },
      canvas: {
        products: {
          "tee-classic": {
            surfaces: {
              "pattern-sleeve-right": {
                width: 380,
                height: 330,
                objects: [{ text: "MANGA" }],
              },
            },
          },
        },
        garmentDesigner: {
          patternId: "tee-knit-basic-draft-v1",
          unit: "in",
          viewMode: "pattern",
          selectedPieceId: "sleeve-right",
          fabricFinish: "cotton",
          pieces: [{
            id: "sleeve-right",
            widthMm: 380,
            heightMm: 330,
            canvas: { version: "7.4.0", width: 380, height: 330, objects: [{ text: "MANGA" }] },
          }],
        },
        printGuideSettings: {
          "tee-classic:front": {
            unit: "in",
            selectedGuideId: "front-full",
            measurementUnit: "in",
            guideDimensions: { "legacy-guide": { width: 12, height: 14 } },
            surfaceMeasurements: { circumference: 9.33, printableHeight: 4 },
          },
        },
      },
    });
    const onGarmentDesignerLoad = vi.fn();
    const onPrintGuideLoad = vi.fn();
    renderManager({ onGarmentDesignerLoad, onPrintGuideLoad });
    fireEvent.click(await screen.findByRole("button", { name: "Patrón M" }));

    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem("neon-stitch-designer:tee-classic:pattern-sleeve-right")))
        .toEqual([{ text: "MANGA" }]);
    });
    expect(onGarmentDesignerLoad).toHaveBeenCalledWith(
      expect.objectContaining({ unit: "in", selectedPieceId: "sleeve-right" }),
    );
    expect(onPrintGuideLoad).toHaveBeenCalledWith({
      "tee-classic:front": {
        selectedGuideId: "front-full",
        measurementUnit: "cm",
        guideDimensions: { "legacy-guide": { widthMm: 304.8, heightMm: 355.6 } },
        surfaceMeasurements: { circumferenceMm: 236.982, printableHeightMm: 101.6 },
      },
    });
  });

  it("restores pattern-only projects when no catalog surfaces were saved", async () => {
    listDesignProjects.mockResolvedValue([{ id: "pattern-only", name: "Solo patrón" }]);
    const transformedObject = {
      type: "textbox", text: "MANGA", left: 81.25, top: 117.5, scaleX: 1.3, scaleY: 0.7, angle: -18,
    };
    getDesignProject.mockResolvedValue({
      id: "pattern-only",
      name: "Solo patrón",
      productRef: "tee-classic",
      variant: { surfaceId: "front" },
      canvas: {
        products: {},
        garmentDesigner: {
          patternId: "tee-knit-basic-draft-v1",
          selectedPieceId: "sleeve-left",
          pieces: [{
            id: "sleeve-left",
            canvas: { version: "7.4.0", width: 380, height: 330, objects: [transformedObject] },
          }],
        },
      },
    });
    renderManager();
    fireEvent.click(await screen.findByRole("button", { name: "Solo patrón" }));

    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem("neon-stitch-designer:tee-classic:pattern-sleeve-left")))
        .toEqual([transformedObject]);
    });
  });

  it("saves provisional aluminum projects locally without production sizes and restores them", async () => {
    const model = {
      id: "aluminum-rect-20x30-provisional",
      name: "Placa rectangular 20 × 30 cm — PROVISIONAL",
      category: "placas-aluminio",
      provisional: true,
      productionEnabled: false,
      print_surfaces: [{
        id: "face",
        label: "Cara frontal",
        widthMm: 200,
        heightMm: 300,
        physicalDimensionsVerified: false,
        designAspectRatio: 2 / 3,
      }],
      production_template: { resolutionDpi: 300 },
    };
    const canvas = {
      width: 333,
      height: 500,
      toJSON: () => ({ version: "7.4.0", objects: [{ text: "PRUEBA", privateAssetPath: "projects/p1/image.png", src: "https://private.invalid/image.png" }] }),
    };
    renderManager({ productModel: model, productModels: [model], frontCanvas: canvas, backCanvas: null });

    fireEvent.click(screen.getByRole("button", { name: "Guardar proyecto" }));
    const projectButton = await screen.findByRole("button", { name: "Mi diseño" });
    const storedProjects = JSON.parse(localStorage.getItem("anathel:provisional-aluminum-projects:v1"));
    expect(storedProjects).toHaveLength(1);
    expect(storedProjects[0].id).toMatch(/^local:/);
    expect(storedProjects[0].production.products).toEqual({});
    expect(storedProjects[0].canvas.surfaces.face.objects[0]).toMatchObject({
      privateAssetPath: "projects/p1/image.png",
      src: "private-asset:projects/p1/image.png",
    });
    expect(saveDesignProject).not.toHaveBeenCalled();

    fireEvent.click(projectButton);
    await waitFor(() => expect(getDesignProject).not.toHaveBeenCalled());
    expect(JSON.parse(localStorage.getItem("neon-stitch-designer:aluminum-rect-20x30-provisional:face")))
      .toMatchObject([{ text: "PRUEBA", privateAssetPath: "projects/p1/image.png" }]);
    expect(screen.getByText(/exportación de producción está deshabilitada/i)).toBeTruthy();
  });

  it("keeps the declared plate surface visual-only and saves its project locally", async () => {
    const model = {
      id: "plate-standard",
      name: "Plato estándar — PROVISIONAL",
      category: "sublimacion",
      provisional: true,
      productionEnabled: false,
      provisionalProductKind: "plate",
      print_surfaces: [{
        id: "top",
        label: "Cara superior",
        diameterMm: 180,
        designAspectRatio: 1,
        physicalDimensionsVerified: false,
        geometryVerified: false,
      }],
      production_template: { resolutionDpi: 300 },
    };
    const canvas = {
      width: 500,
      height: 500,
      toJSON: () => ({ version: "7.4.0", objects: [{
        text: "PLATO",
        privateAssetPath: "projects/plate/image.png",
        src: "https://private.invalid/image.png",
      }] }),
    };
    renderManager({ productModel: model, productModels: [model], frontCanvas: canvas, backCanvas: null });

    fireEvent.click(screen.getByRole("button", { name: "Guardar proyecto" }));
    const projectButton = await screen.findByRole("button", { name: "Mi diseño" });
    const key = "anathel:provisional-product-projects:plate-standard:v1";
    const savedProjects = JSON.parse(localStorage.getItem(key));
    expect(savedProjects).toHaveLength(1);
    expect(savedProjects[0].production.products).toEqual({});
    expect(savedProjects[0].canvas.surfaces.top.objects[0]).toMatchObject({
      privateAssetPath: "projects/plate/image.png",
      src: "private-asset:projects/plate/image.png",
    });
    expect(saveDesignProject).not.toHaveBeenCalled();

    fireEvent.click(projectButton);
    await waitFor(() => {
      expect(JSON.parse(localStorage.getItem("neon-stitch-designer:plate-standard:top")))
        .toEqual([{
          text: "PLATO",
          privateAssetPath: "projects/plate/image.png",
          src: "private-asset:projects/plate/image.png",
        }]);
    });
    expect(getDesignProject).not.toHaveBeenCalled();
  });
});
