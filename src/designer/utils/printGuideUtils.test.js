import { describe, expect, it } from "vitest";
import {
  ADULT_SHIRT_SIZE_RECOMMENDATIONS,
  INFANT_SHIRT_SIZE_RECOMMENDATIONS,
  PRINT_GUIDE_PROFILES,
  PRINT_GUIDE_SOURCE,
  getPrintGuideFamily,
  getPrintGuideRecommendations,
  getPrintGuideRect,
  getPrintGuidesForSurface,
  normalizePrintGuideSettingsToMillimeters,
} from "./printGuideUtils.js";
import { formatLength, millimetersToCanvasPixels } from "./surfaceUtils.js";

describe("metric print guide data", () => {
  it("stores adult and infant size ranges in millimeters without collapsing them", () => {
    expect(ADULT_SHIRT_SIZE_RECOMMENDATIONS[0]).toMatchObject({
      id: "S", widthRangeMm: [228.6, 241.3], heightRangeMm: [304.8, 304.8],
    });
    expect(ADULT_SHIRT_SIZE_RECOMMENDATIONS.find(({ id }) => id === "4XL")).toMatchObject({
      widthRangeMm: [304.8, 330.2], heightRangeMm: [330.2, 355.6],
    });
    expect(INFANT_SHIRT_SIZE_RECOMMENDATIONS[0]).toMatchObject({
      id: "XS", widthRangeMm: [190.5, 190.5], heightRangeMm: [254, 254],
    });
    expect(INFANT_SHIRT_SIZE_RECOMMENDATIONS.find(({ id }) => id === "L").widthRangeMm)
      .toEqual([203.2, 215.9]);
  });

  it("contains DTF locations and exact millimeter conversions", () => {
    const zones = PRINT_GUIDE_PROFILES.shirt.zones;
    expect(zones.map(({ id }) => id)).toEqual([
      "front-full", "front-chest", "left-chest", "short-sleeve", "long-sleeve",
      "wrist", "side", "upper-back", "back-neck",
    ]);
    expect(zones[0]).toMatchObject({ widthMm: 304.8, heightMm: 355.6, technology: "DTF" });
    expect(zones[3]).toMatchObject({ widthMm: 88.9, heightMm: 88.9 });
    expect(PRINT_GUIDE_PROFILES.sportsPants.zones.find(({ id }) => id === "pants-full-leg"))
      .toMatchObject({ widthMm: 101.6, heightMm: 508 });
  });

  it("preserves cap conflicts with explicit source provenance", () => {
    const trucker = PRINT_GUIDE_PROFILES.cap.zones.filter(({ capStyle }) => capStyle === "trucker");
    expect(trucker.map(({ widthMm, heightMm }) => [widthMm, heightMm]))
      .toEqual([[88.9, 38.1], [158.75, 63.5]]);
    expect(trucker.every(({ status }) => status === "conflicting-reference")).toBe(true);
    expect(trucker.map(({ source }) => source)).toEqual([PRINT_GUIDE_SOURCE.generalUrl, PRINT_GUIDE_SOURCE.capUrl]);
    expect(PRINT_GUIDE_PROFILES.cap.zones.find(({ capStyle }) => capStyle === "bucket"))
      .toMatchObject({ status: "conflicting-reference" });
    expect(PRINT_GUIDE_PROFILES.sleeveless.zones[0].status).toBe("requires-validation");
    const capModel = { id: "cap-standard", name: "Gorra" };
    const truckerGuides = getPrintGuidesForSurface(capModel, {
      id: "front-panel", label: "Panel frontal", widthMm: 120, heightMm: 60, physicalDimensionsVerified: true,
    }, { capStyle: "trucker" });
    expect(truckerGuides.map(({ id }) => id)).toEqual(["cap-trucker-general", "cap-trucker-specific"]);
  });

  it("separates UV DTF formats and wraps from textile DTF", () => {
    expect(PRINT_GUIDE_PROFILES.uvDtf.technology).toBe("UV DTF");
    expect(PRINT_GUIDE_PROFILES.uvDtf.wraps.map(({ widthMm, heightMm }) => [widthMm, heightMm]))
      .toEqual([[236.982, 101.6], [236.982, 127]]);
    expect(PRINT_GUIDE_PROFILES.shirt.technology).toBe("DTF");
    expect(getPrintGuideFamily({ id: "mug-standard", name: "Taza estándar" })).toBe("uvDtf");
  });

  it("only projects guides onto existing verified compatible surfaces", () => {
    const shirt = { id: "tee-classic", category: "textil" };
    expect(getPrintGuidesForSurface(shirt, { id: "front" })).toEqual([]);
    expect(getPrintGuidesForSurface(shirt, {
      id: "front", label: "Frente", widthMm: 300, heightMm: 400, physicalDimensionsVerified: true,
    }).map(({ id }) => id)).toEqual(["front-full", "front-chest", "left-chest", "shirt-size-m"]);
    expect(getPrintGuidesForSurface(shirt, {
      id: "back", widthMm: 300, heightMm: 400, physicalDimensionsVerified: true,
    }).map(({ id }) => id)).toEqual(["upper-back", "back-neck"]);

    const mug = { id: "mug-standard", name: "Taza estándar" };
    expect(getPrintGuidesForSurface(mug, {
      id: "front", widthMm: 220, heightMm: 90, physicalDimensionsVerified: true,
    }).map(({ id }) => id)).toEqual(["uv-mug"]);
    expect(getPrintGuidesForSurface(mug, {
      id: "wrap", widthMm: 237, heightMm: 101.6,
    })).toEqual([]);
    expect(getPrintGuidesForSurface(mug, {
      id: "wrap", widthMm: 237, heightMm: 101.6,
      wrapDimensionsVerified: true,
      wrapApplication: "tumbler",
      physicalDimensionsVerified: true,
      circumferenceVerified: true,
      printableHeightVerified: true,
      circumferenceMm: 237,
      printableHeightMm: 101.6,
    }).map(({ id }) => id)).toEqual(["uv-wrap-16oz"]);
  });

  it("keeps recommendations informational when dimensions are absent or unverified", () => {
    const shirt = { id: "tee-classic", category: "textil" };
    const surface = { id: "front", label: "Frente", widthMm: 300, heightMm: 400 };
    expect(getPrintGuideRecommendations(shirt, surface, { size: "M" }).map(({ id }) => id))
      .toContain("front-full");
    expect(getPrintGuidesForSurface(shirt, surface, { size: "M" })).toEqual([]);
    expect(getPrintGuidesForSurface(shirt, {
      ...surface, physicalDimensionsVerified: true,
    }, { size: "M" }).length).toBeGreaterThan(0);
  });

  it("requires verified circumference and usable height before offering a complete wrap overlay", () => {
    const tumbler = { id: "tumbler-16oz", name: "Vaso tumbler" };
    const base = {
      id: "wrap", label: "Envoltura", widthMm: 237, heightMm: 101.6,
      physicalDimensionsVerified: true, wrapDimensionsVerified: true,
      wrapApplication: "tumbler",
    };
    expect(getPrintGuideRecommendations(tumbler, base).map(({ id }) => id)).toEqual(["uv-wrap-16oz"]);
    expect(getPrintGuidesForSurface(tumbler, base)).toEqual([]);
    expect(getPrintGuidesForSurface(tumbler, {
      ...base, circumferenceVerified: true, printableHeightVerified: true,
      circumferenceMm: 237, printableHeightMm: 101.6,
    }).map(({ id }) => id)).toEqual(["uv-wrap-16oz"]);
  });

  it("normalizes legacy project dimensions into exact canonical millimeters", () => {
    const normalized = normalizePrintGuideSettingsToMillimeters({
      "tee-classic:front": {
        unit: "in",
        measurementUnit: "in",
        selectedGuideId: "front-full",
        guideDimensions: {
          legacyInches: { width: 12, height: 14 },
          legacyCentimeters: { widthCm: 30.48, heightCm: 35.56 },
          alreadyMetric: { widthMm: 304.8, heightMm: 355.6 },
        },
        surfaceMeasurements: {
          circumferenceIn: 9.33,
          printableHeightCm: 10.16,
          excludedZones: "Asa y borde",
        },
      },
    });
    expect(normalized["tee-classic:front"]).toMatchObject({
      measurementUnit: "cm", selectedGuideId: "front-full",
    });
    expect(normalized["tee-classic:front"].unit).toBeUndefined();
    expect(normalized["tee-classic:front"].guideDimensions).toEqual({
      legacyInches: { widthMm: 304.8, heightMm: 355.6 },
      legacyCentimeters: { widthMm: 304.8, heightMm: 355.6 },
      alreadyMetric: { widthMm: 304.8, heightMm: 355.6 },
    });
    expect(normalized["tee-classic:front"].surfaceMeasurements).toEqual({
      circumferenceMm: 236.982,
      printableHeightMm: 101.6,
      excludedZones: "Asa y borde",
    });
  });

  it("formats metric values to hundredths without discarding fractional millimeters", () => {
    expect(formatLength(101.6, "mm")).toBe("101.6");
    expect(formatLength(101.6, "cm")).toBe("10.16");
    expect(formatLength(44.45, "cm")).toBe("4.445");
    expect(formatLength(236.982, "cm")).toBe("23.6982");
    expect(millimetersToCanvasPixels(304.8, 304.8, 450)).toBe(450);
  });

  it("uses source recommendation dimensions for the visual guide rectangle", () => {
    const rect = getPrintGuideRect(
      PRINT_GUIDE_PROFILES.shirt.zones[0],
      { widthMm: 304.8, heightMm: 355.6 },
      { widthMm: 300, heightMm: 400 },
      { width: 450, height: 500 },
    );
    expect(rect).toMatchObject({ width: 457.2, height: 444.5, exceedsSurface: true });
  });
});
