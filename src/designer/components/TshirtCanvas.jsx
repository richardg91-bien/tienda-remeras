import { useEffect, useRef, useState } from "react";
import { Point } from "fabric";
import {
  formatLength,
  getSurfaceCanvasSize,
  getSurfacePhysicalDimensions,
} from "../utils/surfaceUtils.js";
import {
  CHILD_BODY_SIZE_REFERENCES,
  CHILD_RECOMMENDED_PRINT_SIZES,
  ADULT_SHIRT_SIZE_RECOMMENDATIONS,
  INFANT_SHIRT_SIZE_RECOMMENDATIONS,
  clampPrintGuideDimension,
  getPrintGuideDimensionBounds,
  getInfantAgeOptions,
  getPrintGuideFamily,
  getPrintGuideRecommendations,
  getPrintGuideRect,
  getPrintGuidesForSurface,
  normalizePrintGuideSettingsToMillimeters,
} from "../utils/printGuideUtils.js";
import { useTshirtCanvas } from "../hooks/useTshirtCanvas.jsx";
import { constrainImageToCanvas } from "../utils/imageTransformUtils.js";
import { useCanvas } from "../hooks/useCanvas.jsx";

function calculateSurfaceDisplayScale({
  containerWidth,
  containerHeight,
  canvasWidth,
  canvasHeight,
  controlsHeight = 0,
  headingHeight = 0,
}) {
  const availableWidth = Number(containerWidth) - 16;
  const availableHeight = Number(containerHeight) - controlsHeight - headingHeight - 28;
  if (
    !Number.isFinite(availableWidth) ||
    !Number.isFinite(availableHeight) ||
    availableWidth <= 0 ||
    availableHeight <= 0 ||
    canvasWidth <= 0 ||
    canvasHeight <= 0
  ) return null;

  return Math.min(1, availableWidth / canvasWidth, availableHeight / canvasHeight);
}

const TshirtCanvas = ({
  svgPath,
  view,
  model,
  surface,
  initialDesign,
  layoutMode = "combined",
  onLoadError,
  guideSettings = {},
  onGuideSettingsChange,
}) => {
  const productRef = model?.id || "tee-classic";
  const surfaceId = surface?.id || view;
  const { width, height } = getSurfaceCanvasSize(surface, productRef);
  const { canvasRef, tshirtColor } = useTshirtCanvas({
    view,
    productRef,
    surfaceId,
    width,
    height,
    surfaceShape: surface?.shape,
    initialDesign,
    onLoadError,
  });
  const isTshirt = productRef === "tee-classic";
  const isProvisionalAluminum = model?.id === "aluminum-rect-20x30-provisional";
  const isProvisionalCatalogModel = Boolean(model?.provisional && !isProvisionalAluminum);
  const isCircular = surface?.shape
    ? surface.shape === "circle"
    : Boolean(surface?.diameterMm);
  const isSpecialShape = surface?.shape === "special";
  const { frontCanvas, backCanvas } = useCanvas() || {};
  const activeFabricCanvas = view === "back" ? backCanvas : frontCanvas;
  const physicalDimensions = getSurfacePhysicalDimensions(surface);
  const guideSurfaceVerified = surface?.physicalDimensionsVerified === true && Boolean(physicalDimensions);
  const frameRef = useRef(null);
  const guidePanelRef = useRef(null);
  const [displayScale, setDisplayScale] = useState(1);
  const settingsKey = `${productRef}:${surfaceId}`;
  const normalizedGuideSettings = normalizePrintGuideSettingsToMillimeters(guideSettings);
  const restoredGuideSettings = normalizedGuideSettings[settingsKey] || {};
  const restoredGuideSettingsSignature = `${settingsKey}:${JSON.stringify(restoredGuideSettings)}`;
  const [guidesVisible, setGuidesVisible] = useState(restoredGuideSettings.guidesVisible ?? true);
  const [selectedGuideId, setSelectedGuideId] = useState(restoredGuideSettings.selectedGuideId || "");
  const [referenceSize, setReferenceSize] = useState(restoredGuideSettings.referenceSize || "M");
  const [capStyle, setCapStyle] = useState(restoredGuideSettings.capStyle || "baseball");
  const [measurementUnit, setMeasurementUnit] = useState(["cm", "mm"].includes(restoredGuideSettings.measurementUnit)
    ? restoredGuideSettings.measurementUnit
    : "cm");
  const [childTable, setChildTable] = useState(restoredGuideSettings.childTable || "age-dimensions");
  const [childAgeId, setChildAgeId] = useState(restoredGuideSettings.childAgeId || "newborn");
  const [guideDimensions, setGuideDimensions] = useState(restoredGuideSettings.guideDimensions || {});
  const [surfaceMeasurements, setSurfaceMeasurements] = useState(restoredGuideSettings.surfaceMeasurements || {});
  const [appliedSettingsSignature, setAppliedSettingsSignature] = useState(restoredGuideSettingsSignature);
  if (restoredGuideSettingsSignature !== appliedSettingsSignature) {
    setAppliedSettingsSignature(restoredGuideSettingsSignature);
    setGuidesVisible(restoredGuideSettings.guidesVisible ?? true);
    setSelectedGuideId(restoredGuideSettings.selectedGuideId || "");
    setReferenceSize(restoredGuideSettings.referenceSize || "M");
    setCapStyle(restoredGuideSettings.capStyle || "baseball");
    setMeasurementUnit(["cm", "mm"].includes(restoredGuideSettings.measurementUnit)
      ? restoredGuideSettings.measurementUnit
      : "cm");
    setChildTable(restoredGuideSettings.childTable || "age-dimensions");
    setChildAgeId(restoredGuideSettings.childAgeId || "newborn");
    setGuideDimensions(restoredGuideSettings.guideDimensions || {});
    setSurfaceMeasurements(restoredGuideSettings.surfaceMeasurements || {});
  }
  const [referenceBleedMm, setReferenceBleedMm] = useState(3);
  const [referenceSafeMarginMm, setReferenceSafeMarginMm] = useState(4);
  const modelGuideFamily = getPrintGuideFamily(model);
  const ageOptions = modelGuideFamily === "infant-shirt" ? getInfantAgeOptions(childTable) : [];
  const activeAgeId = ageOptions.find((age) => age.id === childAgeId)?.id || ageOptions[0]?.id;
  const productSizes = Array.isArray(model?.variant_schema?.sizes)
    ? model.variant_schema.sizes.map((size) =>
      typeof size === "string" ? size : size?.id || size?.value || size?.label,
    ).filter(Boolean)
    : [];
  const sizeOptions = modelGuideFamily === "shirt"
    ? ADULT_SHIRT_SIZE_RECOMMENDATIONS.map(({ id }) => id)
    : modelGuideFamily === "infant-shirt"
      ? INFANT_SHIRT_SIZE_RECOMMENDATIONS.map(({ id }) => id)
      : productSizes.length ? productSizes : ["M", "L"];
  const activeSize = sizeOptions.includes(referenceSize)
    ? referenceSize
    : sizeOptions.includes("M") ? "M" : sizeOptions[0];
  const activeReference = activeSize;
  const guideOptions = { childTable, ageId: activeAgeId, size: activeSize, capStyle };
  const referenceGuides = getPrintGuideRecommendations(model, surface, guideOptions);
  const visibleReferenceGuides = modelGuideFamily === "infant-shirt"
    ? referenceGuides.filter((guide) => guide.id === `infant-print-${activeAgeId}`
      || guide.id === "infant-chest-logo"
      || guide.id === `infant-shirt-size-${activeSize.toLowerCase()}`)
    : referenceGuides;
  const guides = guideSurfaceVerified
    ? getPrintGuidesForSurface(model, surface, guideOptions)
    : [];
  const visibleGuides = modelGuideFamily === "infant-shirt"
    ? guides.filter((guide) => guide.id === `infant-print-${activeAgeId}`
      || guide.id === "infant-chest-logo"
      || guide.id === `infant-shirt-size-${activeSize.toLowerCase()}`)
    : guides;
  const selectedGuide = visibleReferenceGuides.find((guide) => guide.id === selectedGuideId)
    || visibleReferenceGuides[0];
  const guideKey = selectedGuide
    ? `${productRef}:${surfaceId}:${childTable}:${activeReference}:${selectedGuide.id}`
    : "";
  const activeDimensions = selectedGuide
    ? guideDimensions[guideKey] || {
      widthMm: selectedGuide.widthMm ?? selectedGuide.widthRangeMm?.[1],
      heightMm: selectedGuide.heightMm ?? selectedGuide.heightRangeMm?.[1],
    }
    : null;
  const guideRects = visibleGuides.map((guide, index) => {
    const key = `${productRef}:${surfaceId}:${childTable}:${activeReference}:${guide.id}`;
    const dimensions = guideDimensions[key] || {
      widthMm: guide.widthMm ?? guide.widthRangeMm?.[1],
      heightMm: guide.heightMm ?? guide.heightRangeMm?.[1],
    };
    return {
      guide,
      dimensions,
      index,
      rect: getPrintGuideRect(guide, dimensions, surface, { width, height }),
    };
  }).filter(({ rect }) => rect);
  const selectedGuideRect = guideRects.find(({ guide }) => guide.id === selectedGuide?.id)?.rect;
  useEffect(() => {
    onGuideSettingsChange?.(settingsKey, {
      guidesVisible, selectedGuideId, referenceSize, capStyle, measurementUnit,
      childTable, childAgeId, guideDimensions, surfaceMeasurements,
    });
  }, [settingsKey, guidesVisible, selectedGuideId, referenceSize, capStyle, measurementUnit, childTable, childAgeId, guideDimensions, surfaceMeasurements, onGuideSettingsChange]);
  useEffect(() => {
    const frame = frameRef.current;
    const container = layoutMode === "flat"
      ? frame?.closest(".flat-surface-card") || frame?.closest(".canvas-viewport") || frame?.parentElement
      : frame?.closest(".canvas-viewport") || frame?.parentElement;
    if (!container || typeof ResizeObserver === "undefined") return;

    const updateScale = () => {
      const controlsHeight = guidePanelRef.current?.getBoundingClientRect().height || 0;
      const headingHeight = layoutMode === "flat"
        ? container.querySelector(".flat-surface-heading")?.getBoundingClientRect().height || 0
        : 0;
      const scale = calculateSurfaceDisplayScale({
        containerWidth: container.clientWidth,
        containerHeight: container.clientHeight,
        canvasWidth: width,
        canvasHeight: height,
        controlsHeight,
        headingHeight,
      });
      if (scale !== null) setDisplayScale(scale);
    };

    const observer = new ResizeObserver(updateScale);
    observer.observe(container);
    if (guidePanelRef.current) observer.observe(guidePanelRef.current);
    updateScale();
    return () => observer.disconnect();
  }, [width, height, guides.length, layoutMode]);

  const updateGuideDimension = (axis, value) => {
    if (!selectedGuide || !guideKey) return;
    const field = axis === "width" ? "widthMm" : "heightMm";
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    const millimeters = measurementUnit === "cm" ? parsed * 10 : parsed;
    setGuideDimensions((current) => ({
      ...current,
      [guideKey]: {
        ...activeDimensions,
        [field]: clampPrintGuideDimension(
          millimeters,
          selectedGuide,
          axis,
        ),
      },
    }));
  };

  const updateSurfaceMeasurement = (field, value) => {
    const parsed = value === "" ? null : Number(value);
    const millimeters = parsed === null || !Number.isFinite(parsed)
      ? null
      : measurementUnit === "cm" ? parsed * 10 : parsed;
    setSurfaceMeasurements((current) => {
      const next = { ...current };
      if (millimeters === null) delete next[field];
      else next[field] = millimeters;
      return next;
    });
  };

  const centerSelectedDesign = (fitToZone = false) => {
    const canvas = activeFabricCanvas;
    const object = canvas?.getActiveObject?.();
    if (!canvas || !object || !selectedGuideRect) return;
    if (fitToZone) {
      const bounds = object.getBoundingRect();
      if (!bounds.width || !bounds.height) return;
      const factor = Math.min(
        selectedGuideRect.width / bounds.width,
        selectedGuideRect.height / bounds.height,
        canvas.width / bounds.width,
        canvas.height / bounds.height,
      );
      object.set({ scaleX: object.scaleX * factor, scaleY: object.scaleY * factor });
    }
    object.setPositionByOrigin(
      new Point(selectedGuideRect.x + selectedGuideRect.width / 2, selectedGuideRect.y + selectedGuideRect.height / 2),
      "center",
      "center",
    );
    object.setCoords();
    if (!constrainImageToCanvas(canvas, object)) {
      const bounds = object.getBoundingRect();
      const dx = bounds.left < 0 ? -bounds.left : bounds.left + bounds.width > canvas.width ? canvas.width - bounds.left - bounds.width : 0;
      const dy = bounds.top < 0 ? -bounds.top : bounds.top + bounds.height > canvas.height ? canvas.height - bounds.top - bounds.height : 0;
      if (dx || dy) object.set({ left: object.left + dx, top: object.top + dy });
      object.setCoords();
    }
    canvas.requestRenderAll();
    canvas.fire("object:modified", { target: object });
  };

  return (
    <div className="flex flex-col items-center gap-2" style={{ width: width * displayScale }}>
      {(visibleReferenceGuides.length > 0 || modelGuideFamily === "infant-shirt") && (
        <section
          ref={guidePanelRef}
          aria-label="Guías de impresión"
          className="w-full rounded-xl border border-[#e2e4ed] bg-white p-2 text-gray-800 shadow-sm"
        >
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {guideSurfaceVerified && guides.length > 0 && <label className="flex min-w-0 items-center gap-2 text-[11px] font-bold">
              <input
                type="checkbox"
                checked={guidesVisible}
                onChange={(event) => setGuidesVisible(event.target.checked)}
                className="accent-[#64851c]"
              />
              Mostrar guías
            </label>}
            {modelGuideFamily === "infant-shirt" && (
              <>
                <label className="min-w-0 text-[11px] font-semibold">
                  Tabla infantil
                  <select
                    value={childTable}
                    onChange={(event) => {
                      setChildTable(event.target.value);
                      setSelectedGuideId("");
                    }}
                    className="mt-0.5 w-full rounded-md border border-[#e2e4ed] bg-white px-1.5 py-1 text-xs"
                    aria-label="Tabla de medidas infantiles"
                  >
                    <option value="age-dimensions">Referencia previa por edad</option>
                    <option value="recommended-prints">Estampados previos por edad</option>
                  </select>
                </label>
                <label className="min-w-0 text-[11px] font-semibold">
                  Talle o rango de edad
                  <select
                    value={activeAgeId || ""}
                    onChange={(event) => {
                      setChildAgeId(event.target.value);
                      setSelectedGuideId("");
                    }}
                    className="mt-0.5 w-full rounded-md border border-[#e2e4ed] bg-white px-1.5 py-1 text-xs"
                    aria-label="Talle o rango de edad"
                  >
                    {ageOptions.map((age) => <option key={age.id} value={age.id}>{age.label}</option>)}
                  </select>
                </label>
              </>
            )}
            {visibleReferenceGuides.length > 0 && <label className="min-w-0 text-[11px] font-semibold">
              Zona / referencia
              <select
                value={selectedGuide?.id || ""}
                onChange={(event) => setSelectedGuideId(event.target.value)}
                className="mt-0.5 w-full rounded-md border border-[#e2e4ed] bg-white px-1.5 py-1 text-xs"
                aria-label="Zona de estampado"
              >
                {visibleReferenceGuides.map((guide) => (
                  <option key={guide.id} value={guide.id}>
                    {guide.label}
                  </option>
                ))}
              </select>
            </label>}
            {(modelGuideFamily === "shirt" || modelGuideFamily === "infant-shirt") && (
              <label className="min-w-0 text-[11px] font-semibold">
                Talle de referencia DTF
                <select
                  value={activeSize}
                  onChange={(event) => {
                    const nextSize = event.target.value;
                    if (selectedGuideId === `shirt-size-${activeSize.toLowerCase()}`) {
                      setSelectedGuideId(`shirt-size-${nextSize.toLowerCase()}`);
                    }
                    if (selectedGuideId === `infant-shirt-size-${activeSize.toLowerCase()}`) {
                      setSelectedGuideId(`infant-shirt-size-${nextSize.toLowerCase()}`);
                    }
                    setReferenceSize(nextSize);
                  }}
                  className="mt-0.5 w-full rounded-md border border-[#e2e4ed] bg-white px-1.5 py-1 text-xs"
                  aria-label="Talle de referencia de la guía"
                >
                  {sizeOptions.map((size) => <option key={size} value={size}>{size}</option>)}
                </select>
              </label>
            )}
            {modelGuideFamily === "cap" && (
              <label className="min-w-0 text-[11px] font-semibold">
                Tipo de gorra
                <select
                  value={capStyle}
                  onChange={(event) => setCapStyle(event.target.value)}
                  className="mt-0.5 w-full rounded-md border border-[#e2e4ed] bg-white px-1.5 py-1 text-xs"
                  aria-label="Tipo de gorra para guía DTF"
                >
                  <option value="baseball">Béisbol clásica</option>
                  <option value="fitted">Fitted</option>
                  <option value="trucker">Trucker</option>
                  <option value="bucket">Bucket hat</option>
                  <option value="beanie">Beanie</option>
                </select>
              </label>
            )}
            <label className="min-w-0 text-[11px] font-semibold">
              Unidad de medida
              <select
                value={measurementUnit}
                onChange={(event) => setMeasurementUnit(event.target.value)}
                className="mt-0.5 w-full rounded-md border border-[#e2e4ed] bg-white px-1.5 py-1 text-xs"
                aria-label="Unidad de medida"
              >
                <option value="cm">Centímetros (cm)</option>
                <option value="mm">Milímetros (mm)</option>
              </select>
            </label>
            {selectedGuide && activeDimensions && (
              <>
                {["width", "height"].map((axis) => {
                  const field = axis === "width" ? "widthMm" : "heightMm";
                  const bounds = getPrintGuideDimensionBounds(selectedGuide, axis);
                  const unitLabel = measurementUnit;
                  const factor = measurementUnit === "cm" ? 10 : 1;
                  return (
                    <label key={axis} className="min-w-0 text-[11px] font-semibold">
                      {axis === "width" ? `Ancho (${unitLabel})` : `Alto (${unitLabel})`}
                      <input
                        type="number"
                        inputMode="decimal"
                        min={bounds.min / factor}
                        max={bounds.max === undefined
                          ? undefined
                          : bounds.max / factor}
                        step={measurementUnit === "mm" ? "0.01" : "0.001"}
                        value={formatLength(activeDimensions[field], measurementUnit)}
                        onChange={(event) => updateGuideDimension(axis, event.target.value)}
                        className="mt-0.5 w-full rounded-md border border-[#e2e4ed] bg-white px-1.5 py-1 text-xs"
                        aria-label={axis === "width"
                          ? `Ancho de la guía en ${unitLabel}`
                          : `Alto de la guía en ${unitLabel}`}
                      />
                    </label>
                  );
                })}
              </>
            )}
            {selectedGuide && (
              <div className="col-span-full flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => centerSelectedDesign(false)}
                  disabled={!selectedGuideRect || !activeFabricCanvas?.getActiveObject?.()}
                  className="rounded-md border border-[#e2e4ed] px-2 py-1 text-[10px] font-bold disabled:opacity-50"
                >Centrar diseño seleccionado</button>
                {selectedGuideRect && <button
                  type="button"
                  onClick={() => centerSelectedDesign(true)}
                  disabled={!activeFabricCanvas?.getActiveObject?.() || !selectedGuideRect}
                  className="rounded-md bg-[#e8f4d0] px-2 py-1 text-[10px] font-bold disabled:opacity-50"
                >Ajustar diseño a la zona</button>}
              </div>
            )}
          </div>
          {modelGuideFamily === "shirt" && (
            <table className="mt-2 w-full text-left text-[10px]" aria-label="Recomendaciones DTF por talle adulto">
              <thead><tr><th>Talle</th><th>Ancho recomendado (cm)</th><th>Alto recomendado (cm)</th></tr></thead>
              <tbody>{ADULT_SHIRT_SIZE_RECOMMENDATIONS.map((row) => (
                <tr key={row.id} aria-current={activeSize === row.id ? "true" : undefined}>
                  <td>{row.label}</td>
                  <td>{formatLength(row.widthRangeMm[0], "cm")}{row.widthRangeMm[0] !== row.widthRangeMm[1] ? `–${formatLength(row.widthRangeMm[1], "cm")}` : ""}</td>
                  <td>{formatLength(row.heightRangeMm[0], "cm")}{row.heightRangeMm[0] !== row.heightRangeMm[1] ? `–${formatLength(row.heightRangeMm[1], "cm")}` : ""}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
          {modelGuideFamily === "infant-shirt" && (
            <table className="mt-2 w-full text-left text-[10px]" aria-label="Recomendaciones DTF por talle infantil">
              <thead><tr><th>Talle</th><th>Ancho recomendado (cm)</th><th>Alto recomendado (cm)</th></tr></thead>
              <tbody>{INFANT_SHIRT_SIZE_RECOMMENDATIONS.map((row) => (
                <tr key={row.id} aria-current={activeSize === row.id ? "true" : undefined}>
                  <td>{row.label}</td>
                  <td>{formatLength(row.widthRangeMm[0], "cm")}{row.widthRangeMm[0] !== row.widthRangeMm[1] ? `–${formatLength(row.widthRangeMm[1], "cm")}` : ""}</td>
                  <td>{formatLength(row.heightRangeMm[0], "cm")}{row.heightRangeMm[0] !== row.heightRangeMm[1] ? `–${formatLength(row.heightRangeMm[1], "cm")}` : ""}</td>
                </tr>
              ))}</tbody>
            </table>
          )}
          {modelGuideFamily === "infant-shirt" && childTable === "age-dimensions" && (
            <table className="mt-2 w-full text-left text-[10px]" aria-label="Ancho y alto de referencia por edad">
              <thead><tr><th>Edad · referencia previa</th><th>Ancho (cm)</th><th>Alto (cm)</th></tr></thead>
              <tbody>{CHILD_BODY_SIZE_REFERENCES.map((row) => (
                <tr key={row.id}><td>{row.label}</td><td>{formatLength(row.widthRangeMm[0], "cm")}–{formatLength(row.widthRangeMm[1], "cm")}</td><td>{formatLength(row.heightRangeMm[0], "cm")}–{formatLength(row.heightRangeMm[1], "cm")}</td></tr>
              ))}</tbody>
            </table>
          )}
          {modelGuideFamily === "infant-shirt" && childTable === "recommended-prints" && (
            <table className="mt-2 w-full text-left text-[10px]" aria-label="Tamaños previos por edad, pendientes de validación">
              <thead><tr><th>Referencia previa · edad</th><th>Ancho (cm)</th><th>Alto (cm)</th></tr></thead>
              <tbody>{CHILD_RECOMMENDED_PRINT_SIZES.map((row) => (
                <tr key={row.id}><td>{row.label}</td><td>{formatLength(row.widthMm, "cm")}</td><td>{formatLength(row.heightMm, "cm")}</td></tr>
              ))}</tbody>
            </table>
          )}
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-gray-600" aria-label="Referencia visual de áreas">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 border border-slate-500 bg-slate-100" aria-hidden="true" />
              Superficie completa de la prenda
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 border-2 border-[#64851c] bg-[#e8f4d0]" aria-hidden="true" />
              Zona de estampado
            </span>
          </div>
          <p className="mt-1 text-[10px] leading-relaxed text-gray-600">
            Vista centrada para comparar tamaño; la fuente no define una posición exacta sobre este modelo. Selecciona el diseño para moverlo, girarlo o ajustar sus proporciones; usa “Ajustar diseño a la zona” para encajarlo conservando la proporción.
            <span className="block font-semibold">No son medidas de fabricación verificadas.</span>
          </p>
          {!guideSurfaceVerified && (
            <p role="status" className="mt-1 rounded border border-amber-300 bg-amber-50 p-1.5 text-[10px] text-amber-900">
              Recomendación informativa: el catálogo no declara dimensiones físicas verificadas para esta superficie. No se dibuja ni se sincroniza una zona sobre el producto.
            </p>
          )}
          <p className="mt-1 text-[10px] text-gray-600">
            Técnica: {modelGuideFamily === "uvDtf" ? "UV DTF" : "DTF textil"}. Fuente: {" "}
            {selectedGuide?.source ? (
              <a href={selectedGuide.source} target="_blank" rel="noreferrer" className="underline">
                {selectedGuide.source.includes("/products/") ? "guía específica de gorras" : "guía general"}
              </a>
            ) : "referencia previa de ANATHEL, no incluida en la fuente cargada"}; recomendaciones orientativas almacenadas en mm.
          </p>
          {selectedGuide?.status === "unverified-legacy" && (
            <p role="status" className="mt-1 rounded border border-amber-300 bg-amber-50 p-1.5 text-[10px] text-amber-900">
              Este dato infantil procede de la guía previa de ANATHEL y no de la fuente DTF actual. Requiere validación antes de producción.
            </p>
          )}
          {selectedGuide?.status === "conflicting-reference" && (
            <p role="status" className="mt-1 rounded border border-amber-300 bg-amber-50 p-1.5 text-[10px] text-amber-900">
              La fuente publica dos recomendaciones contradictorias para este tipo de gorra. Se conservan ambas; valida la superficie del modelo antes de elegir.
            </p>
          )}
          {selectedGuide?.status === "reference-only" && (
            <p role="status" className="mt-1 rounded border border-amber-300 bg-amber-50 p-1.5 text-[10px] text-amber-900">
              Envoltura de referencia solamente. No se aplica sin circunferencia, altura útil y geometría verificadas para este modelo.
            </p>
          )}
        </section>
      )}
      {guideSurfaceVerified && (
        <p
          className="w-full text-center text-[10px] font-medium text-gray-600"
          aria-label="Dimensiones físicas de la superficie imprimible"
        >
          Superficie imprimible (referencia del catálogo):{" "}
          {formatLength(physicalDimensions.widthMm, measurementUnit)} ×{" "}
          {formatLength(physicalDimensions.heightMm, measurementUnit)} {measurementUnit}
        </p>
      )}
      {modelGuideFamily && !guideSurfaceVerified && !isProvisionalCatalogModel && (
        <p role="status" className="w-full rounded-lg border border-amber-300 bg-white px-2 py-1.5 text-center text-[10px] text-amber-900">
          El catálogo no informa dimensiones físicas para esta superficie. El lienzo 2D no está calibrado y no se mostrarán guías con medidas supuestas.
        </p>
      )}
      {modelGuideFamily === "uvDtf" && (
        <details className="w-full rounded-lg border border-[#e2e4ed] bg-white p-2 text-[10px] text-gray-700">
          <summary className="cursor-pointer font-bold">Registrar datos físicos del producto</summary>
          <p className="mt-1 text-amber-900">
            Datos de referencia aportados por el usuario. No verifican la geometría ni habilitan una zona sobre el modelo 3D.
          </p>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {[
              ["widthMm", "Ancho imprimible"],
              ["heightMm", "Alto imprimible"],
              ["diameterMm", "Diámetro"],
              ["circumferenceMm", "Circunferencia"],
              ["printableHeightMm", "Altura útil"],
              ["edgeMarginMm", "Distancia a bordes"],
            ].map(([field, label]) => (
              <label key={field} className="font-semibold">
                {label} ({measurementUnit})
                <input
                  type="number"
                  min="0"
                  step={measurementUnit === "cm" ? "0.001" : "0.01"}
                  value={surfaceMeasurements[field] == null
                    ? ""
                    : formatLength(surfaceMeasurements[field], measurementUnit)}
                  onChange={(event) => updateSurfaceMeasurement(field, event.target.value)}
                  aria-label={`${label} (${measurementUnit})`}
                  className="mt-0.5 w-full rounded-md border border-[#e2e4ed] bg-white px-1.5 py-1 text-xs"
                />
              </label>
            ))}
          </div>
          <fieldset className="mt-2">
            <legend className="font-semibold">Superficies declaradas para registro</legend>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {[["front", "Frontal"], ["back", "Trasera"], ["side", "Lateral"], ["wrap", "Envolvente"]].map(([id, label]) => (
                <label key={id} className="inline-flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={Boolean(surfaceMeasurements.printableSurfaces?.[id])}
                    onChange={(event) => setSurfaceMeasurements((current) => ({
                      ...current,
                      printableSurfaces: { ...current.printableSurfaces, [id]: event.target.checked },
                    }))}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="mt-2 block font-semibold">
            Zonas excluidas (asas, tapas, uniones, curvaturas u otras)
            <textarea
              value={surfaceMeasurements.excludedZones || ""}
              onChange={(event) => setSurfaceMeasurements((current) => ({ ...current, excludedZones: event.target.value }))}
              rows={2}
              className="mt-0.5 w-full rounded-md border border-[#e2e4ed] bg-white px-1.5 py-1 text-xs"
              aria-label="Zonas excluidas del estampado"
            />
          </label>
        </details>
      )}
      {isProvisionalCatalogModel && (
        <section role="status" className="w-full rounded-lg border border-amber-400 bg-amber-50 p-2 text-[10px] leading-relaxed text-amber-950" aria-label="Estado provisional del producto">
          <p className="font-black">PROVISIONAL — MEDIDAS Y GEOMETRÍA PENDIENTES DE VALIDACIÓN DEL FABRICANTE.</p>
          <p>Edición 2D de referencia sin escala física. La representación circular procede de una superficie declarada y no confirma el contorno de corte ni una salida circular de producción.</p>
        </section>
      )}
      {isProvisionalAluminum && (
        <section className="w-full rounded-lg border border-amber-400 bg-amber-50 p-2 text-[10px] leading-relaxed text-amber-950" aria-label="Estado provisional de placa de aluminio">
          <p className="font-black">PROVISIONAL — MEDIDAS Y GEOMETRÍA PENDIENTES DE VALIDACIÓN DEL FABRICANTE.</p>
          <p>Este lienzo 2D no está calibrado. La proporción 2:3 y las esquinas redondeadas son solo una representación visual; 200 × 300 mm son dimensiones de referencia, no verificadas.</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="font-semibold">Sangrado orientativo (mm)
              <select value={referenceBleedMm} onChange={(event) => setReferenceBleedMm(Number(event.target.value))} className="mt-0.5 block w-full rounded border border-amber-300 bg-white px-2 py-1">
                <option value={2}>2 mm</option><option value={3}>3 mm</option>
              </select>
            </label>
            <label className="font-semibold">Margen seguro orientativo (mm)
              <select value={referenceSafeMarginMm} onChange={(event) => setReferenceSafeMarginMm(Number(event.target.value))} className="mt-0.5 block w-full rounded border border-amber-300 bg-white px-2 py-1">
                <option value={3}>3 mm</option><option value={4}>4 mm</option><option value={5}>5 mm</option>
              </select>
            </label>
          </div>
          <p className="mt-1">Guías esquemáticas calculadas sobre dimensiones de referencia. No representan corte ni área imprimible verificados; confirmar con el proveedor.</p>
        </section>
      )}
      {!guides.length && modelGuideFamily !== "infant-shirt" && guideSurfaceVerified && (
        <label className="w-full text-center text-[10px] font-semibold text-gray-700">
          Unidad de medida
          <select
            value={measurementUnit}
            onChange={(event) => setMeasurementUnit(event.target.value)}
            className="ml-2 rounded-md border border-[#e2e4ed] bg-white px-2 py-1 text-xs"
            aria-label="Unidad de medida"
          >
            <option value="cm">cm</option>
            <option value="mm">mm</option>
          </select>
        </label>
      )}
      <div
        ref={frameRef}
        data-testid="printable-surface-frame"
        className="relative overflow-hidden border border-slate-400 bg-slate-100 shadow-inner"
        style={{
          width: width * displayScale,
          height: height * displayScale,
          borderRadius: isCircular ? "50%" : "12px",
          clipPath: isSpecialShape
            ? "polygon(8% 25%, 24% 6%, 52% 10%, 78% 4%, 94% 28%, 88% 62%, 70% 88%, 42% 94%, 16% 82%, 4% 58%)"
            : undefined,
        }}
      >
        <div
          className="absolute left-0 top-0"
          style={{
            width,
            height,
            transform: `scale(${displayScale})`,
            transformOrigin: "top left",
          }}
        >
          {isTshirt ? (
            <div className="pointer-events-none absolute inset-0">
              <svg viewBox="0 0 810 810" className="h-full w-full">
                <path d={svgPath} fill={tshirtColor} stroke="rgba(82,107,58,0.14)" strokeWidth="1" />
              </svg>
            </div>
          ) : (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-1 text-center text-[#73815f]">
              <span className="text-[11px] font-semibold">{surface?.label || "Área de impresión"}</span>
            </div>
          )}
          {isProvisionalAluminum && (
            <svg
              className="pointer-events-none absolute inset-0 z-20 h-full w-full"
              viewBox={`0 0 ${width} ${height}`}
              role="img"
              aria-label="Guías orientativas, no verificadas"
            >
              <rect
                x={referenceBleedMm * width / 200}
                y={referenceBleedMm * height / 300}
                width={width * (1 - 2 * referenceBleedMm / 200)}
                height={height * (1 - 2 * referenceBleedMm / 300)}
                fill="none" stroke="#d97706" strokeDasharray="8 5" strokeWidth="2"
              />
              <rect
                x={(referenceBleedMm + referenceSafeMarginMm) * width / 200}
                y={(referenceBleedMm + referenceSafeMarginMm) * height / 300}
                width={width * (1 - 2 * (referenceBleedMm + referenceSafeMarginMm) / 200)}
                height={height * (1 - 2 * (referenceBleedMm + referenceSafeMarginMm) / 300)}
                fill="none" stroke="#64851c" strokeDasharray="5 4" strokeWidth="2"
              />
            </svg>
          )}
          <canvas
            ref={canvasRef}
            className="absolute inset-0 z-10"
            width={width}
            height={height}
          />
          {guidesVisible && guideRects.length > 0 && (
            <svg
              className="pointer-events-none absolute inset-0 z-20 h-full w-full"
              viewBox={`0 0 ${width} ${height}`}
              aria-hidden="true"
            >
              {guideRects.map(({ guide, rect }) => {
                const isSelected = guide.id === selectedGuide?.id;
                const stroke = isSelected ? "#64851c" : "#858b99";
                return (
                  <g key={guide.id}>
                    <rect
                      x={rect.x}
                      y={rect.y}
                      width={rect.width}
                      height={rect.height}
                      fill={isSelected ? "rgba(163,214,53,0.24)" : "transparent"}
                      stroke={stroke}
                      strokeWidth={(isSelected ? 2.5 : 1.5) / displayScale}
                      strokeDasharray={`${8 / displayScale} ${5 / displayScale}`}
                    />
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      </div>
      {guidesVisible && selectedGuideRect?.exceedsSurface && (
        <p role="status" className="text-[10px] font-semibold text-amber-700">
          La guía supera las dimensiones físicas de esta superficie.
        </p>
      )}
    </div>
  );
};

export default TshirtCanvas;
