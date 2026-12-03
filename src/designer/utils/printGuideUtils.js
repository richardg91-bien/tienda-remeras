import { getSurfacePhysicalDimensions, millimetersToCanvasPixels } from "./surfaceUtils.js";

export const PRINT_GUIDE_SOURCE = {
  name: "DTF Transfers Now",
  generalUrl: "https://dtftransfersnow.com/es/pages/dtf-guia-tallas",
  capUrl: "https://dtftransfersnow.com/es/products/transferencias-personalizadas-para-gorras",
};

const mm = (cm) => Number((cm * 10).toFixed(6));
const inchesToMm = (inches) => Number((inches * 25.4).toFixed(6));
const exact = (id, label, widthCm, heightCm, surface, extra = {}) => ({
  id, label, widthMm: mm(widthCm), heightMm: mm(heightCm), surface,
  technology: "DTF", source: PRINT_GUIDE_SOURCE.generalUrl,
  status: "orientative", placement: null, placementVerified: false, ...extra,
});
const range = (id, label, widthCm, heightCm, extra = {}) => ({
  id, label,
  widthRangeMm: widthCm.map(mm),
  heightRangeMm: heightCm.map(mm),
  technology: "DTF", source: PRINT_GUIDE_SOURCE.generalUrl,
  status: "orientative", ...extra,
});

export const ADULT_SHIRT_SIZE_RECOMMENDATIONS = [
  range("S", "S", [22.86, 24.13], [30.48, 30.48]),
  range("M", "M", [24.13, 25.4], [30.48, 33.02]),
  range("L", "L", [25.4, 27.94], [30.48, 33.02]),
  range("XL", "XL", [25.4, 27.94], [30.48, 33.02]),
  range("2XL", "2XL", [27.94, 30.48], [33.02, 35.56]),
  range("3XL", "3XL", [30.48, 30.48], [33.02, 35.56]),
  range("4XL", "4XL", [30.48, 33.02], [33.02, 35.56]),
];

export const INFANT_SHIRT_SIZE_RECOMMENDATIONS = [
  range("XS", "XS", [19.05, 19.05], [25.4, 25.4]),
  range("S", "S", [19.05, 20.32], [26.67, 27.94]),
  range("M", "M", [20.32, 20.32], [26.67, 27.94]),
  range("L", "L", [20.32, 21.59], [26.67, 27.94]),
  range("XL", "XL", [21.59, 21.59], [26.67, 27.94]),
];

export const CHILD_BODY_SIZE_REFERENCES = [
  { id: "newborn", label: "Recién nacido (0–1 año)", widthRangeMm: [80, 100], heightRangeMm: [80, 100] },
  { id: "age-1-3", label: "1–3 años", widthRangeMm: [140, 160], heightRangeMm: [170, 190] },
  { id: "age-4-6", label: "4–6 años", widthRangeMm: [170, 190], heightRangeMm: [190, 210] },
  { id: "age-7-11", label: "7–11 años", widthRangeMm: [180, 200], heightRangeMm: [240, 260] },
  { id: "age-12-16", label: "12–16 años", widthRangeMm: [200, 220], heightRangeMm: [290, 310] },
];

export const CHILD_RECOMMENDED_PRINT_SIZES = [
  { id: "age-1-3", label: "1–3 años", widthMm: 150, heightMm: 180 },
  { id: "age-4-6", label: "4–6 años", widthMm: 180, heightMm: 200 },
  { id: "age-7-11", label: "7–11 años", widthMm: 190, heightMm: 250 },
  { id: "age-12-16", label: "12–16 años", widthMm: 210, heightMm: 300 },
  { id: "chest-logo", label: "Logo de pecho", widthMm: 80, heightMm: 80 },
];

export const PRINT_GUIDE_PROFILES = {
  adultShirtSizes: ADULT_SHIRT_SIZE_RECOMMENDATIONS,
  infantShirtSizes: INFANT_SHIRT_SIZE_RECOMMENDATIONS,
  "infant-shirt": {
    label: "Remera infantil",
    technology: "DTF",
    zones: CHILD_RECOMMENDED_PRINT_SIZES.filter((size) => size.id !== "chest-logo").map((size) => ({
      id: `infant-print-${size.id}`, label: `Frente · ${size.label}`,
      widthMm: size.widthMm, heightMm: size.heightMm, surface: "front",
      technology: "DTF", source: null, status: "unverified-legacy", placement: null, placementVerified: false,
    })).concat([exact("infant-chest-logo", "Logo de pecho · referencia previa", 8, 8, "front", {
      source: null, status: "unverified-legacy",
    })]),
  },
  shirt: {
    label: "Remera adulta",
    technology: "DTF",
    zones: [
      exact("front-full", "Frente completo", 30.48, 35.56, "front"),
      exact("front-chest", "Pecho frontal", 30.48, 20.32, "front"),
      exact("left-chest", "Pecho izquierdo", 10.16, 10.16, "front"),
      exact("short-sleeve", "Manga corta", 8.89, 8.89, "sleeve"),
      exact("long-sleeve", "Manga larga", 30.48, 20.32, "sleeve"),
      exact("wrist", "Muñeca", 5.08, 5.08, "sleeve"),
      exact("side", "Lateral", 30.48, 35.56, "side"),
      exact("upper-back", "Espalda superior", 30.48, 20.32, "back"),
      exact("back-neck", "Cuello trasero", 7.62, 7.62, "back"),
    ],
  },
  polo: {
    label: "Polo", technology: "DTF",
    zones: [
      exact("polo-left-chest", "Pecho izquierdo", 10.16, 10.16, "front"),
      exact("polo-sleeve", "Manga", 8.89, 8.89, "sleeve"),
      exact("polo-back-neck", "Escote trasero", 6.35, 6.35, "back"),
    ],
  },
  sleeveless: {
    label: "Camiseta sin mangas", technology: "DTF",
    zones: [
      exact("sleeveless-sleeve-source-conflict", "“Manga” (dato contradictorio de la fuente)", 27.94, 35.56, "front", { status: "requires-validation" }),
      exact("sleeveless-left-chest", "Pecho izquierdo", 8.89, 8.89, "front"),
      exact("sleeveless-side", "Lateral", 27.94, 40.64, "side"),
    ],
  },
  sportsPants: {
    label: "Pantalón deportivo", technology: "DTF",
    zones: [
      exact("pants-front-hip", "Cadera delantera", 7.62, 7.62, "front"),
      exact("pants-full-leg", "Pierna completa", 10.16, 50.8, "leg"),
      exact("pants-back-pocket", "Bolsillo trasero", 7.62, 7.62, "back"),
    ],
  },
  hoodie: {
    label: "Sudadera", technology: "DTF",
    zones: [
      exact("hoodie-front-full", "Frente completo", 30.48, 27.94, "front"),
      exact("hoodie-chest", "Pecho", 30.48, 20.32, "front"),
      exact("hoodie-left-chest", "Pecho izquierdo", 10.16, 10.16, "front"),
      exact("hoodie-sleeve", "Manga", 8.89, 38.1, "sleeve"),
      exact("hoodie-wrist", "Muñeca", 6.35, 6.35, "sleeve"),
      exact("hoodie-side", "Lateral", 30.48, 40.64, "side"),
    ],
  },
  cap: {
    label: "Gorra", technology: "DTF",
    zones: [
      exact("cap-baseball-front", "Béisbol clásica · frente", 10.16, 4.445, "front", { capStyle: "baseball" }),
      exact("cap-baseball-back", "Béisbol clásica · parte trasera", 5.08, 2.54, "back", { capStyle: "baseball" }),
      exact("cap-fitted-front", "Fitted · frente", 10.16, 4.445, "front", { capStyle: "fitted" }),
      exact("cap-trucker-general", "Trucker · guía general", 8.89, 3.81, "front", { capStyle: "trucker", status: "conflicting-reference" }),
      exact("cap-trucker-specific", "Trucker · guía específica", 15.875, 6.35, "front", { capStyle: "trucker", status: "conflicting-reference", source: PRINT_GUIDE_SOURCE.capUrl }),
      exact("cap-bucket-general", "Bucket hat · guía general", 6.35, 6.35, "front", { capStyle: "bucket", status: "conflicting-reference" }),
      exact("cap-bucket-specific", "Bucket hat · guía específica", 12.7, 5.08, "front", { capStyle: "bucket", status: "conflicting-reference", source: PRINT_GUIDE_SOURCE.capUrl }),
      exact("cap-beanie-front", "Beanie · frente", 12.7, 4.445, "front", { capStyle: "beanie" }),
    ],
  },
  uvDtf: {
    label: "UV DTF", technology: "UV DTF",
    formats: [
      exact("uv-small", "Diseño pequeño / funda de teléfono", 5.08, 5.08, "front", { application: "generic" }),
      exact("uv-mug", "Diseño para taza", 5.08, 7.62, "front", { application: "mug" }),
      exact("uv-window", "Ventana de vehículo", 10.16, 10.16, "front", { application: "generic" }),
      exact("uv-laptop", "Diseño para laptop", 15.24, 7.62, "front", { application: "generic" }),
      exact("uv-tumbler", "Diseño para vaso / tumbler", 10.16, 23.7, "front", { application: "tumbler" }),
      exact("uv-bottle", "Diseño para botella", 12.7, 23.7, "front", { application: "bottle" }),
    ],
    wraps: [
      {
        ...exact("uv-wrap-16oz", "Envoltura de vaso · referencia 16 oz", 23.7, 10.16, "wrap", { application: "tumbler", status: "reference-only" }),
        widthMm: inchesToMm(9.33),
      },
      {
        ...exact("uv-wrap-20oz", "Envoltura de botella · referencia 20 oz", 23.7, 12.7, "wrap", { application: "bottle", status: "reference-only" }),
        widthMm: inchesToMm(9.33),
      },
    ],
  },
};

export const CAP_PRINT_ZONES = PRINT_GUIDE_PROFILES.cap.zones;

export function getDefaultPrintGuideProduct(model) {
  const family = getPrintGuideFamily(model);
  return family || "adult-shirt";
}

export function getInfantAgeOptions(childTable = "age-dimensions") {
  return (childTable === "recommended-prints"
    ? CHILD_RECOMMENDED_PRINT_SIZES.filter(({ id }) => id !== "chest-logo")
    : CHILD_BODY_SIZE_REFERENCES)
    .map(({ id, label }) => ({ id, label }));
}

export function getPrintGuidesForSelection(productType, surface, _options = {}) {
  const role = roleOf(surface);
  const family = productType === "adult-shirt" ? "shirt" : productType;
  if (!role || !getSurfacePhysicalDimensions(surface)) return [];
  const profile = PRINT_GUIDE_PROFILES[family];
  if (!profile) return [];
  return (profile.zones || []).filter((zone) => zone.surface === role);
}

function roleOf(surface) {
  const text = `${surface?.id || ""} ${surface?.label || ""}`.toLowerCase();
  if (/back|espalda|posterior|traser/.test(text)) return "back";
  if (/sleeve|manga/.test(text)) return "sleeve";
  if (/pocket|bolsillo/.test(text)) return "pocket";
  if (/side|lateral/.test(text)) return "side";
  if (/leg|pierna/.test(text)) return "leg";
  if (/wrap|envolt/.test(text)) return "wrap";
  if (/front|frente|pecho|panel frontal|front panel/.test(text)) return "front";
  return null;
}

export function getPrintGuideRecommendations(model, surface, options = {}) {
  const family = getPrintGuideFamily(model);
  const role = roleOf(surface);
  if (!family) return [];
  const profile = PRINT_GUIDE_PROFILES[family];
  if (!profile) return [];

  if (family === "uvDtf") {
    const identity = `${model?.id || ""} ${model?.name || ""}`.toLowerCase();
    const application = /tumbler|vaso|glass/.test(identity)
      ? "tumbler"
      : /bottle|botella|termo/.test(identity)
        ? "bottle"
        : /mug|taza/.test(identity)
          ? "mug"
          : null;
    if (role === "wrap") {
      const wrapApplication = surface?.wrapApplication || application;
      return profile.wraps.filter((zone) => !wrapApplication || zone.application === wrapApplication);
    }
    return profile.formats.filter((zone) => application
      ? zone.application === application
      : zone.application === "generic");
  }

  const source = profile.zones || [];
  const matching = role
    ? source.filter((zone) => zone.surface === role && zone.status !== "requires-validation"
      && (family !== "cap" || zone.capStyle === options.capStyle))
    : [];
  if (role === "front" && ["shirt", "infant-shirt"].includes(family)) {
    const sizes = family === "shirt" ? ADULT_SHIRT_SIZE_RECOMMENDATIONS : INFANT_SHIRT_SIZE_RECOMMENDATIONS;
    const size = sizes.find(({ id }) => id === options.size)
      || sizes.find(({ id }) => id === "M")
      || sizes[0];
    if (size) matching.push({
      id: `${family}-size-${size.id.toLowerCase()}`,
      label: `Diseño principal · talle ${size.label}`,
      widthRangeMm: size.widthRangeMm,
      heightRangeMm: size.heightRangeMm,
      widthMm: size.widthRangeMm[1],
      heightMm: size.heightRangeMm[1],
      surface: "front",
      placement: null,
      technology: "DTF",
      source: PRINT_GUIDE_SOURCE.generalUrl,
      status: "orientative-range",
      placementVerified: false,
    });
  }
  return matching;
}

export function normalizePrintGuideSettingsToMillimeters(settings) {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return {};
  const toMm = (value, unit) => {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return undefined;
    if (unit === "in") return Number((parsed * 25.4).toFixed(6));
    if (unit === "cm") return parsed * 10;
    return parsed;
  };
  const normalizeDimensionRecord = (record, unit) => {
    if (!record || typeof record !== "object" || Array.isArray(record)) return record;
    const normalized = { ...record };
    const dimensions = ["width", "height", "diameter", "circumference", "printableHeight", "edgeMargin"];
    dimensions.forEach((dimension) => {
      const cmKey = `${dimension}Cm`;
      const inKey = `${dimension}In`;
      const mmKey = `${dimension}Mm`;
      const legacyValue = record[cmKey] ?? record[inKey] ?? record[dimension];
      const legacyUnit = record[cmKey] != null ? "cm" : record[inKey] != null ? "in" : unit;
      if ((record[mmKey] === undefined || record[mmKey] === null) && legacyValue !== undefined && legacyValue !== null) {
        const converted = toMm(legacyValue, legacyUnit);
        if (converted !== undefined) normalized[mmKey] = converted;
      }
      delete normalized[cmKey];
      delete normalized[inKey];
      if (record[dimension] !== undefined) delete normalized[dimension];
    });
    return normalized;
  };

  return Object.fromEntries(Object.entries(settings).map(([key, value]) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return [key, value];
    const legacyUnit = value.unit || value.measurementUnit || "mm";
    const guideDimensions = Object.fromEntries(Object.entries(value.guideDimensions || {}).map(([guideId, dimensions]) => [
      guideId, normalizeDimensionRecord(dimensions, legacyUnit),
    ]));
    const surfaceMeasurements = normalizeDimensionRecord(value.surfaceMeasurements, legacyUnit);
    const normalizedValue = { ...value };
    delete normalizedValue.unit;
    return [key, {
      ...normalizedValue,
      measurementUnit: value.measurementUnit === "in" ? "cm" : value.measurementUnit,
      guideDimensions,
      ...(surfaceMeasurements ? { surfaceMeasurements } : {}),
    }];
  }));
}

export function getPrintGuideFamily(model) {
  const value = `${model?.id || ""} ${model?.name || ""} ${model?.category || ""} ${model?.uiCategory || ""}`.toLowerCase();
  if (/hoodie|hood|buzo|sudadera|sweatshirt|canguro/.test(value)) return "hoodie";
  if (/gorra|cap|hat|beanie|bucket/.test(value)) return "cap";
  if (/polo/.test(value)) return "polo";
  if (/sin mangas|sleeveless|tank/.test(value)) return "sleeveless";
  if (/pantal[oó]n|pants|jogger/.test(value)) return "sportsPants";
  if (/infantil|infant|children|kids/.test(value)) return "infant-shirt";
  if (/mug|taza|plate|plato|glass|vaso|bottle|botella|cooler|termo|tumbler/.test(value)) return "uvDtf";
  if (model?.id === "tee-classic" || /remera|camiseta|t-shirt|tee|shirt/.test(value)) return "shirt";
  return null;
}

export function getPrintGuideProductOptions() {
  return [
    { id: "adult-shirt", label: "Remera adulta · DTF" },
    { id: "infant-shirt", label: "Remera infantil · DTF" },
    { id: "polo", label: "Polo · DTF" },
    { id: "sleeveless", label: "Camiseta sin mangas · DTF" },
    { id: "sportsPants", label: "Pantalón deportivo · DTF" },
    { id: "hoodie", label: "Sudadera · DTF" },
    { id: "cap", label: "Gorra · DTF" },
    { id: "uvDtf", label: "Superficie rígida · UV DTF" },
  ];
}

export function getPrintGuidesForSurface(model, surface, options = {}) {
  const family = getPrintGuideFamily(model);
  const role = roleOf(surface);
  if (!family || !role || surface?.physicalDimensionsVerified !== true || !getSurfacePhysicalDimensions(surface)) return [];
  if (role === "wrap" && (
    surface.wrapDimensionsVerified !== true ||
    surface.circumferenceVerified !== true ||
    surface.printableHeightVerified !== true ||
    !(Number(surface.circumferenceMm) > 0) ||
    !(Number(surface.printableHeightMm) > 0)
  )) return [];
  return getPrintGuideRecommendations(model, surface, options).filter((zone) =>
    zone.surface === role && zone.status !== "requires-validation",
  );
}

export function getPrintGuideDimensionBounds(guide, axis) {
  const rangeKey = axis === "width" ? "widthRangeMm" : "heightRangeMm";
  if (guide?.[rangeKey]) return { min: guide[rangeKey][0], max: guide[rangeKey][1] };
  return { min: 1, max: undefined };
}

export function clampPrintGuideDimension(value, guide, axis) {
  const bounds = getPrintGuideDimensionBounds(guide, axis);
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return Number(guide?.[axis === "width" ? "widthMm" : "heightMm"] || bounds.min);
  return Math.max(bounds.min, bounds.max === undefined ? parsed : Math.min(bounds.max, parsed));
}

export function getPrintGuideRect(guide, dimensionsMm, surface, canvasSize) {
  const physical = getSurfacePhysicalDimensions(surface);
  if (!physical || !canvasSize?.width || !canvasSize?.height) return null;
  const widthMm = Number(dimensionsMm.widthMm ?? guide.widthMm ?? guide.widthRangeMm?.[1]);
  const heightMm = Number(dimensionsMm.heightMm ?? guide.heightMm ?? guide.heightRangeMm?.[1]);
  const width = millimetersToCanvasPixels(widthMm, physical.widthMm, canvasSize.width);
  const height = millimetersToCanvasPixels(heightMm, physical.heightMm, canvasSize.height);
  const placement = guide.placement || { x: 0.5, y: 0.5 };
  const centerX = canvasSize.width * placement.x;
  const centerY = canvasSize.height * placement.y;
  return {
    x: centerX - width / 2, y: centerY - height / 2, width, height,
    exceedsSurface: widthMm > physical.widthMm || heightMm > physical.heightMm,
  };
}
