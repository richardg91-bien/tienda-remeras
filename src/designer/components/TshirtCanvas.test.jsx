// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import TshirtCanvas from "./TshirtCanvas.jsx";

const { canvasContext } = vi.hoisted(() => ({ canvasContext: {} }));

vi.mock("../hooks/useCanvas.jsx", () => ({
  useCanvas: () => canvasContext,
}));

vi.mock("../hooks/useTshirtCanvas.jsx", () => ({
  useTshirtCanvas: () => ({ canvasRef: { current: null }, tshirtColor: "#ffffff" }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete canvasContext.frontCanvas;
  delete canvasContext.backCanvas;
});

describe("TshirtCanvas print guides", () => {
  const props = {
    view: "front",
    model: {
      id: "tee-classic",
      category: "textil",
      variant_schema: { sizes: ["M", "L"] },
    },
    surface: { id: "front", label: "Frente", widthMm: 300, heightMm: 400, physicalDimensionsVerified: true },
  };

  it("scales a catalog canvas to the measured flat card dimensions", () => {
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback) {
        this.callback = callback;
      }
      observe(element) {
        if (element.classList.contains("flat-surface-card")) {
          Object.defineProperty(element, "clientWidth", { configurable: true, value: 344 });
          Object.defineProperty(element, "clientHeight", { configurable: true, value: 600 });
          const heading = element.querySelector(".flat-surface-heading");
          heading.getBoundingClientRect = () => ({ height: 32 });
        } else if (element.getAttribute("aria-label") === "Guías de impresión") {
          element.getBoundingClientRect = () => ({ height: 90 });
        }
        this.callback();
      }
      disconnect() {}
    });

    const { container } = render(
      <div className="flat-surface-card">
        <button className="flat-surface-heading">Frente</button>
        <TshirtCanvas {...props} layoutMode="flat" />
      </div>,
    );
    const canvas = container.querySelector("canvas");
    expect(Number.parseFloat(canvas.parentElement.parentElement.style.width)).toBeCloseTo(328, 5);
    expect(Number.parseFloat(canvas.parentElement.parentElement.style.height)).toBeCloseTo(364.444, 3);
  });

  it("selects and adjusts a guide per size, and hides or shows it independently of Fabric", () => {
    const { container } = render(<TshirtCanvas {...props} />);
    const canvas = container.querySelector("canvas");
    const zoneSelect = screen.getByRole("combobox", { name: "Zona de estampado" });
    const sizeSelect = screen.getByRole("combobox", { name: "Talle de referencia de la guía" });
    const widthInput = screen.getByRole("spinbutton", { name: "Ancho de la guía en cm" });
    const visibleGuide = () => container.querySelector('svg[aria-hidden="true"]');

    expect([...zoneSelect.options].map((option) => option.textContent)).toEqual([
      "Frente completo", "Pecho frontal", "Pecho izquierdo", "Diseño principal · talle M",
    ]);
    expect(visibleGuide()?.querySelectorAll("g")).toHaveLength(4);
    expect(widthInput.value).toBe("30.48");
    expect(screen.getByRole("spinbutton", { name: "Alto de la guía en cm" }).value).toBe("35.56");
    expect(screen.getByText(/Vista centrada para comparar tamaño/)).toBeTruthy();
    expect(screen.getByText("No son medidas de fabricación verificadas.")).toBeTruthy();
    expect(screen.getByLabelText("Referencia visual de áreas").textContent).toContain("Superficie completa de la prenda");
    expect(screen.getByLabelText("Referencia visual de áreas").textContent).toContain("Zona de estampado");
    expect(visibleGuide()?.querySelector("rect")?.getAttribute("fill")).toBe("rgba(163,214,53,0.24)");
    expect(canvas?.parentElement?.querySelector("svg[aria-hidden='true']")).toBe(visibleGuide());

    fireEvent.change(zoneSelect, { target: { value: "front-chest" } });
    fireEvent.change(widthInput, { target: { value: "25" } });
    expect(widthInput.value).toBe("25");

    const unitSelect = screen.getByRole("combobox", { name: "Unidad de medida" });
    fireEvent.change(unitSelect, { target: { value: "mm" } });
    expect(screen.getByRole("spinbutton", { name: "Ancho de la guía en mm" }).value).toBe("250");
    expect(screen.getByLabelText("Dimensiones físicas de la superficie imprimible").textContent)
      .toContain("300 × 400 mm");
    fireEvent.change(unitSelect, { target: { value: "cm" } });

    fireEvent.change(sizeSelect, { target: { value: "L" } });
    expect(widthInput.value).toBe("30.48");
    fireEvent.change(widthInput, { target: { value: "24" } });
    fireEvent.change(sizeSelect, { target: { value: "M" } });
    expect(widthInput.value).toBe("25");
    fireEvent.change(sizeSelect, { target: { value: "L" } });
    expect(widthInput.value).toBe("24");

    fireEvent.click(screen.getByRole("checkbox", { name: "Mostrar guías" }));
    expect(visibleGuide()).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Mostrar guías" }));
    expect(visibleGuide()?.querySelectorAll("g")).toHaveLength(4);
    expect(widthInput.value).toBe("24");
  });

  it("only displays guides for the selected real model and keeps child tables separate", () => {
    const { container, rerender } = render(<TshirtCanvas {...props} />);
    const guideSvg = () => container.querySelector('svg[aria-hidden="true"]');
    expect(guideSvg()?.textContent).not.toContain("10 × 5 cm");
    rerender(<TshirtCanvas {...props} model={{ id: "cap-standard", name: "Gorra", category: "accesorios" }} surface={{ id: "front-panel", label: "Panel frontal", widthMm: 120, heightMm: 60, physicalDimensionsVerified: true }} />);
    expect(guideSvg()?.querySelectorAll("g")).toHaveLength(1);
    expect(screen.getByRole("spinbutton", { name: "Ancho de la guía en cm" }).value).toBe("10.16");
    expect(screen.getByRole("spinbutton", { name: "Alto de la guía en cm" }).value).toBe("4.445");
    fireEvent.change(screen.getByRole("combobox", { name: "Tipo de gorra para guía DTF" }), {
      target: { value: "trucker" },
    });
    expect(guideSvg()?.querySelectorAll("g")).toHaveLength(2);
    expect(screen.getByRole("status").textContent).toMatch(/recomendaciones contradictorias/i);

    rerender(<TshirtCanvas {...props} model={{ id: "tee-infantil", name: "Remera infantil", category: "textil" }} />);
    const tableSelect = screen.getByRole("combobox", { name: "Tabla de medidas infantiles" });
    const ageSelect = screen.getByRole("combobox", { name: "Talle o rango de edad" });
    expect(ageSelect.options).toHaveLength(5);
    expect(screen.getByRole("table", { name: "Ancho y alto de referencia por edad" })).toBeTruthy();
    expect(guideSvg()?.querySelectorAll("g")).toHaveLength(2);

    fireEvent.change(tableSelect, { target: { value: "recommended-prints" } });
    expect(screen.getByRole("table", { name: "Tamaños previos por edad, pendientes de validación" })).toBeTruthy();
    expect(ageSelect.options).toHaveLength(4);
    const zoneSelect = screen.getByRole("combobox", { name: "Zona de estampado" });
    expect(zoneSelect.options).toHaveLength(3);
    fireEvent.change(ageSelect, { target: { value: "age-7-11" } });
    fireEvent.change(zoneSelect, { target: { value: "infant-print-age-7-11" } });
    expect(screen.getByRole("spinbutton", { name: "Ancho de la guía en cm" }).value).toBe("19");
    expect(screen.getByRole("spinbutton", { name: "Alto de la guía en cm" }).value).toBe("25");
  });

  it("does not show physical guide measurements when the catalog has no dimensions", () => {
    render(
      <TshirtCanvas
        {...props}
        surface={{ id: "front", label: "Frente" }}
      />,
    );

    expect(screen.getByRole("combobox", { name: "Zona de estampado" })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: "Unidad de medida" })).toBeTruthy();
    expect(screen.getAllByRole("status").map((status) => status.textContent).join(" "))
      .toMatch(/no informa dimensiones físicas/i);
    expect(screen.getAllByRole("status").map((status) => status.textContent).join(" "))
      .toMatch(/recomendación informativa/i);
    expect(screen.queryByRole("checkbox", { name: "Mostrar guías" })).toBeNull();
  });

  it("shows recommendations without overlay or positioning controls when dimensions are not explicitly verified", () => {
    const { container } = render(
      <TshirtCanvas {...props} surface={{ id: "front", label: "Frente", widthMm: 300, heightMm: 400 }} />,
    );

    expect(screen.getByRole("combobox", { name: "Zona de estampado" })).toBeTruthy();
    expect(screen.getByRole("spinbutton", { name: "Ancho de la guía en cm" })).toBeTruthy();
    expect(container.querySelector('svg[aria-hidden="true"]')).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Mostrar guías" })).toBeNull();
    expect(screen.getByRole("button", { name: "Centrar diseño seleccionado" }).disabled).toBe(true);
    expect(screen.queryByRole("button", { name: "Ajustar diseño a la zona" })).toBeNull();
  });

  it("records UV DTF product measurements as project settings without projecting them", () => {
    const onGuideSettingsChange = vi.fn();
    const { container } = render(
      <TshirtCanvas
        view="front"
        model={{ id: "mug-standard", name: "Taza estándar" }}
        surface={{ id: "front", label: "Frente" }}
        guideSettings={{
          "mug-standard:front": {
            measurementUnit: "cm",
            surfaceMeasurements: { circumferenceMm: 236.982, excludedZones: "Asa" },
          },
        }}
        onGuideSettingsChange={onGuideSettingsChange}
      />,
    );

    expect(screen.getByRole("combobox", { name: "Zona de estampado" }).options[0].textContent)
      .toBe("Diseño para taza");
    expect(container.querySelector('svg[aria-hidden="true"]')).toBeNull();
    fireEvent.click(screen.getByText("Registrar datos físicos del producto"));
    expect(screen.getByRole("spinbutton", { name: "Circunferencia (cm)" }).value).toBe("23.6982");
    expect(screen.getByRole("textbox", { name: "Zonas excluidas del estampado" }).value).toBe("Asa");
    fireEvent.change(screen.getByRole("spinbutton", { name: "Altura útil (cm)" }), {
      target: { value: "10.16" },
    });
    expect(onGuideSettingsChange).toHaveBeenCalledWith(
      "mug-standard:front",
      expect.objectContaining({
        surfaceMeasurements: expect.objectContaining({ printableHeightMm: 101.6 }),
      }),
    );
    expect(container.querySelector('svg[aria-hidden="true"]')).toBeNull();
  });

  it("fits a selected design uniformly into the guide and fires the existing canvas change event", () => {
    const object = {
      type: "image",
      width: 200,
      height: 100,
      scaleX: 1,
      scaleY: 1,
      left: 50,
      top: 60,
      set(values) { Object.assign(this, values); },
      setCoords() {},
      setPositionByOrigin(point) {
        this.left = point.x - this.width * this.scaleX / 2;
        this.top = point.y - this.height * this.scaleY / 2;
      },
      getBoundingRect() {
        return { left: this.left, top: this.top, width: this.width * this.scaleX, height: this.height * this.scaleY };
      },
    };
    const fire = vi.fn();
    canvasContext.frontCanvas = {
      width: 810,
      height: 810,
      getActiveObject: () => object,
      requestRenderAll: vi.fn(),
      fire,
    };

    render(<TshirtCanvas {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Ajustar diseño a la zona" }));

    expect(object.scaleX).toBeCloseTo(object.scaleY, 10);
    expect(object.scaleX).toBeGreaterThan(1);
    expect(object.left).toBeGreaterThanOrEqual(0);
    expect(object.top).toBeGreaterThanOrEqual(0);
    expect(fire).toHaveBeenCalledWith("object:modified", { target: object });
  });

  it("shows the provisional aluminum status and configurable reference guides without calibrated dimensions", () => {
    const { container } = render(
      <TshirtCanvas
        view="front"
        model={{ id: "aluminum-rect-20x30-provisional", provisional: true }}
        surface={{
          id: "face",
          label: "Cara frontal",
          physicalDimensionsVerified: false,
          designAspectRatio: 2 / 3,
        }}
      />,
    );

    expect(screen.getByText(/PROVISIONAL — MEDIDAS Y GEOMETRÍA PENDIENTES/)).toBeTruthy();
    expect(screen.getByLabelText("Sangrado orientativo (mm)")).toBeTruthy();
    expect(screen.getByLabelText("Margen seguro orientativo (mm)")).toBeTruthy();
    expect(screen.getByLabelText("Guías orientativas, no verificadas")).toBeTruthy();
    expect(screen.queryByLabelText("Dimensiones físicas de la superficie imprimible")).toBeNull();
    expect(container.querySelector("canvas").width / container.querySelector("canvas").height)
      .toBeCloseTo(2 / 3, 2);
  });

  it("keeps the declared plate surface visual-only and labels its circular preview as unverified", () => {
    const { container } = render(
      <TshirtCanvas
        view="front"
        model={{ id: "plate-standard", name: "Plato estándar — PROVISIONAL", provisional: true, provisionalProductKind: "plate" }}
        surface={{
          id: "top",
          label: "Cara superior",
          shape: "circle",
          designAspectRatio: 1,
          physicalDimensionsVerified: false,
          geometryVerified: false,
        }}
      />,
    );

    expect(screen.getByRole("status", { name: "Estado provisional del producto" }).textContent)
      .toMatch(/no confirma el contorno de corte ni una salida circular de producción/i);
    expect(screen.queryByLabelText("Dimensiones físicas de la superficie imprimible")).toBeNull();
    const canvas = container.querySelector("canvas");
    expect(canvas.width).toBe(canvas.height);
    expect(container.querySelector('[data-testid="printable-surface-frame"]').style.borderRadius).toBe("50%");
  });

  it("renders square and rectangular plate references with distinct shapes without physical dimensions", () => {
    const { container, rerender } = render(
      <TshirtCanvas
        view="front"
        model={{ id: "plate-square-standard", provisional: true, provisionalProductKind: "plate" }}
        surface={{ id: "top", label: "Cara superior", shape: "square", designAspectRatio: 1, physicalDimensionsVerified: false }}
      />,
    );
    expect(container.querySelector("canvas").width).toBe(container.querySelector("canvas").height);
    expect(container.querySelector('[data-testid="printable-surface-frame"]').style.borderRadius).toBe("12px");

    rerender(
      <TshirtCanvas
        view="front"
        model={{ id: "plate-rectangular-standard", provisional: true, provisionalProductKind: "plate" }}
        surface={{ id: "top", label: "Cara superior", shape: "rectangle", designAspectRatio: 3 / 2, physicalDimensionsVerified: false }}
      />,
    );
    expect(container.querySelector("canvas").width / container.querySelector("canvas").height).toBeCloseTo(1.5, 2);

    rerender(
      <TshirtCanvas
        view="front"
        model={{ id: "plate-special-standard", provisional: true, provisionalProductKind: "plate" }}
        surface={{ id: "top", label: "Cara superior", shape: "special", designAspectRatio: 1.2, physicalDimensionsVerified: false }}
      />,
    );
    expect(container.querySelector('[data-testid="printable-surface-frame"]').style.clipPath).toContain("polygon");
  });
});
