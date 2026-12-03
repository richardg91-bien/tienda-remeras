// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import PatternEditor from "./PatternEditor.jsx";

vi.mock("./PatternPieceCanvas.jsx", () => ({
  default: ({ piece, active, onSelect, viewportHeight }) => (
    <button type="button" aria-pressed={active} data-viewport-height={viewportHeight} onClick={() => onSelect(piece.id)}>
      {piece.label}
    </button>
  ),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("PatternEditor", () => {
  it("shows all six pieces and allows piece selection and unit changes", () => {
    const onActivePieceChange = vi.fn();
    const onUnitChange = vi.fn();
    render(
      <PatternEditor
        activePieceId="front"
        onActivePieceChange={onActivePieceChange}
        onCanvasReady={vi.fn()}
        fabricColor="#ffffff"
        unit="cm"
        onUnitChange={onUnitChange}
        zoom={1}
        onZoomChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("heading", { name: /Sewing Pattern · borrador no verificado/ })).toBeTruthy();
    expect(screen.queryByText(/No hay medidas reales ni geometría de confección verificadas/)).toBeNull();

    for (const pieceName of [
      "Frente",
      "Espalda",
      "Manga izquierda",
      "Manga derecha",
      "Cuello",
      "Etiqueta interior",
    ]) {
      expect(screen.getByRole("button", { name: pieceName })).toBeTruthy();
    }

    fireEvent.click(screen.getByRole("button", { name: "Manga derecha" }));
    expect(onActivePieceChange).toHaveBeenCalledWith("sleeve-right");

    fireEvent.change(screen.getByRole("combobox", { name: "Unidad del patrón" }), {
      target: { value: "cm" },
    });
    expect(onUnitChange).toHaveBeenCalledWith("cm");
    expect(screen.getByRole("combobox", { name: "Unidad del patrón" }).options).toHaveLength(2);
    expect(screen.queryByText(/No hay medidas reales ni geometría de confección verificadas/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Información técnica" }));
    expect(screen.getByText(/No hay medidas reales ni geometría de confección verificadas/)).toBeTruthy();
  });

  it("fits all pieces to their canvases and allows manual zoom", () => {
    const onZoomChange = vi.fn();
    render(
      <PatternEditor
        activePieceId="front"
        onActivePieceChange={vi.fn()}
        onCanvasReady={vi.fn()}
        fabricColor="#fff"
        unit="mm"
        onUnitChange={vi.fn()}
        zoom={1.2}
        onZoomChange={onZoomChange}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Ajustar las piezas completas a sus lienzos" }));
    expect(onZoomChange).toHaveBeenCalledWith(1);
    fireEvent.change(screen.getByRole("slider", { name: "Zoom del patrón" }), { target: { value: "1.35" } });
    expect(onZoomChange).toHaveBeenCalledWith(1.35);
  });

  it("keeps pattern controls together above the scrollable piece grid", () => {
    const { container } = render(
      <PatternEditor
        activePieceId="front"
        onActivePieceChange={vi.fn()}
        onCanvasReady={vi.fn()}
        fabricColor="#ffffff"
        unit="mm"
        onUnitChange={vi.fn()}
        zoom={1}
        onZoomChange={vi.fn()}
      />,
    );
    const toolbar = screen.getByTestId("pattern-controls-toolbar");
    const grid = screen.getByTestId("pattern-piece-grid");

    expect(toolbar.contains(screen.getByRole("slider", { name: "Zoom del patrón" }))).toBe(true);
    expect(toolbar.contains(screen.getByRole("button", { name: "Ajustar las piezas completas a sus lienzos" }))).toBe(true);
    expect(toolbar.nextElementSibling).toBe(grid);
    expect(container.querySelectorAll("[data-testid='pattern-controls-toolbar']")).toHaveLength(1);
  });

  it("chooses one, two, or three columns from the measured panel width", () => {
    const observers = [];
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback) {
        this.callback = callback;
        observers.push(this);
      }
      observe(target) {
        this.target = target;
        this.callback([{ target, contentRect: { width: 320, height: 400 } }]);
      }
      disconnect() {}
    });

    const { container } = render(
      <PatternEditor
        activePieceId="front"
        onActivePieceChange={vi.fn()}
        onCanvasReady={vi.fn()}
        fabricColor="#ffffff"
        unit="mm"
        onUnitChange={vi.fn()}
        zoom={1}
        onZoomChange={vi.fn()}
      />,
    );
    const grid = container.querySelector('[data-testid="pattern-piece-grid"]');
    expect(grid.style.gridTemplateColumns).toBe("repeat(1, minmax(0, 1fr))");
    expect(screen.getByRole("button", { name: "Frente" }).dataset.viewportHeight).toBe("312");

    act(() => {
      observers[0].callback([{ target: grid, contentRect: { width: 648, height: 300 } }]);
    });
    expect(grid.style.gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))");
    expect(screen.getByRole("button", { name: "Frente" }).dataset.viewportHeight).toBe("234");

    act(() => {
      observers[0].callback([{ target: grid, contentRect: { width: 976, height: 500 } }]);
    });
    expect(grid.style.gridTemplateColumns).toBe("repeat(3, minmax(0, 1fr))");
  });
});
