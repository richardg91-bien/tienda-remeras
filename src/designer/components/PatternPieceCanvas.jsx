import { useEffect, useRef, useState } from "react";
import * as fabric from "fabric";
import { useCanvas } from "../hooks/useCanvas.jsx";
import canvasStorageManager from "../utils/canvasStorageManager.js";
import { formatLength } from "../utils/surfaceUtils.js";
import { TSHIRT_3D_PREVIEW_PIECE_IDS } from "../constants/garmentPatterns.js";
import { hydrateProjectCanvas } from "../utils/designerApi.js";
import { bindImageTransforms, IMAGE_TRANSFORM_PROPERTIES } from "../utils/imageTransformUtils.js";

export default function PatternPieceCanvas({
  piece,
  active,
  viewportHeight = 320,
  unit,
  fabricColor,
  zoom = 1,
  onSelect,
  onCanvasReady,
  onLoadError,
}) {
  const canvasElementRef = useRef(null);
  const canvasViewportRef = useRef(null);
  const [displayScale, setDisplayScale] = useState(1);
  const { setSelectedObject } = useCanvas() || {};
  const clipId = `clip-${piece.id}`;
  const storageSurfaceId = `pattern-${piece.id}`;
  const has3DPreview = TSHIRT_3D_PREVIEW_PIECE_IDS.includes(piece.id);

  useEffect(() => {
    const element = canvasElementRef.current;
    if (!element) return undefined;

    const canvas = new fabric.Canvas(element, {
      width: piece.widthMm,
      height: piece.heightMm,
      backgroundColor: "transparent",
      preserveObjectStacking: true,
      selection: true,
    });
    const unbindImageTransforms = bindImageTransforms(canvas);
    let disposed = false;
    const updateSelection = (event) => setSelectedObject?.(event.selected?.[0] || null);
    const save = () => canvasStorageManager.saveProductCanvasObjects(
      "tee-classic",
      storageSurfaceId,
      canvas.getObjects().map((object) => object.toObject(IMAGE_TRANSFORM_PROPERTIES)),
    );
    const events = ["object:modified", "object:added", "object:removed", "text:changed"];
    const restore = async () => {
      const saved = canvasStorageManager.loadProductCanvasObjects("tee-classic", storageSurfaceId);
      if (saved !== null) {
        const hydrated = await hydrateProjectCanvas({ version: "7.4.0", objects: saved });
        await canvas.loadFromJSON(hydrated);
      }
      if (disposed) return;
      canvas.on("selection:created", updateSelection);
      canvas.on("selection:updated", updateSelection);
      canvas.on("selection:cleared", () => setSelectedObject?.(null));
      events.forEach((event) => canvas.on(event, save));
      canvas.renderAll();
      onCanvasReady(piece.id, canvas);
    };

    restore().catch((error) => {
      if (!disposed) {
        console.error(`No se pudo restaurar la pieza ${piece.id}:`, error);
        onLoadError?.(error);
      }
    });

    return () => {
      disposed = true;
      events.forEach((event) => canvas.off(event, save));
      unbindImageTransforms();
      canvas.off("selection:created", updateSelection);
      canvas.off("selection:updated", updateSelection);
      canvas.dispose();
      onCanvasReady(piece.id, null);
      setSelectedObject?.(null);
    };
  }, [onCanvasReady, onLoadError, piece.heightMm, piece.id, piece.widthMm, setSelectedObject, storageSurfaceId]);

  useEffect(() => {
    const viewport = canvasViewportRef.current;
    if (!viewport || typeof ResizeObserver === "undefined") return undefined;
    const updateScale = () => {
      const availableWidth = Math.max(1, viewport.clientWidth - 16);
      const availableHeight = Math.max(1, viewport.clientHeight - 16);
      const fitScale = Math.min(
        availableWidth / piece.widthMm,
        availableHeight / piece.heightMm,
        1,
      );
      setDisplayScale(Math.max(0.1, fitScale * zoom));
    };
    const observer = new ResizeObserver(updateScale);
    observer.observe(viewport);
    updateScale();
    return () => observer.disconnect();
  }, [piece.heightMm, piece.widthMm, viewportHeight, zoom]);

  const width = piece.widthMm;
  const height = piece.heightMm;
  const scaledWidth = width * displayScale;
  const scaledHeight = height * displayScale;
  const printArea = piece.printArea;

  return (
    <article
      className={`min-w-0 rounded-xl border bg-white p-2 transition ${
        active ? "border-[#86a92b] ring-2 ring-[#a3d635]/30" : "border-[#e2e4ed]"
      }`}
      aria-label={`Pieza de patrón: ${piece.label}`}
    >
      <button
        type="button"
        aria-pressed={active}
        onClick={() => onSelect(piece.id)}
        className="flex w-full items-start justify-between gap-2 text-left"
      >
        <span>
          <span className="block text-xs font-bold text-gray-900">{piece.label}</span>
          <span className="mt-0.5 block text-[10px] leading-relaxed text-gray-600">
            Borrador {formatLength(piece.widthMm, unit)} × {formatLength(piece.heightMm, unit)} {unit}
          </span>
        </span>
        <span className="shrink-0 rounded-md bg-[#f0f7df] px-1.5 py-1 text-[9px] font-bold text-[#526b18]">
          {active ? "Editando" : "Seleccionar"}
        </span>
      </button>
      <div
        ref={canvasViewportRef}
        className="mt-2 flex min-w-0 overflow-auto overscroll-contain rounded-lg bg-[#f8faf5]"
        style={{ height: `${viewportHeight}px` }}
        onPointerDownCapture={() => onSelect(piece.id)}
      >
        <div
          className="relative m-auto shrink-0"
          style={{ width: scaledWidth, height: scaledHeight }}
          onClick={() => onSelect(piece.id)}
        >
          <div
            className="absolute left-0 top-0 origin-top-left"
            style={{
              width,
              height,
              transform: `scale(${displayScale})`,
              clipPath: `url(#${clipId})`,
            }}
          >
            <svg
              className="pointer-events-none absolute inset-0 z-0"
              width={width}
              height={height}
              viewBox={`0 0 ${width} ${height}`}
              aria-hidden="true"
            >
              <defs>
                <clipPath id={clipId}>
                  <path d={piece.cutPath} />
                </clipPath>
              </defs>
              <path d={piece.cutPath} fill={fabricColor} stroke="#496124" strokeWidth="2" />
              <path
                d={piece.stitchPath}
                fill="none"
                stroke="#566f2c"
                strokeWidth="1.5"
                strokeDasharray="7 5"
              />
              {piece.centerFold && (
                <line
                  x1={piece.centerFold.x1}
                  y1={piece.centerFold.y1}
                  x2={piece.centerFold.x2}
                  y2={piece.centerFold.y2}
                  stroke="#526b18"
                  strokeWidth="1"
                  strokeDasharray="3 5"
                />
              )}
              <rect
                x={printArea.x}
                y={printArea.y}
                width={printArea.width}
                height={printArea.height}
                fill="rgba(163,214,53,0.12)"
                stroke="#86a92b"
                strokeWidth="2"
                strokeDasharray="9 6"
              />
            </svg>
            <div className="absolute inset-0 z-10" style={{ clipPath: `path('${piece.cutPath}')` }}>
              <canvas ref={canvasElementRef} width={width} height={height} />
            </div>
          </div>
        </div>
      </div>
      <p
        className={`mt-1 rounded-md px-2 py-1 text-[9px] font-semibold ${
          has3DPreview ? "bg-cyan-50 text-cyan-900" : "bg-amber-50 text-amber-900"
        }`}
        aria-label={`Estado de vista 3D para ${piece.label}`}
      >
        {has3DPreview
          ? "3D: proyección visual · escala no verificada"
          : "3D: sin superficie asignada"}
      </p>
      <details className="mt-1 text-[9px] leading-relaxed text-gray-600">
        <summary className="cursor-pointer font-semibold">Detalles de pieza</summary>
        <p className="mt-1">Instrucción ilustrativa, no validada: {piece.cutInstruction}</p>
        <p className="mt-1">
          Área gráfica asumida · {formatLength(printArea.width, unit)} ×{" "}
          {formatLength(printArea.height, unit)} {unit}; sin escala física verificada.
        </p>
      </details>
    </article>
  );
}
