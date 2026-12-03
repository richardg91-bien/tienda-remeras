import { describe, expect, it } from "vitest";
import {
  DESIGNER_CATALOG,
  DESIGNER_FAMILIES,
  getDesignerFamily,
  getCatalogModelLocation,
  getModelsForCatalogCategory,
  getModelsForCatalogSubcategory,
  getUnclassifiedCategoryModels,
} from "./designerCatalog.js";

describe("designer catalog taxonomy", () => {
  it("defines the requested category and subcategory navigation", () => {
    expect(DESIGNER_CATALOG.map(({ label }) => label)).toEqual([
      "Indumentaria",
      "Gorras",
      "Tazas",
      "Platos",
      "Sublimación sobre aluminio",
      "Vasos y botellas",
    ]);
    expect(DESIGNER_CATALOG.flatMap(({ subcategories }) => subcategories.map(({ label }) => label)))
      .toEqual([
        "Remeras adultas", "Remeras infantiles", "Buzos", "Hoodies",
        "Visera curva", "Visera plana", "Trucker", "Deportivas",
        "Clásicas", "Mágicas", "De colores", "Grandes",
        "Llanos", "Decorativos", "Sublimables",
        "Placas rectangulares", "Placas cuadradas", "Placas circulares", "Placas de formas especiales",
        "Vasos", "Botellas", "Coolers",
      ]);
  });

  it("places only known API model variants into specific subcategories", () => {
    const models = [
      { id: "tee-classic", category: "textil" },
      { id: "mug-standard", category: "sublimacion" },
      { id: "plate-standard", category: "sublimacion" },
      { id: "bottle-standard", category: "sublimacion" },
      { id: "hoodie-unknown", name: "Hoodie adulto", category: "textil" },
    ];

    expect(getModelsForCatalogCategory(models, "indumentaria").map(({ id }) => id))
      .toEqual(["tee-classic", "hoodie-unknown"]);
    expect(getModelsForCatalogSubcategory(models, "tazas", "clasicas").map(({ id }) => id))
      .toEqual(["mug-standard"]);
    expect(getModelsForCatalogSubcategory(models, "vasos-botellas", "botellas").map(({ id }) => id))
      .toEqual(["bottle-standard"]);
    expect(getUnclassifiedCategoryModels(models, "platos").map(({ id }) => id))
      .toEqual(["plate-standard"]);
  });

  it("classifies editor families without inferring aluminum geometry from generic sublimation", () => {
    expect(getDesignerFamily({ id: "tee-classic", category: "textil" }))
      .toBe(DESIGNER_FAMILIES.GARMENT);
    expect(getDesignerFamily({ id: "mug-standard", category: "sublimacion" }))
      .toBe(DESIGNER_FAMILIES.CURVED_PRODUCT);
    expect(getDesignerFamily({ id: "cap-trucker", category: "accesorios" }))
      .toBe(DESIGNER_FAMILIES.CAP);
    expect(getDesignerFamily({ id: "aluminum-plate-square", category: "sublimacion" }))
      .toBe(DESIGNER_FAMILIES.FLAT_SUBLIMATION);
    expect(getDesignerFamily({ id: "unknown-sublimation-model", category: "sublimacion" }))
      .toBeNull();
  });

  it("classifies aluminum plates by explicitly named shape only", () => {
    expect(getCatalogModelLocation({ id: "aluminum-plate-rectangular" }))
      .toEqual({ categoryId: "placas-aluminio", subcategoryId: "rectangulares" });
    expect(getCatalogModelLocation({ id: "aluminum-square-plaque" }))
      .toEqual({ categoryId: "placas-aluminio", subcategoryId: "cuadradas" });
    expect(getCatalogModelLocation({ id: "aluminum-round-plate" }))
      .toEqual({ categoryId: "placas-aluminio", subcategoryId: "circulares" });
    expect(getCatalogModelLocation({ id: "aluminum-special-shape-plaque" }))
      .toEqual({ categoryId: "placas-aluminio", subcategoryId: "formas-especiales" });
  });
});
