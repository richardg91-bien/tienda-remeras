import { CANVAS_CONFIG } from "../constants/designConstants.js";

const MILLIMETERS_PER_UNIT = {
  mm: 1,
  cm: 10,
  in: 25.4,
};

export function convertLength(value, fromUnit, toUnit) {
  const numericValue = Number(value);
  const fromFactor = MILLIMETERS_PER_UNIT[fromUnit];
  const toFactor = MILLIMETERS_PER_UNIT[toUnit];
  if (!Number.isFinite(numericValue) || !fromFactor || !toFactor) {
    throw new RangeError("La medida o unidad no es válida.");
  }
  return numericValue * fromFactor / toFactor;
}

export function formatLength(valueMm, unit) {
  const converted = convertLength(valueMm, "mm", unit);
  return String(Number(converted.toFixed(6)));
}

export function getProductSurfaces(model) {
  if (Array.isArray(model?.print_surfaces)) {
    return model.print_surfaces.filter((surface) =>
      typeof surface?.id === "string" &&
      surface.id.trim().length > 0,
    );
  }
  if (model?.id === "tee-classic") {
    return [
      { id: "front", label: "Frente" },
      { id: "back", label: "Espalda" },
    ];
  }
  return [];
}

export function getSurfaceCanvasSize(surface, productRef) {
  if (productRef === "tee-classic" && ["front", "back"].includes(surface?.id)) {
    return CANVAS_CONFIG;
  }

  const physicalDimensions = getSurfacePhysicalDimensions(surface);
  if (!physicalDimensions) {
    const aspectRatio = Number(surface?.designAspectRatio);
    if (Number.isFinite(aspectRatio) && aspectRatio > 0) {
      const width = aspectRatio <= 1
        ? Math.round(CANVAS_CONFIG.height * aspectRatio)
        : CANVAS_CONFIG.width;
      const height = aspectRatio <= 1
        ? CANVAS_CONFIG.height
        : Math.round(CANVAS_CONFIG.width / aspectRatio);
      return { width: Math.max(1, width), height: Math.max(1, height) };
    }
    return CANVAS_CONFIG;
  }

  const { widthMm, heightMm } = physicalDimensions;
  const scale = Math.min(CANVAS_CONFIG.width / widthMm, CANVAS_CONFIG.height / heightMm);

  return {
    width: Math.max(1, Math.round(widthMm * scale)),
    height: Math.max(1, Math.round(heightMm * scale)),
  };
}

export function getSurfacePhysicalDimensions(surface) {
  if (surface?.physicalDimensionsVerified === false) return null;
  const diameterMm = Number(surface?.diameterMm);
  const widthMm = Number(surface?.widthMm) || diameterMm;
  const heightMm = Number(surface?.heightMm) || diameterMm;
  if (!Number.isFinite(widthMm) || !Number.isFinite(heightMm) || widthMm <= 0 || heightMm <= 0) return null;
  return { widthMm, heightMm };
}

export function getPrintableSurfaceBounds(shape, width, height) {
  const safeWidth = Number(width) || 1;
  const safeHeight = Number(height) || 1;
  if (shape === "circle") {
    const diameter = Math.min(safeWidth, safeHeight) * 0.54 / 0.65;
    return {
      x: (safeWidth - diameter) / 2,
      y: (safeHeight - diameter) / 2,
      width: diameter,
      height: diameter,
      shape: "circle",
    };
  }
  if (shape === "rectangle") {
    return {
      x: safeWidth * (1 - 1.47 / 1.55) / 2,
      y: safeHeight * (1 - 0.97 / 1.05) / 2,
      width: safeWidth * 1.47 / 1.55,
      height: safeHeight * 0.97 / 1.05,
      shape: "rectangle",
    };
  }
  if (shape === "square") {
    const ratio = 1.17 / 1.25;
    const side = Math.min(safeWidth, safeHeight) * ratio;
    return {
      x: (safeWidth - side) / 2,
      y: (safeHeight - side) / 2,
      width: side,
      height: side,
      shape: "square",
    };
  }
  return { x: 0, y: 0, width: safeWidth, height: safeHeight, shape: "special" };
}

export function centimetersToMillimeters(centimeters) {
  return Number(centimeters) * 10;
}

export function millimetersToCentimeters(millimeters) {
  return Number(millimeters) / 10;
}

export function millimetersToCanvasPixels(millimeters, surfaceMillimeters, canvasPixels) {
  if (!Number.isFinite(millimeters) || surfaceMillimeters <= 0 || canvasPixels <= 0) return 0;
  return millimeters * canvasPixels / surfaceMillimeters;
}

export function adaptCanvasToSurface(canvasJson, sourceSize, targetSize) {
  const json = JSON.parse(JSON.stringify(canvasJson || { objects: [] }));
  const sourceWidth = Number(sourceSize?.width) || targetSize.width;
  const sourceHeight = Number(sourceSize?.height) || targetSize.height;
  const scale = Math.min(targetSize.width / sourceWidth, targetSize.height / sourceHeight);
  const offsetX = (targetSize.width - sourceWidth * scale) / 2;
  const offsetY = (targetSize.height - sourceHeight * scale) / 2;

  for (const object of json.objects || []) {
    object.left = (Number(object.left) || 0) * scale + offsetX;
    object.top = (Number(object.top) || 0) * scale + offsetY;
    object.scaleX = (Number(object.scaleX) || 1) * scale;
    object.scaleY = (Number(object.scaleY) || 1) * scale;
  }
  return json;
}

export function getProductionSize(model, surface) {
  if (model?.productionEnabled === false || model?.provisional === true) return null;
  const dpi = Number(model?.production_template?.resolutionDpi);
  if (!Number.isFinite(dpi) || dpi <= 0) return null;
  const format = model?.production_template?.format || "PNG";
  const colorMode = model?.production_template?.colorMode || "sRGB";
  const widthMm = Number(surface?.widthMm || surface?.diameterMm || 0);
  const heightMm = Number(surface?.heightMm || surface?.diameterMm || 0);
  if (!widthMm || !heightMm) return null;

  return {
    dpi,
    format,
    colorMode,
    widthPx: Math.round(widthMm / 25.4 * dpi),
    heightPx: Math.round(heightMm / 25.4 * dpi),
    width: Math.round(widthMm / 25.4 * dpi),
    height: Math.round(heightMm / 25.4 * dpi),
  };
}
