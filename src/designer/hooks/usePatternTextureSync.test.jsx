// @vitest-environment jsdom

import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { getCanvasTexture } = vi.hoisted(() => ({ getCanvasTexture: vi.fn() }));

vi.mock("../utils/canvasSyncManager.js", () => ({
  canvasSyncManager: { getCanvasTexture },
}));
vi.mock("../utils/patternTextureUtils.js", () => ({
  clipPatternTexture: vi.fn(async (texture) => texture),
}));

import { usePatternTextureSync } from "./usePatternTextureSync.jsx";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

function makeCanvas() {
  const listeners = new Map();
  return {
    on: vi.fn((event, callback) => listeners.set(event, callback)),
    off: vi.fn((event) => listeners.delete(event)),
    emit: (event) => listeners.get(event)?.(),
  };
}

describe("usePatternTextureSync", () => {
  it("synchronizes each independent piece and refreshes only the edited texture", async () => {
    vi.useFakeTimers();
    const front = makeCanvas();
    const sleeve = makeCanvas();
    const neckband = makeCanvas();
    getCanvasTexture
      .mockResolvedValueOnce("front-initial")
      .mockResolvedValueOnce("sleeve-initial")
      .mockResolvedValueOnce("sleeve-edited");

    const canvases = { front, "sleeve-left": sleeve, neckband };
    const { result } = renderHook(() => usePatternTextureSync(canvases));
    await act(async () => {});
    expect(result.current.pieceTextures).toEqual({
      front: "front-initial",
      "sleeve-left": "sleeve-initial",
    });
    expect(neckband.on).not.toHaveBeenCalled();

    await act(async () => {
      sleeve.emit("object:modified");
      await vi.advanceTimersByTimeAsync(80);
    });
    expect(result.current.pieceTextures).toEqual({
      front: "front-initial",
      "sleeve-left": "sleeve-edited",
    });
  });

  it("keeps front, back, and both sleeve textures independent", async () => {
    vi.useFakeTimers();
    const canvases = {
      front: makeCanvas(),
      back: makeCanvas(),
      "sleeve-left": makeCanvas(),
      "sleeve-right": makeCanvas(),
    };
    getCanvasTexture
      .mockResolvedValueOnce("front")
      .mockResolvedValueOnce("back")
      .mockResolvedValueOnce("left-sleeve")
      .mockResolvedValueOnce("right-sleeve")
      .mockResolvedValueOnce("back-updated");

    const { result } = renderHook(() => usePatternTextureSync(canvases));
    await act(async () => {});
    expect(result.current.pieceTextures).toEqual({
      front: "front",
      back: "back",
      "sleeve-left": "left-sleeve",
      "sleeve-right": "right-sleeve",
    });

    await act(async () => {
      canvases.back.emit("object:modified");
      await vi.advanceTimersByTimeAsync(80);
    });
    expect(result.current.pieceTextures).toEqual({
      front: "front",
      back: "back-updated",
      "sleeve-left": "left-sleeve",
      "sleeve-right": "right-sleeve",
    });
  });
});
