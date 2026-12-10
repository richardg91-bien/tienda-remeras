import { describe, expect, it } from "vitest";
import { getPlateShape, getProductPreviewKind } from "../utils/productModelPreviewUtils.js";

describe("product model preview metadata", () => {
  it("selects the real cap GLB and plate geometry by model identity", () => {
    expect(getProductPreviewKind({ id: "cap-standard", name: "Gorra de béisbol" })).toBe("cap");
    expect(getProductPreviewKind({ id: "plate-standard", name: "Plato estándar" })).toBe("plate");
    expect(getProductPreviewKind({ id: "tee-classic", name: "Remera clásica" })).toBeNull();
  });

  it("distinguishes plate shapes without inferring physical dimensions", () => {
    expect(getPlateShape({ id: "plate-standard", geometryShape: "circle" })).toBe("circle");
    expect(getPlateShape({ id: "plate-square-standard", geometryShape: "square" })).toBe("square");
    expect(getPlateShape({ id: "plate-rectangular-standard", geometryShape: "rectangle" })).toBe("rectangle");
    expect(getPlateShape({ id: "plate-special-standard", geometryShape: "special" })).toBe("special");
  });
});
