// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import DesignLibrary from "./DesignLibrary.jsx";
import { listDesignLibraryAssets, setDesignLibraryFavorite, uploadDesignLibraryAsset } from "../utils/designerApi.js";

const { canvas, insertDesignAsset } = vi.hoisted(() => ({
  canvas: { width: 420, height: 480 },
  insertDesignAsset: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("react-redux", () => ({ useSelector: (selector) => selector({ designer: { selectedView: "front" } }) }));
vi.mock("../hooks/useCanvas.jsx", () => ({ useCanvas: () => ({ frontCanvas: canvas, backCanvas: null }) }));
vi.mock("../utils/designerApi.js", () => ({
  listDesignLibraryAssets: vi.fn().mockResolvedValue([]),
  setDesignLibraryFavorite: vi.fn().mockResolvedValue({ favorite: true }),
  uploadDesignLibraryAsset: vi.fn().mockResolvedValue({}),
}));
vi.mock("../utils/insertDesignAsset.js", () => ({ insertDesignAsset }));
vi.mock("./AssetLibrary.jsx", () => ({
  default: ({ initialCategory, initialScope, initialView }) => (
    <div data-testid="embedded-vintage-gallery">
      {initialCategory}:{initialScope}:{initialView}
    </div>
  ),
}));

beforeEach(() => {
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: vi.fn(() => "blob:design-library-test"),
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: vi.fn(),
  });
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

describe("DesignLibrary", () => {
  it("shows the requested category tree and filters by subcategory and favorites", async () => {
    listDesignLibraryAssets.mockResolvedValueOnce([]);
    render(<DesignLibrary />);
    expect(screen.getByRole("heading", { name: "Biblioteca Central de Diseños" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Anime y Manga" }));
    expect(await screen.findByRole("button", { name: "Kawaii" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Kawaii" }));
    fireEvent.click(screen.getByRole("button", { name: /Favoritos/ }));
    await waitFor(() => expect(listDesignLibraryAssets).toHaveBeenLastCalledWith({ category: "anime-manga", subcategory: "Kawaii", search: "", favoritesOnly: true }));
  });

  it("shows Vintage Comic immediately after choosing the Vintage y Retro subcategory", async () => {
    listDesignLibraryAssets.mockResolvedValue([]);
    render(<DesignLibrary />);

    fireEvent.click(screen.getByRole("button", { name: "Vintage y Retro" }));
    expect(await screen.findByRole("button", { name: "Vintage Comic" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Vintage Comic" }));

    expect(screen.getByTestId("embedded-vintage-gallery").textContent).toBe("vintage-comic:vintage:grid");
    fireEvent.click(screen.getByRole("button", { name: "Volver a las subcategorías de Vintage y Retro" }));
    expect(screen.queryByTestId("embedded-vintage-gallery")).toBeNull();
    expect(screen.getByRole("button", { name: "Vintage Comic" })).toBeTruthy();
  });

  it("keeps the image collection in a dedicated vertically scrollable region", async () => {
    listDesignLibraryAssets.mockResolvedValue([]);
    render(<DesignLibrary />);

    const grid = await screen.findByTestId("design-library-grid");
    expect(grid.className).toContain("min-h-0");
    expect(grid.className).toContain("flex-1");
    expect(grid.className).toContain("overflow-y-auto");
    expect(grid.className).toContain("overscroll-contain");
  });

  it("previews and classifies a multiple-file import, including DTF tags and per-file results", async () => {
    localStorage.setItem("accessToken", "local-test-token");
    listDesignLibraryAssets.mockResolvedValue([]);
    render(<DesignLibrary />);
    fireEvent.click(screen.getByRole("button", { name: /Importar imágenes/ }));
    const first = new File(["first"], "jesus.png", { type: "image/png" });
    const second = new File(["second"], "cruz.webp", { type: "image/webp" });
    const input = document.getElementById("design-library-import-input");
    fireEvent.change(input, { target: { files: [first, second] } });

    const dialog = await screen.findByRole("dialog", { name: "Importar imágenes" });
    fireEvent.change(within(dialog).getAllByRole("combobox")[0], { target: { value: "cristianos" } });
    fireEvent.change(within(dialog).getAllByRole("combobox")[1], { target: { value: "Jesús y Cristo" } });
    fireEvent.change(within(dialog).getByPlaceholderText("remera, ilustración"), { target: { value: "remera, fe" } });
    fireEvent.click(within(dialog).getByLabelText("Apto para DTF"));
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirmar importación" }));

    await waitFor(() => expect(uploadDesignLibraryAsset).toHaveBeenCalledTimes(2));
    expect(uploadDesignLibraryAsset).toHaveBeenCalledWith(first, expect.objectContaining({ category: "cristianos", subcategory: "Jesús y Cristo", tags: ["remera", "fe", "dtf"] }));
    expect(within(dialog).getAllByText("Importado")).toHaveLength(2);
  });

  it("persists favorites and inserts a selected private design through the existing canvas helper", async () => {
    localStorage.setItem("accessToken", "local-test-token");
    listDesignLibraryAssets.mockResolvedValue([{ id: "design-1", object_key: "owner/library/design-1.png", name: "Jesús", format: "png", category: "cristianos", subcategory: "Jesús y Cristo", tags: [], license_status: "own", favorite: 0, url: "signed-url" }]);
    render(<DesignLibrary manualSync={vi.fn()} activeCanvasOverride={canvas} />);
    fireEvent.click(await screen.findByRole("button", { name: "Agregar a favoritos: Jesús" }));
    await waitFor(() => expect(setDesignLibraryFavorite).toHaveBeenCalledWith("design-1", true));
    fireEvent.click(screen.getByRole("button", { name: "Vista previa: Jesús" }));
    fireEvent.click(screen.getByRole("button", { name: "Usar diseño" }));
    await waitFor(() => expect(insertDesignAsset).toHaveBeenCalledWith(expect.objectContaining({
      asset: expect.objectContaining({ id: "design-1", path: "owner/library/design-1.png" }),
      target: canvas,
      privateAsset: true,
    })));
  });

  it("filters by license and format and inserts authorized selected designs", async () => {
    listDesignLibraryAssets.mockResolvedValue([
      { id: "own", object_key: "owner/library/own.png", name: "Propio", format: "png", category: "cristianos", subcategory: "Jesús y Cristo", tags: [], license_status: "own", favorite: 0, url: "own-url" },
      { id: "commercial", object_key: "owner/library/commercial.webp", name: "Comercial", format: "webp", category: "animales", subcategory: "Perros", tags: [], license_status: "commercial_authorized", favorite: 0, url: "commercial-url" },
      { id: "pending", object_key: "owner/library/pending.svg", name: "Pendiente", format: "svg", category: "arte-diseno", subcategory: "Ilustraciones", tags: [], license_status: "pending", favorite: 0, url: "pending-url" },
    ]);
    render(<DesignLibrary manualSync={vi.fn()} activeCanvasOverride={canvas} />);

    await screen.findByRole("img", { name: "Propio" });
    fireEvent.change(screen.getByRole("combobox", { name: "Filtrar por licencia" }), { target: { value: "commercial_authorized" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Filtrar por formato" }), { target: { value: "webp" } });
    expect(screen.getByRole("img", { name: "Comercial" })).toBeTruthy();
    expect(screen.queryByRole("img", { name: "Propio" })).toBeNull();

    fireEvent.click(screen.getByRole("checkbox", { name: "Seleccionar Comercial" }));
    fireEvent.click(screen.getByRole("button", { name: "Usar seleccionados" }));
    await waitFor(() => expect(insertDesignAsset).toHaveBeenCalledWith(expect.objectContaining({
      asset: expect.objectContaining({ id: "commercial", path: "owner/library/commercial.webp" }),
      privateAsset: true,
    })));
  });

  it("blocks inspiration, pending and restricted resources from the use action", async () => {
    listDesignLibraryAssets.mockResolvedValue([
      { id: "inspiration", object_key: "owner/library/inspiration.png", name: "Inspiración", format: "png", category: "animales", subcategory: "Perros", tags: [], license_status: "inspiration", favorite: 0, url: "inspiration-url" },
      { id: "pending", object_key: "owner/library/pending.png", name: "Pendiente", format: "png", category: "animales", subcategory: "Perros", tags: [], license_status: "pending", favorite: 0, url: "pending-url" },
      { id: "restricted", object_key: "owner/library/restricted.png", name: "Restringido", format: "png", category: "animales", subcategory: "Perros", tags: [], license_status: "restricted", favorite: 0, url: "restricted-url" },
    ]);
    render(<DesignLibrary manualSync={vi.fn()} activeCanvasOverride={canvas} />);

    await screen.findByRole("img", { name: "Inspiración" });
    for (const name of ["Inspiración", "Pendiente", "Restringido"]) {
      fireEvent.click(screen.getByRole("button", { name: `Vista previa: ${name}` }));
      expect(screen.getByRole("button", { name: "Usar diseño" }).disabled).toBe(true);
      fireEvent.click(screen.getByRole("button", { name: "Cerrar vista previa" }));
    }
    expect(insertDesignAsset).not.toHaveBeenCalled();
  });
});
