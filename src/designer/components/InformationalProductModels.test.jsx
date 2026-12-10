// @vitest-environment jsdom

import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import InformationalProductModels from "./InformationalProductModels.jsx";

afterEach(cleanup);

describe("informational product models", () => {
  it("shows drafts in their own section without offering dimensions or production surfaces", () => {
    render(<InformationalProductModels models={[
      { id: "mug-standard", name: "Taza estándar", active: 0, catalog_status: "draft", print_surfaces: [], production_template: {} },
    ]} />);

    expect(screen.getByText(/Taza estándar · sin superficies físicas verificadas/)).toBeTruthy();
    expect(screen.getByRole("region", { name: "Modelos borrador" })).toBeTruthy();
    expect(screen.getByText("Borradores (1)")).toBeTruthy();
    expect(screen.getByText(/sin superficies físicas verificadas/)).toBeTruthy();
    expect(screen.getByText(/no habilitan acciones de fabricación/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText(/cm/)).toBeNull();
  });

  it("shows only explicitly verified measurements in centimeters for inactive verified models", () => {
    render(<InformationalProductModels models={[
      { id: "mug-standard", name: "Taza estándar", active: 0, catalog_status: "verified", print_surfaces: [
        { id: "wrap", label: "Área envolvente", widthMm: 200, heightMm: 90, physicalDimensionsVerified: true },
        { id: "unverified", label: "Borrador auxiliar", widthMm: 800, heightMm: 700, physicalDimensionsVerified: false },
      ] },
    ]} />);

    expect(screen.getByRole("region", { name: "Modelos con dimensiones verificadas" })).toBeTruthy();
    expect(screen.getByText(/Taza estándar · inactivo para producción/)).toBeTruthy();
    expect(screen.getByText("Área envolvente: 20 × 9 cm")).toBeTruthy();
    expect(screen.queryByText(/Borrador auxiliar/)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("renders nothing when no informational models exist", () => {
    const { container } = render(<InformationalProductModels models={[]} />);
    expect(container.firstChild).toBeNull();
  });

  it("shows enabled models in a separate section", () => {
    render(<InformationalProductModels models={[]} operationalModels={[
      { id: "tee-classic", name: "Remera clásica", active: 1, catalog_status: "production_enabled" },
      { id: "not-enabled", name: "Inconsistente", active: 0, catalog_status: "production_enabled" },
    ]} />);

    expect(screen.getByRole("region", { name: "Modelos habilitados para producción" })).toBeTruthy();
    expect(screen.getByText("Habilitados para producción (1)")).toBeTruthy();
    expect(screen.getByText("Remera clásica · Habilitado para producción")).toBeTruthy();
    expect(screen.queryByText("Inconsistente · Habilitado para producción")).toBeNull();
  });
});
