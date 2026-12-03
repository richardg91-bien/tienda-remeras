// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { clipPatternTexture } from "./patternTextureUtils.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("clipPatternTexture", () => {
  it("clips a high-resolution canvas texture to the piece cut outline", async () => {
    class TestPath {
      constructor(path) {
        this.path = path;
      }
    }
    class TestImage {
      width = 1080;
      height = 1440;
      src = "";
      decode = vi.fn().mockResolvedValue(undefined);
    }
    const context = {
      save: vi.fn(),
      scale: vi.fn(),
      clip: vi.fn(),
      drawImage: vi.fn(),
      restore: vi.fn(),
    };
    const output = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => context),
      toDataURL: vi.fn(() => "data:image/png;base64,clipped"),
    };
    vi.stubGlobal("Path2D", TestPath);
    vi.stubGlobal("Image", TestImage);
    vi.spyOn(document, "createElement").mockReturnValue(output);

    await expect(clipPatternTexture("data:image/png;base64,source", 540, 720, "M 0 0 L 10 0 Z"))
      .resolves.toBe("data:image/png;base64,clipped");
    expect(context.scale).toHaveBeenCalledWith(2, 2);
    expect(context.clip).toHaveBeenCalledWith(expect.objectContaining({
      path: "M 0 0 L 10 0 Z",
    }));
    expect(context.drawImage).toHaveBeenCalledWith(expect.any(TestImage), 0, 0, 540, 720);
    expect(output).toMatchObject({ width: 1080, height: 1440 });
  });
});
