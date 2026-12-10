import { Suspense, useState, useEffect, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { Provider, useDispatch, useSelector } from "react-redux";
import { Canvas } from "@react-three/fiber";
import { OrbitControls, Loader } from "@react-three/drei";
import { motion, AnimatePresence } from "framer-motion";

import designerStore                 from "../designer/store/designerStore.js";
import {
  setSelectedProductRef,
  setSelectedSurfaceId,
  setSelectedView,
  setTshirtColor,
  setSelectedCatalogProductId,
  setSelectedSize,
} from "../designer/store/designerSlice.js";
import { CanvasProvider, useCanvas } from "../designer/hooks/useCanvas.jsx";
import { useCanvasTextureSync }      from "../designer/hooks/useCanvasTextureSync.jsx";
import { usePatternTextureSync }     from "../designer/hooks/usePatternTextureSync.jsx";
import { TshirtModel }               from "../designer/components/TshirtModel.jsx";
import UniversalProductModel         from "../designer/components/UniversalProductModel.jsx";
import {
  CapProductModel,
  PlateProductModel,
} from "../designer/components/ProductModelPreview.jsx";
import { getProductPreviewKind } from "../designer/utils/productModelPreviewUtils.js";
import TshirtCanvas                  from "../designer/components/TshirtCanvas.jsx";
import PatternEditor                 from "../designer/components/PatternEditor.jsx";
import DesignTools                   from "../designer/components/DesignTools.jsx";
import InformationalProductModels   from "../designer/components/InformationalProductModels.jsx";
import SizeSelectorModal             from "../designer/components/SizeSelectorModal.jsx";
import { TSHIRT_TYPES }              from "../designer/constants/designConstants.js";
import { TSHIRT_PATTERN }             from "../designer/constants/garmentPatterns.js";
import { listProductModels, splitProductModelsByCatalogStatus } from "../designer/utils/designerApi.js";
import { IMAGE_TRANSFORM_PROPERTIES } from "../designer/utils/imageTransformUtils.js";
import { getProductSurfaces }         from "../designer/utils/surfaceUtils.js";
import StudioOnboarding              from "../components/StudioOnboarding.jsx";

const PROVISIONAL_ALUMINUM_MODEL = {
  id: "aluminum-rect-20x30-provisional",
  name: "Placa rectangular de aluminio 20 × 30 cm — PROVISIONAL",
  category: "placas-aluminio",
  provisional: true,
  productionEnabled: false,
  print_surfaces: [{
    id: "face",
    label: "Cara frontal · referencia visual 2:3",
    physicalDimensionsVerified: false,
    designAspectRatio: 2 / 3,
    geometryVerified: false,
    cornerRadiusVerified: false,
  }],
};

// Local visual fallback only. Physical dimensions remain unknown.
const PROVISIONAL_PLATE_FALLBACK = {
  id: "plate-standard",
  name: "Plato estándar — PROVISIONAL",
  category: "sublimacion",
  uiCategory: "platos",
  provisional: true,
  productionEnabled: false,
  provisionalProductKind: "plate",
  print_surfaces: [{
    id: "top",
    label: "Cara superior · referencia visual",
    shape: "circle",
    designAspectRatio: 1,
    physicalDimensionsVerified: false,
    geometryVerified: false,
  }],
};

const PROVISIONAL_CAP_FALLBACK = {
  id: "cap-standard",
  name: "Gorra de béisbol — PROVISIONAL",
  category: "accesorios",
  uiCategory: "gorras",
  provisional: true,
  productionEnabled: false,
  geometryVerified: true,
  modelAsset: "/3models/red-baseball-cap.glb",
  print_surfaces: [{
    id: "front-panel",
    label: "Panel frontal",
    designAspectRatio: 11 / 8,
    physicalDimensionsVerified: false,
    geometryVerified: true,
  }],
};

const PROVISIONAL_PLATE_VARIANTS = [
  {
    ...PROVISIONAL_PLATE_FALLBACK,
    id: "plate-square-standard",
    name: "Plato cuadrado — PROVISIONAL",
    geometryShape: "square",
    print_surfaces: [{
      ...PROVISIONAL_PLATE_FALLBACK.print_surfaces[0],
      shape: "square",
    }],
  },
  {
    ...PROVISIONAL_PLATE_FALLBACK,
    id: "plate-rectangular-standard",
    name: "Plato rectangular — PROVISIONAL",
    geometryShape: "rectangle",
    print_surfaces: [{
      ...PROVISIONAL_PLATE_FALLBACK.print_surfaces[0],
      shape: "rectangle",
      designAspectRatio: 3 / 2,
    }],
  },
  {
    ...PROVISIONAL_PLATE_FALLBACK,
    id: "plate-special-standard",
    name: "Plato de forma especial — PROVISIONAL",
    geometryShape: "special",
    print_surfaces: [{
      ...PROVISIONAL_PLATE_FALLBACK.print_surfaces[0],
      shape: "special",
      designAspectRatio: 1.2,
    }],
  },
];

const FALLBACK_PRODUCT_MODELS = ([{
  id: "tee-classic",
  name: "Remera clásica",
  category: "textil",
  print_surfaces: [
    { id: "front", label: "Frente" },
    { id: "back", label: "Espalda" },
  ],
}, PROVISIONAL_ALUMINUM_MODEL, PROVISIONAL_PLATE_FALLBACK, ...PROVISIONAL_PLATE_VARIANTS, PROVISIONAL_CAP_FALLBACK]).map((model) => ({
  ...model,
  demoOnly: true,
  provisional: true,
  productionEnabled: false,
}));

function withProvisionalAluminumModel(models) {
  return [
    ...models.filter((model) => model.id !== PROVISIONAL_ALUMINUM_MODEL.id),
    PROVISIONAL_ALUMINUM_MODEL,
  ];
}

function markProvisionalPlateModel(model) {
  const surfaces = getProductSurfaces(model);
  if (!surfaces.length) return model;
  return {
    ...model,
    name: /provisional/i.test(model.name || "") ? model.name : `${model.name || model.id} — PROVISIONAL`,
    provisional: true,
    productionEnabled: false,
    provisionalProductKind: "plate",
    uiCategory: "platos",
    print_surfaces: surfaces.map((surface) => ({
      ...surface,
      shape: surface.shape || model.geometryShape || "circle",
      physicalDimensionsVerified: false,
      geometryVerified: false,
      ...(surface.diameterMm ? { designAspectRatio: 1 } : {}),
    })),
  };
}

function withProvisionalCatalogModels(models) {
  return withProvisionalAluminumModel(models).map((model) => {
    const identity = `${model.id || ""} ${model.name || ""}`.toLowerCase();
    if (model.id === "plate-standard" || /\bplato\b|\bplate\b/.test(identity)) {
      return markProvisionalPlateModel(model);
    }
    return model;
  });
}

function getProductColorOptions(model) {
  return (Array.isArray(model?.variant_schema?.colors)
    ? model.variant_schema.colors
    : []
  ).map((color) => {
    if (typeof color === "string") return { value: color, label: color };
    const value = color?.hex || color?.value || color?.id;
    return value ? { value, label: color.name || color.label || value } : null;
  }).filter(Boolean);
}

function getProductModelGroups(models) {
  const groups = new Map();
  models.forEach((model) => {
    const category = model.uiCategory || model.category || "otros";
    groups.set(category, [...(groups.get(category) || []), model]);
  });
  const categoryLabels = {
    textil: "Prendas",
    sublimacion: "Sublimables",
    accesorios: "Accesorios",
    "placas-aluminio": "Placas de aluminio",
    platos: "Platos para sublimación",
  };
  return [...groups].map(([category, groupedModels]) => ({
    label: categoryLabels[category] || category,
    models: groupedModels,
  }));
}

function ProductPreview({
  model,
  tshirtColor,
  frontTexture,
  backTexture,
  pieceTextures,
  fabricFinish,
  onViewChange,
}) {
  const isTshirt = model?.id === "tee-classic";
  const previewKind = getProductPreviewKind(model);

  if (!isTshirt && previewKind) {
    return (
      <Canvas camera={{ position: [0, 0.35, previewKind === "cap" ? 3.3 : 3.8], fov: 45 }}>
        <ambientLight intensity={1.1} />
        <directionalLight position={[4, 6, 5]} intensity={1.4} />
        <directionalLight position={[-4, 2, -3]} intensity={0.55} />
        <OrbitControls enableZoom minDistance={2.2} maxDistance={8} target={[0, 0, 0]} />
        <Suspense fallback={null}>
          {previewKind === "plate"
            ? <PlateProductModel model={model} designTexture={frontTexture} />
            : <CapProductModel designTexture={frontTexture} />}
        </Suspense>
      </Canvas>
    );
  }

  if (!isTshirt) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-white p-4 sm:p-8">
        <UniversalProductModel model={model} />
      </div>
    );
  }

  return (
    <Canvas camera={{ position: [0, 0.25, 8], fov: 45 }}>
      <ambientLight intensity={0.75} />
      <directionalLight position={[5, 5, 5]} intensity={1.1} />
      <directionalLight position={[-5, 2, -3]} intensity={0.45} color="#fff4e6" />
      <OrbitControls enableZoom minDistance={2.2} maxDistance={12} />
      <Suspense fallback={null}>
        <TshirtModel
          tshirtColor={tshirtColor}
          designTexture={frontTexture}
          designTextureBack={backTexture}
          pieceTextures={pieceTextures}
          fabricFinish={fabricFinish}
          onViewChange={onViewChange}
        />
      </Suspense>
    </Canvas>
  );
}

function ViewModeToggle({ value, onChange }) {
  return (
    <div role="group" aria-label="Modo de vista: Sewing Pattern, Split y 3D" className="flex items-center gap-1 rounded-xl border border-[#e2e4ed] bg-white p-1">
      <button
        type="button"
        aria-pressed={value === "pattern"}
        onClick={() => onChange("pattern")}
        className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${value === "pattern" ? "bg-[#e8f4d0] text-gray-900" : "text-gray-600 hover:bg-lime-50"}`}
      >
        Sewing Pattern
      </button>
      <button
        type="button"
        aria-pressed={value === "split"}
        onClick={() => onChange("split")}
        className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${value === "split" ? "bg-[#e8f4d0] text-gray-900" : "text-gray-600 hover:bg-lime-50"}`}
      >
        Split
      </button>
      <button
        type="button"
        aria-pressed={value === "3d"}
        onClick={() => onChange("3d")}
        className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${value === "3d" ? "bg-[#e8f4d0] text-gray-900" : "text-gray-600 hover:bg-lime-50"}`}
      >
        3D
      </button>
    </div>
  );
}

// Detecta el breakpoint real: los layouts desktop y mobile NO deben montarse
// ambos a la vez (aunque uno esté oculto con CSS), porque cada layout registra
// sus propios canvas de Fabric como frontCanvas/backCanvas en el contexto y el
// último en montar gana — haciendo que las imágenes de la biblioteca se peguen
// en un canvas invisible en lugar del 2D que el usuario está viendo.
function useIsDesktop() {
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(min-width: 768px)").matches,
  );
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const onChange = (e) => setIsDesktop(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return isDesktop;
}

function DesignerContent() {
  const isDesktop    = useIsDesktop();
  const [searchParams] = useSearchParams();
  const dispatch     = useDispatch();
  const tshirtColor  = useSelector((s) => s.designer.tshirtColor);
  const selectedView = useSelector((s) => s.designer.selectedView);
  const selectedType = useSelector((s) => s.designer.selectedType);
  const selectedProductRef = useSelector((s) => s.designer.selectedProductRef);
  const selectedSurfaceId = useSelector((s) => s.designer.selectedSurfaceId);
  const { frontCanvas, backCanvas, setSelectedObject } = useCanvas();
  const [productModels, setProductModels] = useState(FALLBACK_PRODUCT_MODELS);
  const [informationalModels, setInformationalModels] = useState([]);
  const [usingFallbackModels, setUsingFallbackModels] = useState(true);
  const [modelsError, setModelsError] = useState("");
  const [sourceDesign, setSourceDesign] = useState(null);
  const [canvasGeneration, setCanvasGeneration] = useState(0);
  const [selectedPatternPieceId, setSelectedPatternPieceId] = useState("front");
  const [patternUnit, setPatternUnit] = useState("cm");
  const [patternZoom, setPatternZoom] = useState(1);
  const [fabricFinish, setFabricFinish] = useState("cotton");
  const [patternCanvases, setPatternCanvases] = useState({});
  const [printGuideSettings, setPrintGuideSettings] = useState({});
  const [editorLayer, setEditorLayer] = useState("pattern");
  const [viewMode, setViewMode] = useState("split");
  const handlePatternCanvasReady = useCallback((pieceId, canvas) => {
    setPatternCanvases((current) => {
      if (canvas && current[pieceId] === canvas) return current;
      if (!canvas && !current[pieceId]) return current;
      const next = { ...current };
      if (canvas) next[pieceId] = canvas;
      else delete next[pieceId];
      return next;
    });
  }, []);
  const requestedProductRef = searchParams.get("productRef");
  const requestedCatalogProductId = searchParams.get("catalogProductId");
  const requestedSize = searchParams.get("size");
  const requestedColor = searchParams.get("color");
  const reportCanvasError = useCallback((error) => {
    setModelsError(`No se pudo restaurar esta superficie: ${error.message}`);
  }, []);

  useEffect(() => {
    if (requestedCatalogProductId) {
      dispatch(setSelectedCatalogProductId(requestedCatalogProductId));
    }
    if (requestedSize) dispatch(setSelectedSize(requestedSize));
    if (requestedColor && /^#[0-9a-f]{6}$/i.test(requestedColor)) {
      dispatch(setTshirtColor(requestedColor));
    }
  }, [dispatch, requestedCatalogProductId, requestedColor, requestedSize]);

  useEffect(() => {
    let active = true;
    listProductModels({ includeDrafts: true })
      .then((models) => {
        if (!active) return;
        const { operational, informational } = splitProductModelsByCatalogStatus(models);
        setInformationalModels(informational);
        if (!operational.length) {
          setProductModels(FALLBACK_PRODUCT_MODELS);
          setUsingFallbackModels(true);
          setModelsError(
            informational.length
              ? `No hay modelos activos habilitados. ${informational.length} modelo(s) del catálogo siguen como borradores.`
              : "No hay modelos activos habilitados.",
          );
          return;
        }
        const availableModels = withProvisionalCatalogModels(operational);
        setProductModels(availableModels);
        setUsingFallbackModels(false);
        setModelsError("");
        const requestedModel = requestedProductRef
          ? availableModels.find((model) => model.id === requestedProductRef)
          : null;
        if (requestedModel) {
          const requestedSurfaces = getProductSurfaces(requestedModel);
          dispatch(setSelectedProductRef(requestedModel.id));
          dispatch(setSelectedSurfaceId(requestedSurfaces[0]?.id || ""));
          dispatch(setSelectedView("front"));
          setEditorLayer(requestedModel.id === "tee-classic" ? "pattern" : "surfaces");
        }
      })
      .catch((error) => {
        if (active) {
          setInformationalModels([]);
          setUsingFallbackModels(true);
          setModelsError(`No se pudieron cargar los modelos del catálogo: ${error.message}`);
        }
      });
    return () => { active = false; };
  }, [dispatch, requestedProductRef]);

  const productModel = productModels.find((model) => model.id === selectedProductRef) || productModels[0];
  const productModelGroups = getProductModelGroups(productModels);
  const enabledCatalogModels = productModels.filter((model) => Number(model.active) === 1
    && model.catalog_status === "production_enabled");
  const surfaces = getProductSurfaces(productModel);
  const selectedSurface = surfaces.find((surface) => surface.id === selectedSurfaceId) || surfaces[0];
  const isTshirt = productModel?.id === "tee-classic";
  const { designTextureFront, designTextureBack, manualTriggerSync } =
    useCanvasTextureSync({ frontCanvas, backCanvas });
  const { pieceTextures, manualSyncPiece, textureErrors } = usePatternTextureSync(patternCanvases);
  const colorOptions = getProductColorOptions(productModel);
  const isPatternMode = viewMode === "pattern";
  const isSplitMode = viewMode === "split";
  const show3D = isSplitMode || viewMode === "3d";
  const show2D = isSplitMode || isPatternMode;
  const hasPatternPending = productModel?.category === "textil" && !isTshirt;
  const showBothLegacySurfaces = isDesktop && show2D && isTshirt && editorLayer === "surfaces";
  const activeEditorCanvas = isTshirt && editorLayer === "pattern"
    ? patternCanvases[selectedPatternPieceId] || null
    : undefined;
  const activeEditorCanvasKey = isTshirt && editorLayer === "pattern"
    ? selectedPatternPieceId
    : undefined;

  const manualSync = (view) => {
    const target = view || (
      isTshirt && editorLayer === "pattern" ? selectedPatternPieceId : selectedView
    );
    if (patternCanvases[target]) return manualSyncPiece(target);
    return manualTriggerSync(target);
  };

  const handleSurfaceChange = (surface, index) => {
    setSelectedObject(null);
    dispatch(setSelectedSurfaceId(surface.id));
    dispatch(setSelectedView(index === 1 ? "back" : "front"));
  };

  const activateSurface = (surface, index) => {
    dispatch(setSelectedSurfaceId(surface.id));
    dispatch(setSelectedView(index === 1 ? "back" : "front"));
  };

  const handleProductChange = (productRef) => {
    if (productRef === selectedProductRef) return;
    setSelectedObject(null);
    const activeCanvas = selectedView === "front" ? frontCanvas : backCanvas;
    if (activeCanvas) {
      setSourceDesign({
        json: activeCanvas.toJSON(IMAGE_TRANSFORM_PROPERTIES),
        width: activeCanvas.width,
        height: activeCanvas.height,
      });
    }
    const nextProduct = productModels.find((model) => model.id === productRef);
    const nextSurface = getProductSurfaces(nextProduct)[0];
    const nextColors = getProductColorOptions(nextProduct);
    if (nextColors.length && !nextColors.some((color) => color.value === tshirtColor)) {
      dispatch(setTshirtColor(nextColors[0].value));
    }
    dispatch(setSelectedProductRef(productRef));
    dispatch(setSelectedSurfaceId(nextSurface?.id || ""));
    dispatch(setSelectedView("front"));
    setEditorLayer(productRef === "tee-classic" ? "pattern" : "surfaces");
  };
  const handleProjectLoad = () => {
    setSelectedObject(null);
    setSourceDesign(null);
    setCanvasGeneration((generation) => generation + 1);
  };
  const handlePrintGuideSettingsChange = useCallback((key, settings) => {
    setPrintGuideSettings((current) => ({ ...current, [key]: settings }));
  }, []);
  const handleGarmentDesignerLoad = (config) => {
    if (!config || config.patternId !== TSHIRT_PATTERN.id) {
      setEditorLayer("surfaces");
      return;
    }
    setPatternUnit(["mm", "cm"].includes(config.unit) ? config.unit : "cm");
    setViewMode(["pattern", "split", "3d"].includes(config.viewMode) ? config.viewMode : "split");
    setSelectedPatternPieceId(
      TSHIRT_PATTERN.pieces.some((piece) => piece.id === config.selectedPieceId)
        ? config.selectedPieceId
        : "front",
    );
    setFabricFinish(config.fabricFinish === "sports" ? "sports" : "cotton");
    setPatternZoom(
      Number.isFinite(Number(config.zoom))
        ? Math.max(0.75, Math.min(1.5, Number(config.zoom)))
        : 1,
    );
    setEditorLayer(config.editorLayer === "surfaces" ? "surfaces" : "pattern");
  };
  const handleProductColorChange = (color) => dispatch(setTshirtColor(color));
  const [toolsOpen, setToolsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const canEditSurfaces = surfaces.length > 0 && surfaces.length <= 2;

  // Modal de talle — montado SIEMPRE a nivel de página (fuera de paneles con
  // overflow/transform) para que quede adelante del 3D y nunca quede inaccesible.
  // Tanto el botón flotante mobile como el panel de herramientas disparan "studio:addToCart".

  const handleViewChange = (view) => {
    if (["front", "back", "sleeve-left", "sleeve-right"].includes(view)) {
      setSelectedObject(null);
      setSelectedPatternPieceId(view);
      setEditorLayer("pattern");
    }
    if (view === "sleeve-left" || view === "sleeve-right") return;
    const index = view === "back" ? 1 : 0;
    if (isTshirt) setSelectedPatternPieceId(view === "back" ? "back" : "front");
    if (surfaces[index]) handleSurfaceChange(surfaces[index], index);
  };

  const garmentDesignerConfig = {
    unit: patternUnit,
    viewMode,
    selectedPieceId: selectedPatternPieceId,
    fabricFinish,
    zoom: patternZoom,
    editorLayer,
  };
  const renderLegacySurfaces = () => (
    <div className={`flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-auto p-2 ${
      showBothLegacySurfaces ? "" : "items-center justify-center"
    }`}>
      {surfaces.length === 0 && (
        <p role="status" className="max-w-sm rounded-xl border border-[#e2e4ed] bg-white p-4 text-center text-sm text-gray-700">
          Este modelo no informa superficies imprimibles físicas. No se mostrarán guías hasta que el catálogo las defina.
        </p>
      )}
      {hasPatternPending && (
        <p role="status" className="max-w-sm rounded-xl border border-amber-300 bg-white p-4 text-center text-sm text-gray-700">
          El patrón por piezas de {productModel.name} está pendiente; aquí se editan únicamente superficies informadas por el catálogo.
        </p>
      )}
      {surfaces.length > 2 && (
        <p role="status" className="max-w-sm rounded-xl border border-amber-300 bg-white p-4 text-center text-sm text-gray-700">
          Este modelo informa {surfaces.length} superficies. La edición simultánea de más de dos está pendiente.
        </p>
      )}
      {canEditSurfaces && (
        <div
          className={showBothLegacySurfaces
            ? "grid min-h-0 min-w-0 w-full flex-1 gap-2 overflow-auto"
            : "flex flex-col items-center"}
          style={showBothLegacySurfaces ? {
            gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 360px), 1fr))",
            gridAutoRows: "minmax(330px, 1fr)",
          } : undefined}
        >
        {surfaces.map((surface, index) => {
        const visible = showBothLegacySurfaces || selectedSurface?.id === surface.id;
        const editorVisible = editorLayer === "surfaces" && visible;
        return (
          <div
            key={`${surface.id}-${canvasGeneration}`}
            className={`surface-canvas-card min-h-0 min-w-0 ${editorVisible ? "flex" : "hidden"} ${
              showBothLegacySurfaces ? "flat-surface-card w-full flex-col" : "shrink-0"
            }`}
            onPointerDownCapture={() => activateSurface(surface, index)}
          >
            {(showBothLegacySurfaces || surfaces.length > 1) && (
              <button
                type="button"
                onClick={() => handleSurfaceChange(surface, index)}
                aria-pressed={selectedSurface?.id === surface.id}
                className={`flat-surface-heading mb-2 rounded-lg px-3 py-1.5 text-xs font-bold ${
                  selectedSurface?.id === surface.id ? "bg-[#e8f4d0] text-gray-900" : "bg-white text-gray-600"
                }`}
              >
                {surface.label || surface.id}
              </button>
            )}
            <div className={`glass-panel min-h-0 overflow-hidden border border-white/8 ${
              showBothLegacySurfaces ? "flex flex-1 items-center justify-center rounded-2xl" : "rounded-3xl"
            }`}>
              <TshirtCanvas
                svgPath={index === 1
                  ? TSHIRT_TYPES[selectedType]?.backPath || TSHIRT_TYPES["crew-neck"].backPath
                  : TSHIRT_TYPES[selectedType]?.frontPath || TSHIRT_TYPES["crew-neck"].frontPath}
                view={index === 1 ? "back" : "front"}
                model={productModel}
                surface={surface}
                initialDesign={sourceDesign}
                layoutMode={showBothLegacySurfaces ? "flat" : "combined"}
                onLoadError={reportCanvasError}
                guideSettings={printGuideSettings}
                onGuideSettingsChange={handlePrintGuideSettingsChange}
              />
            </div>
          </div>
        );
        })}
        </div>
      )}
      {canEditSurfaces && (
        <p className="text-center text-[10px] text-gray-600">
          Superficies imprimibles informadas por el catálogo · no equivalen a un patrón de confección.
        </p>
      )}
    </div>
  );
  const render2DWorkspace = (mobile = false) => (
    <section
      className={`flex min-h-0 min-w-0 flex-col gap-2 overflow-hidden ${
        !show2D ? "hidden" : mobile && isSplitMode ? "flex-[1.25]" : mobile ? "flex-1" : isSplitMode ? "flex-[1.15]" : "flex-1"
      }`}
      aria-label="Editor bidimensional"
    >
      {isTshirt && (
        <div className="flex shrink-0 items-center justify-between gap-2 rounded-xl border border-[#e2e4ed] bg-white p-1.5">
          <span className="px-1 text-[10px] font-bold text-gray-700">Editar</span>
          <div className="flex gap-1">
            <button
              type="button"
              aria-pressed={editorLayer === "pattern"}
              onClick={() => setEditorLayer("pattern")}
              className={`rounded-lg px-2 py-1.5 text-[10px] font-bold ${
                editorLayer === "pattern" ? "bg-[#e8f4d0] text-gray-900" : "text-gray-600"
              }`}
            >
              Piezas del patrón
            </button>
            <button
              type="button"
              aria-pressed={editorLayer === "surfaces"}
              onClick={() => setEditorLayer("surfaces")}
              className={`rounded-lg px-2 py-1.5 text-[10px] font-bold ${
                editorLayer === "surfaces" ? "bg-[#e8f4d0] text-gray-900" : "text-gray-600"
              }`}
            >
              Estampado catálogo
            </button>
          </div>
        </div>
      )}
      {isTshirt && (
        <div className={`min-h-0 flex-1 overflow-hidden ${editorLayer === "pattern" ? "flex" : "hidden"}`}>
          <PatternEditor
            activePieceId={selectedPatternPieceId}
            onActivePieceChange={setSelectedPatternPieceId}
            onCanvasReady={handlePatternCanvasReady}
            fabricColor={tshirtColor}
            unit={patternUnit}
            onUnitChange={setPatternUnit}
            zoom={patternZoom}
            onZoomChange={setPatternZoom}
            canvasGeneration={canvasGeneration}
            onLoadError={reportCanvasError}
          />
        </div>
      )}
      <div className={`min-h-0 flex-1 overflow-hidden ${!isTshirt || editorLayer === "surfaces" ? "flex" : "hidden"}`}>
        {renderLegacySurfaces()}
      </div>
    </section>
  );
  const render3DWorkspace = (mobile = false) => {
    const isPatternTextureActive = isTshirt && editorLayer === "pattern";
    return (
      <section
        className={`relative min-h-0 min-w-0 overflow-hidden isolate ${
          !show3D ? "hidden" : mobile && isSplitMode ? "flex-[0.75]" : !mobile && isSplitMode ? "flex-[0.85]" : "flex-1"
        }`}
        aria-label="Vista tridimensional"
      >
        <ProductPreview
          model={productModel}
          tshirtColor={tshirtColor}
          frontTexture={isPatternTextureActive ? pieceTextures.front || designTextureFront : designTextureFront}
          backTexture={isPatternTextureActive ? pieceTextures.back || designTextureBack : designTextureBack}
          pieceTextures={isPatternTextureActive ? pieceTextures : {}}
          fabricFinish={fabricFinish}
          onViewChange={handleViewChange}
        />
        {isTshirt && (
          <p className="pointer-events-none absolute bottom-2 left-2 right-2 z-10 rounded-lg border border-amber-300 bg-white/90 p-2 text-center text-[9px] leading-relaxed text-gray-700">
            El modelo muestra una proyección gráfica en frente, espalda y mangas; no valida la geometría del patrón, escala ni calce. Cuello y etiqueta interior no tienen superficie 3D asignada. El acabado de tela es visual.
          </p>
        )}
        {Object.values(textureErrors)[0] && (
          <p role="status" className="absolute left-2 top-10 z-10 rounded-lg border border-red-300 bg-white p-2 text-[10px] text-red-800">
            No se sincronizó una textura del patrón: {Object.values(textureErrors)[0]}
          </p>
        )}
        {isTshirt && !mobile && (
          <Loader
            containerStyles={{ position: "absolute", inset: 0, background: "rgba(255,255,255,0.9)" }}
            dataStyles={{ color: "#526b18", fontSize: "12px" }}
            barStyles={{ backgroundColor: "#a3d635", height: "2px" }}
          />
        )}
      </section>
    );
  };

  return (
    <div className="designer-studio h-[calc(100dvh-144px)] bg-background pt-16 md:h-[calc(100dvh-64px)]">

      {/* ══════════════════════════════════════
          DESKTOP
          Layout: [3D grande] [Canvas 2D] [panel tools flotante]
          ══════════════════════════════════════ */}
      {!isDesktop ? null : (
      <div className="flex flex-col h-full overflow-hidden relative z-0">

        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3
                        border-b border-white/8 bg-surface/40 backdrop-blur-xl flex-shrink-0">
          <div className="flex min-w-0 items-center gap-4">
            <label className="flex flex-col gap-1">
              <span className="font-black text-sm">Diseñador universal</span>
              <select
                value={productModel.id}
                onChange={(event) => handleProductChange(event.target.value)}
                className="max-w-56 rounded-lg border border-[#e2e4ed] bg-white px-2 py-1.5 text-xs text-gray-800"
                aria-label="Producto"
              >
                {productModelGroups.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.models.map((model) => (
                      <option key={model.id} value={model.id}>
                        {model.name}{usingFallbackModels
                          ? " · DEMO LOCAL"
                          : model.catalog_status === "production_enabled" ? " · Habilitado para producción" : ""}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <div className="flex flex-wrap gap-1 rounded-full border border-[#e2e4ed] bg-white p-1">
              {surfaces.map((surface, index) => (
                <button
                  key={surface.id}
                  onClick={() => handleSurfaceChange(surface, index)}
                  className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                    selectedSurface?.id === surface.id ? "bg-[#e8f4d0] text-gray-900" : "text-gray-600 hover:bg-lime-50"
                  }`}
                >
                  {surface.label || surface.id}
                </button>
              ))}
            </div>
            {colorOptions.length > 0 && (
              <label className="flex items-center gap-2 text-xs font-semibold text-gray-700">
                Color
                <select
                  value={tshirtColor}
                  onChange={(event) => handleProductColorChange(event.target.value)}
                  className="rounded-lg border border-[#e2e4ed] bg-white px-2 py-1.5"
                  aria-label="Color del producto"
                >
                  {colorOptions.map((color) => (
                    <option key={color.value} value={color.value}>{color.label}</option>
                  ))}
                </select>
              </label>
            )}
          </div>

          <div className="flex items-center gap-2">
            <ViewModeToggle value={viewMode} onChange={setViewMode} />
            <button
              onClick={() => setToolsOpen(v => !v)}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black uppercase tracking-wider transition-all ${
                toolsOpen ? "bg-primary text-background" : "glass-panel text-gray-800 border border-white/10 hover:border-primary/50"
              }`}
            >
              <span className="material-symbols-outlined text-[16px]">tune</span>
              {toolsOpen ? "Cerrar" : "Herramientas"}
            </button>
          </div>
        </div>

        {modelsError && (
          <p role="status" className="mx-4 mt-2 rounded-xl border border-[#e2e4ed] bg-white px-3 py-2 text-xs text-gray-700">
            {modelsError} La demostración local permite edición visual únicamente; no tiene medidas físicas verificadas ni acciones comerciales o de producción.
          </p>
        )}
        {usingFallbackModels && !modelsError && (
          <p role="status" className="mx-4 mt-2 rounded-xl border border-[#e2e4ed] bg-white px-3 py-2 text-xs text-gray-700">
            DEMO LOCAL: edición visual sin escala física ni medidas verificadas. No habilita fabricación ni comercio.
          </p>
        )}
        <InformationalProductModels models={informationalModels} operationalModels={enabledCatalogModels} />

        <div className="flex min-h-0 min-w-0 flex-1 gap-3 overflow-hidden relative p-3">
          <AnimatePresence>
            {toolsOpen && (
              <motion.div
                key="tools-panel"
                initial={{ x: -80, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: -80, opacity: 0 }}
                transition={{ type: "spring", damping: 28, stiffness: 280 }}
                className="relative z-20 flex w-[420px] max-w-[42vw] shrink-0 flex-col
                           bg-zinc-950/95 border border-white/10 rounded-3xl
                           shadow-[4px_0_24px_rgba(31,41,55,0.12)] backdrop-blur-xl
                           overflow-hidden"
              >
                <div className="flex items-center justify-between px-4 pt-4 pb-2 border-b border-white/8">
                  <p className="text-[10px] font-black uppercase tracking-[0.3em] text-primary">Herramientas</p>
                  <button onClick={() => setToolsOpen(false)}
                    className="text-gray-600 hover:text-white p-1 rounded-lg hover:bg-white/5 transition-colors">
                    <span className="material-symbols-outlined text-[16px]">close</span>
                  </button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                  <DesignTools
                    manualSync={manualSync}
                    frontCanvas={frontCanvas}
                    backCanvas={backCanvas}
                    productRef={productModel.id}
                    surfaces={surfaces}
                    productModels={productModels}
                    productModel={productModel}
                    onProjectLoad={handleProjectLoad}
                    cartEnabled={isTshirt && !usingFallbackModels}
                    activeCanvasOverride={activeEditorCanvas}
                    activeCanvasKey={activeEditorCanvasKey}
                    patternCanvases={patternCanvases}
                    garmentDesignerConfig={garmentDesignerConfig}
                    onGarmentDesignerLoad={handleGarmentDesignerLoad}
                    printGuideSettings={printGuideSettings}
                    onPrintGuideLoad={setPrintGuideSettings}
                    fabricFinish={fabricFinish}
                    onFabricFinishChange={setFabricFinish}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          {render3DWorkspace()}
          {render2DWorkspace()}
        </div>
      </div>
      )}

      {/* ══════════════════════════════════════
          MOBILE
          Layout: canvas 2D + 3D visibles, hamburguesa para herramientas
          ══════════════════════════════════════ */}
      {!isDesktop && (
      <div className="flex flex-col h-full overflow-hidden relative z-0">

        {/* Header mobile */}
        <div className="flex flex-col gap-2 px-4 py-2.5
                        border-b border-white/8 bg-surface/60 backdrop-blur-xl flex-shrink-0 z-10">
          <div className="flex items-center justify-between gap-2">
            <label className="flex min-w-0 flex-col gap-1">
              <span className="font-black text-sm">Diseñador universal</span>
              <select
                value={productModel.id}
                onChange={(event) => handleProductChange(event.target.value)}
                className="max-w-[65vw] rounded-lg border border-[#e2e4ed] bg-white px-2 py-1 text-xs text-gray-800"
                aria-label="Producto"
              >
                {productModelGroups.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.models.map((model) => (
                      <option key={model.id} value={model.id}>
                        {model.name}{model.catalog_status === "production_enabled" ? " · Habilitado para producción" : ""}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>
            <button
              onClick={() => setMenuOpen((value) => !value)}
              className={`rounded-xl p-2 transition ${menuOpen ? "bg-primary text-background" : "glass-panel text-gray-800"}`}
              aria-label={menuOpen ? "Cerrar herramientas" : "Abrir herramientas"}
            >
              <span className="material-symbols-outlined text-[22px]">{menuOpen ? "close" : "tune"}</span>
            </button>
          </div>
          <div className="flex gap-1 overflow-x-auto">
            {surfaces.map((surface, index) => (
              <button
                key={`${surface.id}-${canvasGeneration}`}
                onClick={() => handleSurfaceChange(surface, index)}
                className={`shrink-0 rounded-full border px-3 py-1 text-[11px] font-bold ${
                  selectedSurface?.id === surface.id
                    ? "border-[#a3d635] bg-[#e8f4d0] text-gray-900"
                    : "border-[#e2e4ed] bg-white text-gray-600"
                }`}
              >
                {surface.label || surface.id}
              </button>
            ))}
          </div>
          <ViewModeToggle value={viewMode} onChange={setViewMode} />
          {colorOptions.length > 0 && (
            <label className="flex items-center gap-2 text-xs font-semibold text-gray-700">
              Color
              <select
                value={tshirtColor}
                onChange={(event) => handleProductColorChange(event.target.value)}
                className="rounded-lg border border-[#e2e4ed] bg-white px-2 py-1"
                aria-label="Color del producto"
              >
                {colorOptions.map((color) => (
                  <option key={color.value} value={color.value}>{color.label}</option>
                ))}
              </select>
            </label>
          )}
        </div>

        {modelsError && (
          <p role="status" className="mx-3 mt-2 rounded-lg border border-[#e2e4ed] bg-white px-3 py-2 text-[11px] text-gray-700">
            {modelsError} La demostración local permite edición visual únicamente; no tiene medidas físicas verificadas ni acciones comerciales o de producción.
          </p>
        )}
        {usingFallbackModels && !modelsError && (
          <p role="status" className="mx-3 mt-2 rounded-lg border border-[#e2e4ed] bg-white px-3 py-2 text-[11px] text-gray-700">
            DEMO LOCAL: edición visual sin escala física ni medidas verificadas. No habilita fabricación ni comercio.
          </p>
        )}
        <InformationalProductModels models={informationalModels} operationalModels={enabledCatalogModels} />

        <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          {render2DWorkspace(true)}
          {isSplitMode && (
            <div className="flex shrink-0 items-center justify-center py-1">
              <span className="material-symbols-outlined text-[14px] text-gray-500">view_in_ar</span>
            </div>
          )}
          {render3DWorkspace(true)}
        </div>

        {/* Botón flotante agregar al carrito */}
        {!menuOpen && isTshirt && !usingFallbackModels && (
          <motion.div
            initial={{ opacity:0, y:10 }} animate={{ opacity:1, y:0 }}
            className="absolute bottom-4 left-1/2 -translate-x-1/2 z-10"
          >
            <button
              onClick={() => document.dispatchEvent(new CustomEvent("studio:addToCart"))}
              className="flex items-center gap-2 px-6 py-3 rounded-2xl font-black text-sm
                         uppercase tracking-wider bg-primary text-background neon-glow-sm
                         shadow-[0_8px_24px_rgba(0,242,255,0.3)] active:scale-95 transition-all"
            >
              <span className="material-symbols-outlined text-[20px]">shopping_cart</span>
              Agregar al carrito
            </button>
          </motion.div>
        )}

        {/* Menú hamburguesa — sheet desde abajo */}
        <AnimatePresence>
          {menuOpen && (
            <>
              <motion.div key="overlay"
                initial={{ opacity:0 }} animate={{ opacity:1 }} exit={{ opacity:0 }}
                onClick={() => setMenuOpen(false)}
                className="absolute inset-0 bg-black/50 z-20"
              />
              <motion.div key="sheet"
                initial={{ y:"100%" }} animate={{ y:0 }} exit={{ y:"100%" }}
                transition={{ type:"spring", damping:30, stiffness:300 }}
                className="absolute bottom-0 left-0 right-0 z-30 flex flex-col
                           bg-zinc-950 border-t border-white/10 rounded-t-3xl
                           shadow-[0_-8px_40px_rgba(0,0,0,0.6)]"
                style={{ maxHeight:"60vh" }}
              >
                {/* Handle */}
                <div className="flex justify-center pt-3 pb-1 flex-shrink-0">
                  <div className="w-10 h-1 rounded-full bg-white/20" />
                </div>

                {/* Contenido scrolleable */}
                <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6"
                     style={{ height:"calc(60dvh - 48px)" }}>
                  <DesignTools
                    manualSync={manualSync}
                    frontCanvas={frontCanvas}
                    backCanvas={backCanvas}
                    productRef={productModel.id}
                    surfaces={surfaces}
                    productModels={productModels}
                    productModel={productModel}
                    onProjectLoad={handleProjectLoad}
                    cartEnabled={isTshirt}
                    onDone={() => setMenuOpen(false)}
                    activeCanvasOverride={activeEditorCanvas}
                    activeCanvasKey={activeEditorCanvasKey}
                    patternCanvases={patternCanvases}
                    garmentDesignerConfig={garmentDesignerConfig}
                    onGarmentDesignerLoad={handleGarmentDesignerLoad}
                    printGuideSettings={printGuideSettings}
                    onPrintGuideLoad={setPrintGuideSettings}
                    fabricFinish={fabricFinish}
                    onFabricFinishChange={setFabricFinish}
                  />
                </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>
      </div>
      )}

      {/* Modal de talle — siempre montado, portal a document.body */}
      {isTshirt && <SizeSelectorModal frontCanvas={frontCanvas} backCanvas={backCanvas} enabled={!usingFallbackModels} />}
    </div>
  );
}

export default function Disenar() {
  return (
    <>
      <div className="sr-only"><h1>ANATHEL Design Studio</h1></div>
      <Provider store={designerStore}>
        <CanvasProvider>
          <DesignerContent />
          <StudioOnboarding />
        </CanvasProvider>
      </Provider>
    </>
  );
}
