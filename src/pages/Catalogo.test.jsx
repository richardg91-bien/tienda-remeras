// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Catalogo from "./Catalogo.jsx";
import { listProductModels } from "../designer/utils/designerApi.js";

vi.mock("../designer/utils/designerApi.js", () => ({
  listProductModels: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("hierarchical designer catalog", () => {
  it("navigates from category to subcategory and opens a verified print surface", async () => {
    listProductModels.mockResolvedValue([
      {
        id: "mug-standard",
        name: "Taza clásica",
        category: "sublimacion",
        print_surfaces: [{ id: "wrap", label: "Área envolvente", widthMm: 200, heightMm: 90 }],
      },
    ]);
    render(<MemoryRouter><Catalogo /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Tazas, 4 subcategorías" }));
    fireEvent.click(await screen.findByRole("button", { name: /Clásicas/ }));

    expect(await screen.findByRole("heading", { name: "Taza clásica" })).toBeTruthy();
    expect(screen.getByText("Superficie 2D disponible")).toBeTruthy();
    expect(screen.getByText("Vista 3D pendiente")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Abrir diseñador 2D/ }).getAttribute("href"))
      .toBe("/disenar?productRef=mug-standard");
  });

  it("shows a real pending state when a subcategory has no verified model", async () => {
    listProductModels.mockResolvedValue([]);
    render(<MemoryRouter><Catalogo /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Gorras, 4 subcategorías" }));
    fireEvent.click(await screen.findByRole("button", { name: /Trucker/ }));

    await waitFor(() => {
      expect(screen.getByText(/Esta subcategoría está lista para recibir modelos reales/)).toBeTruthy();
    });
    expect(screen.queryByRole("link", { name: /Abrir diseñador 2D/ })).toBeNull();
  });

  it("keeps models with an unknown product variant visible without guessing a subcategory", async () => {
    listProductModels.mockResolvedValue([
      { id: "plate-standard", name: "Plato estándar", category: "sublimacion", print_surfaces: [] },
    ]);
    render(<MemoryRouter><Catalogo /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Platos, 3 subcategorías" }));

    expect(await screen.findByRole("heading", { name: /sin subcategoría verificada/ })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Plato estándar" })).toBeTruthy();
    expect(screen.getByText("Edición 2D pendiente")).toBeTruthy();
  });
});
