export const DESIGNER_CATALOG = [
  {
    id: "indumentaria",
    label: "Indumentaria",
    icon: "checkroom",
    description: "Prendas para personalizar por superficie.",
    subcategories: [
      { id: "remeras-adultas", label: "Remeras adultas", icon: "apparel" },
      { id: "remeras-infantiles", label: "Remeras infantiles", icon: "child_care" },
      { id: "buzos", label: "Buzos", icon: "styler" },
      { id: "hoodies", label: "Hoodies", icon: "checkroom" },
    ],
  },
  {
    id: "gorras",
    label: "Gorras",
    icon: "sports_baseball",
    description: "Modelos con paneles y viseras según ficha.",
    subcategories: [
      { id: "visera-curva", label: "Visera curva", icon: "sports_baseball" },
      { id: "visera-plana", label: "Visera plana", icon: "sports_baseball" },
      { id: "trucker", label: "Trucker", icon: "sports_baseball" },
      { id: "deportivas", label: "Deportivas", icon: "sports" },
    ],
  },
  {
    id: "tazas",
    label: "Tazas",
    icon: "coffee",
    description: "Modelos y superficies según disponibilidad verificada.",
    subcategories: [
      { id: "clasicas", label: "Clásicas", icon: "coffee" },
      { id: "magicas", label: "Mágicas", icon: "magic_button" },
      { id: "de-colores", label: "De colores", icon: "palette" },
      { id: "grandes", label: "Grandes", icon: "coffee" },
    ],
  },
  {
    id: "platos",
    label: "Platos",
    icon: "dinner_dining",
    description: "Variantes y zonas de impresión por verificar.",
    subcategories: [
      { id: "llanos", label: "Llanos", icon: "dinner_dining" },
      { id: "decorativos", label: "Decorativos", icon: "restaurant" },
      { id: "sublimables", label: "Sublimables", icon: "blur_circular" },
    ],
  },
  {
    id: "placas-aluminio",
    label: "Sublimación sobre aluminio",
    icon: "crop_landscape",
    description: "Placas planas según forma y ficha técnica del modelo.",
    subcategories: [
      { id: "rectangulares", label: "Placas rectangulares", icon: "crop_16_9" },
      { id: "cuadradas", label: "Placas cuadradas", icon: "crop_square" },
      { id: "circulares", label: "Placas circulares", icon: "radio_button_unchecked" },
      { id: "formas-especiales", label: "Placas de formas especiales", icon: "interests" },
    ],
  },
  {
    id: "vasos-botellas",
    label: "Vasos y botellas",
    icon: "local_drink",
    description: "Plantillas y modelos 3D según producto.",
    subcategories: [
      { id: "vasos", label: "Vasos", icon: "local_drink" },
      { id: "botellas", label: "Botellas", icon: "water_bottle" },
      { id: "coolers", label: "Coolers", icon: "ac_unit" },
    ],
  },
];

const MODEL_PLACEMENTS = {
  "tee-classic": ["indumentaria", "remeras-adultas"],
  "mug-standard": ["tazas", "clasicas"],
  "plate-standard": ["platos", null],
  "glass-standard": ["vasos-botellas", "vasos"],
  "bottle-standard": ["vasos-botellas", "botellas"],
  "cooler-standard": ["vasos-botellas", "coolers"],
};

export const DESIGNER_FAMILIES = {
  GARMENT: "garment",
  CURVED_PRODUCT: "curved-product",
  FLAT_SUBLIMATION: "flat-sublimation",
  CAP: "cap",
};

export const DESIGNER_FAMILY_LABELS = {
  [DESIGNER_FAMILIES.GARMENT]: "Garment Designer · patrón por piezas",
  [DESIGNER_FAMILIES.CURVED_PRODUCT]: "Curved Product Designer · superficie curva",
  [DESIGNER_FAMILIES.FLAT_SUBLIMATION]: "Flat Sublimation Designer · superficie plana",
  [DESIGNER_FAMILIES.CAP]: "Cap Designer · paneles específicos",
};

// A model needs an explicit product identity before it can be assigned to a
// geometry family. A generic sublimation category is not enough to infer shape.
export function getDesignerFamily(model) {
  const identity = `${model?.id || ""} ${model?.name || ""}`.toLowerCase();
  if (/alumin|aluminum/.test(identity)) return DESIGNER_FAMILIES.FLAT_SUBLIMATION;
  if (/gorra|cap|hat/.test(identity)) return DESIGNER_FAMILIES.CAP;
  if (/mug|taza|plate|plato|glass|vaso|bottle|botella|cooler/.test(identity)) {
    return DESIGNER_FAMILIES.CURVED_PRODUCT;
  }
  if (/remera|camiseta|t-shirt|\btee\b|shirt|hoodie|buzo|sudadera|sweatshirt|infantil|children|kids/.test(identity)
    || model?.category === "textil") {
    return DESIGNER_FAMILIES.GARMENT;
  }
  return null;
}

export function getCatalogModelLocation(model) {
  const knownPlacement = MODEL_PLACEMENTS[model?.id];
  if (knownPlacement) {
    return { categoryId: knownPlacement[0], subcategoryId: knownPlacement[1] };
  }

  const identity = `${model?.id || ""} ${model?.name || ""}`.toLowerCase();
  if (/infantil|infant|children|kids/.test(identity)) {
    return { categoryId: "indumentaria", subcategoryId: "remeras-infantiles" };
  }
  if (/hoodie/.test(identity)) {
    return { categoryId: "indumentaria", subcategoryId: "hoodies" };
  }
  if (/buzo|sweatshirt/.test(identity)) {
    return { categoryId: "indumentaria", subcategoryId: "buzos" };
  }
  if (/gorra|cap|hat/.test(identity)) {
    const subcategoryId = /trucker/.test(identity)
      ? "trucker"
      : /plana|flat/.test(identity)
        ? "visera-plana"
        : /curva|curved/.test(identity)
          ? "visera-curva"
          : /deportiva|sport/.test(identity)
            ? "deportivas"
            : null;
    return { categoryId: "gorras", subcategoryId };
  }
  if (/mug|taza/.test(identity)) {
    const subcategoryId = /magica|magic/.test(identity)
      ? "magicas"
      : /color/.test(identity)
        ? "de-colores"
        : /grande|large/.test(identity)
          ? "grandes"
          : /clasica|classic|standard/.test(identity)
            ? "clasicas"
            : null;
    return { categoryId: "tazas", subcategoryId };
  }
  if (/alumin|aluminum/.test(identity)) {
    const subcategoryId = /rectangul/.test(identity)
      ? "rectangulares"
      : /square|cuadrad/.test(identity)
        ? "cuadradas"
        : /circular|circle|round|redond/.test(identity)
          ? "circulares"
          : /special|especial|shape|forma/.test(identity)
            ? "formas-especiales"
            : null;
    return { categoryId: "placas-aluminio", subcategoryId };
  }
  if (/plate|plato/.test(identity)) {
    const subcategoryId = /decorativo|decorative/.test(identity)
      ? "decorativos"
      : /sublim/.test(identity)
        ? "sublimables"
        : /llano|flat/.test(identity)
          ? "llanos"
          : null;
    return { categoryId: "platos", subcategoryId };
  }
  if (/cooler/.test(identity)) {
    return { categoryId: "vasos-botellas", subcategoryId: "coolers" };
  }
  if (/bottle|botella/.test(identity)) {
    return { categoryId: "vasos-botellas", subcategoryId: "botellas" };
  }
  if (/glass|vaso/.test(identity)) {
    return { categoryId: "vasos-botellas", subcategoryId: "vasos" };
  }
  if (/remera|camiseta|t-shirt|shirt/.test(identity)) {
    return { categoryId: "indumentaria", subcategoryId: "remeras-adultas" };
  }

  const category = String(model?.category || "").toLowerCase();
  if (category === "textil") return { categoryId: "indumentaria", subcategoryId: null };
  return null;
}

export function getModelsForCatalogCategory(models, categoryId) {
  return models.filter((model) => getCatalogModelLocation(model)?.categoryId === categoryId);
}

export function getModelsForCatalogSubcategory(models, categoryId, subcategoryId) {
  return models.filter((model) => {
    const location = getCatalogModelLocation(model);
    return location?.categoryId === categoryId && location.subcategoryId === subcategoryId;
  });
}

export function getUnclassifiedCategoryModels(models, categoryId) {
  return models.filter((model) => {
    const location = getCatalogModelLocation(model);
    return location?.categoryId === categoryId && !location.subcategoryId;
  });
}
