import { describe, expect, it, vi } from "vitest";
import {
  bindImageTransforms,
  captureOriginalImageScale,
  constrainImageToCanvas,
} from "./imageTransformUtils.js";

function makeImage(overrides = {}) {
  return {
    type: "Image",
    left: 10,
    top: 10,
    width: 40,
    height: 20,
    scaleX: 1,
    scaleY: 1,
    set: vi.fn(function set(values) { Object.assign(this, values); }),
    setCoords: vi.fn(),
    getBoundingRect() {
      return {
        left: this.left,
        top: this.top,
        width: this.width * this.scaleX,
        height: this.height * this.scaleY,
      };
    },
    ...overrides,
  };
}

describe("image transforms", () => {
  it("keeps the image inside the canvas and scales both axes proportionally", () => {
    const image = makeImage({ left: -12, top: 4, scaleX: 3, scaleY: 3 });
    const changed = constrainImageToCanvas({ width: 100, height: 80 }, image);

    expect(changed).toBe(true);
    expect(image.scaleX).toBeCloseTo(2.5);
    expect(image.scaleY).toBeCloseTo(2.5);
    expect(image.left).toBe(0);
    expect(image.top).toBeGreaterThanOrEqual(0);
    expect(image.left + image.width * image.scaleX).toBeLessThanOrEqual(100);
  });

  it("captures the placed size and locks ratio toggling while an image is selected", () => {
    const image = makeImage({ scaleX: 0.4, scaleY: 0.4 });
    captureOriginalImageScale(image);
    expect(image).toMatchObject({ originalScaleX: 0.4, originalScaleY: 0.4 });

    const listeners = new Map();
    const canvas = {
      uniScaleKey: "shiftKey",
      getObjects: () => [image],
      on: vi.fn((name, callback) => listeners.set(name, callback)),
      off: vi.fn(),
    };
    const unbind = bindImageTransforms(canvas);
    listeners.get("selection:created")({ selected: [image] });
    expect(canvas.uniScaleKey).toBe(null);
    listeners.get("selection:updated")({ selected: [{ type: "textbox" }] });
    expect(canvas.uniScaleKey).toBe("shiftKey");
    unbind();
    expect(canvas.off).toHaveBeenCalled();
  });
});
