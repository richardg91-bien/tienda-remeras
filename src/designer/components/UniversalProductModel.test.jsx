// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import UniversalProductModel from "./UniversalProductModel.jsx";

afterEach(cleanup);

describe("products without a verified 3D asset", () => {
  it.each([
    { id: "mug-standard", name: "Taza estándar" },
    { id: "glass-standard", name: "Vaso estándar" },
  ])("reports that the real preview and print template are missing for $name", (model) => {
    render(<UniversalProductModel model={model} />);

    expect(screen.getByRole("status").textContent).toContain(model.name);
    expect(screen.getByRole("status").textContent).toContain("Vista 3D de referencia no disponible");
    expect(screen.getByRole("status").textContent).toContain("Falta un modelo 3D propio y un mapeo de textura verificado");
    expect(screen.getByRole("status").textContent).toContain("superficies informadas por el catálogo");
    expect(screen.getByRole("status").textContent).toContain("no está preparado para producción");
  });
});
