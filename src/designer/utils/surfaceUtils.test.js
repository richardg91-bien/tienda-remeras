import { describe, expect, it } from "vitest";
import {
  adaptCanvasToSurface,
  convertLength,
  formatLength,
  getProductionSize,
  getPrintableSurfaceBounds,
  getProductSurfaces,
  getSurfaceCanvasSize,
  getSurfacePhysicalDimensions,
} from "./surfaceUtils.js";

describe("surfaceUtils", () => {
  it("converts physical lengths between millimeters, centimeters, and inches", () => {
    expect(convertLength(30, "cm", "mm")).toBe(300);
    expect(convertLength(300, "mm", "in")).toBeCloseTo(11.811);
    expect(convertLength(1, "in", "cm")).toBe(2.54);
    expect(formatLength(300, "cm")).toBe("30");
    expect(formatLength(101.6, "mm")).toBe("101.6");
    expect(() => convertLength(1, "yards", "mm")).toThrow(RangeError);
  });

  it("preserves catalog surface IDs without inventing physical dimensions", () => {
    const capSurface = { id: "front-panel", label: "Panel frontal", widthMm: 120, heightMm: 60 };
    expect(getProductSurfaces({ id: "cap-standard" })).toEqual([]);
    expect(getProductSurfaces({
      id: "cap-standard",
      print_surfaces: [{ id: "front-panel", label: "Panel frontal" }],
    })).toEqual([{ id: "front-panel", label: "Panel frontal" }]);
    expect(getProductSurfaces({
      id: "cap-standard",
      print_surfaces: [capSurface],
    })).toEqual([capSurface]);
    const fallbackSurfaces = getProductSurfaces({ id: "tee-classic" });
    expect(fallbackSurfaces).toEqual([
      { id: "front", label: "Frente" },
      { id: "back", label: "Espalda" },
    ]);
    expect(fallbackSurfaces.every((surface) => !getSurfacePhysicalDimensions(surface))).toBe(true);
  });

  it("fits each print surface into the editor while keeping its proportions", () => {
    expect(getSurfaceCanvasSize(
      { id: "wrap", widthMm: 200, heightMm: 90 },
      "mug-standard",
    )).toEqual({ width: 450, height: 203 });
    expect(getSurfaceCanvasSize(
      { id: "top", diameterMm: 180 },
      "plate-standard",
    )).toEqual({ width: 450, height: 450 });
    expect(getSurfaceCanvasSize({ id: "front-panel" }, "cap-standard"))
      .toMatchObject({ width: 450, height: 500 });
    const provisionalSurface = {
      id: "face",
      widthMm: 200,
      heightMm: 300,
      physicalDimensionsVerified: false,
      designAspectRatio: 2 / 3,
    };
    expect(getSurfaceCanvasSize(provisionalSurface, "aluminum-rect-20x30-provisional"))
      .toEqual({ width: 333, height: 500 });
    expect(getSurfacePhysicalDimensions(provisionalSurface)).toBeNull();
  });

  it("derives the printable plate bounds from the parametric 3D surface", () => {
    expect(getPrintableSurfaceBounds("circle", 500, 500)).toMatchObject({
      shape: "circle",
      width: 415.38461538461536,
      height: 415.38461538461536,
      x: 42.30769230769232,
      y: 42.30769230769232,
    });
    expect(getPrintableSurfaceBounds("square", 500, 500)).toMatchObject({
      shape: "square",
      width: 468,
      height: 468,
      x: 16,
      y: 16,
    });
    const rectangle = getPrintableSurfaceBounds("rectangle", 450, 300);
    expect(rectangle.shape).toBe("rectangle");
    expect(rectangle.width).toBeCloseTo(426.7741935483871);
    expect(rectangle.height).toBeCloseTo(277.14285714285717);
    expect(rectangle.x).toBeCloseTo(11.612903225806463);
    expect(rectangle.y).toBeCloseTo(11.428571428571416);
  });

  it("scales and centers artwork when adapting it to another surface", () => {
    const adapted = adaptCanvasToSurface(
      { objects: [{ left: 20, top: 10, scaleX: 0.5, scaleY: 2 }] },
      { width: 200, height: 100 },
      { width: 400, height: 400 },
    );

    expect(adapted.objects[0]).toMatchObject({
      left: 40,
      top: 120,
      scaleX: 1,
      scaleY: 4,
    });
  });

  it("derives production pixels only when physical dimensions and model DPI are provided", () => {
    expect(getProductionSize({}, { widthMm: 200, heightMm: 90 })).toBeNull();
    expect(getProductionSize(
      { production_template: { resolutionDpi: 300 } },
      { widthMm: 200, heightMm: 90 },
    )).toEqual({
      dpi: 300,
      format: "PNG",
      colorMode: "sRGB",
      widthPx: 2362,
      heightPx: 1063,
      width: 2362,
      height: 1063,
    });
    expect(getProductionSize(
      { provisional: true, production_template: { resolutionDpi: 300 } },
      { widthMm: 200, heightMm: 300 },
    )).toBeNull();
  });
});
