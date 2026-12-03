// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import designerReducer from "../store/designerSlice.js";
import DesignTools from "./DesignTools.jsx";

const { canvas, selectedText } = vi.hoisted(() => ({
  canvas: { width: 80, height: 34, add: vi.fn(), fire: vi.fn(), on: vi.fn(), off: vi.fn(), renderAll: vi.fn(), requestRenderAll: vi.fn(), setActiveObject: vi.fn() },
  selectedText: {
    type: "textbox", set: vi.fn(function set(...args) {
      if (typeof args[0] === "string") this[args[0]] = args[1];
      else Object.assign(this, args[0]);
    }), left: 0, top: 0, width: 20, height: 10,
    setCoords: vi.fn(),
    getBoundingRect() { return { left: this.left, top: this.top, width: this.width * (this.scaleX || 1), height: this.height * (this.scaleY || 1) }; },
  },
}));

vi.mock("../hooks/useCanvas.jsx", () => ({
  useCanvas: () => ({ activeCanvas: canvas, selectedObject: selectedText, setSelectedObject: vi.fn() }),
}));

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  vi.clearAllMocks();
});

function renderTools(manualSync = vi.fn()) {
  const store = configureStore({ reducer: { designer: designerReducer } });
  render(
    <Provider store={store}>
      <DesignTools
        activeCanvasOverride={canvas}
        activeCanvasKey="front"
        manualSync={manualSync}
        cartEnabled={false}
      />
    </Provider>,
  );
  return manualSync;
}

describe("DesignTools canvas persistence", () => {
  it("announces text edits as canvas modifications so persistence listeners save them", () => {
    const manualSync = renderTools();

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Texto guardable" } });

    expect(selectedText.set).toHaveBeenCalledWith("text", "Texto guardable");
    expect(canvas.fire).toHaveBeenCalledWith("object:modified", { target: selectedText });
    expect(manualSync).toHaveBeenCalledWith("front");
  });

  it("announces scale edits as canvas modifications", () => {
    renderTools();

    fireEvent.change(screen.getByRole("spinbutton", { name: "Escala del objeto en porcentaje" }), {
      target: { value: "150" },
    });

    expect(canvas.fire).toHaveBeenCalledWith("object:modified", { target: selectedText });
    expect(selectedText.set).toHaveBeenCalledWith({ scaleX: 1.5, scaleY: 1.5 });
  });

  it("provides proportional image size controls and restores the placed size", () => {
    selectedText.type = "image";
    selectedText.scaleX = 0.4;
    selectedText.scaleY = 0.4;
    selectedText.originalScaleX = 0.4;
    selectedText.originalScaleY = 0.4;
    try {
      renderTools();
      fireEvent.click(screen.getByRole("button", { name: "Agrandar imagen" }));
      expect(selectedText.set).toHaveBeenCalledWith({ scaleX: 0.44000000000000006, scaleY: 0.44000000000000006 });

      fireEvent.click(screen.getByRole("button", { name: "Achicar imagen" }));
      expect(selectedText.scaleX).toBeCloseTo(0.396);
      expect(selectedText.scaleY).toBeCloseTo(0.396);

      fireEvent.click(screen.getByRole("button", { name: "Agrandar imagen" }));
      fireEvent.click(screen.getByRole("button", { name: "Restaurar tamaño original" }));
      expect(selectedText.set).toHaveBeenLastCalledWith({ scaleX: 0.4, scaleY: 0.4 });
      expect(canvas.fire).toHaveBeenCalledWith("object:modified", { target: selectedText });
    } finally {
      selectedText.type = "textbox";
      delete selectedText.scaleX;
      delete selectedText.scaleY;
      delete selectedText.originalScaleX;
      delete selectedText.originalScaleY;
    }
  });

  it("keeps new text and shapes inside small pattern pieces", () => {
    renderTools();

    fireEvent.click(screen.getByRole("button", { name: /Agregar texto/ }));
    fireEvent.click(screen.getByRole("button", { name: /Agregar rectángulo/ }));

    const [text, rectangle] = canvas.add.mock.calls.map(([object]) => object);
    expect(text.width).toBeLessThanOrEqual(canvas.width);
    expect(text.fontSize).toBeLessThanOrEqual(canvas.height * 0.4);
    expect(rectangle.width).toBeLessThanOrEqual(canvas.width);
    expect(rectangle.height).toBeLessThanOrEqual(canvas.height);
    expect(rectangle.left).toBeGreaterThanOrEqual(0);
    expect(rectangle.top).toBeGreaterThanOrEqual(0);
  });
});
