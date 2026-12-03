import { useEffect, useRef, useState } from "react";
import { formatLength } from "../utils/surfaceUtils.js";
import { TSHIRT_PATTERN } from "../constants/garmentPatterns.js";
import PatternPieceCanvas from "./PatternPieceCanvas.jsx";

const UNITS = ["cm", "mm"];
const MIN_PATTERN_COLUMN_WIDTH = 320;
const PATTERN_GRID_GAP = 8;

function getPatternGridColumnCount(width) {
  const availableWidth = Number(width);
  if (!Number.isFinite(availableWidth) || availableWidth <= 0) return 1;
  const columns = Math.floor(
    (availableWidth + PATTERN_GRID_GAP) /
      (MIN_PATTERN_COLUMN_WIDTH + PATTERN_GRID_GAP),
  );
  return Math.max(1, Math.min(3, columns));
}

function getPatternCanvasViewportHeight(availableHeight) {
  const height = Number(availableHeight);
  if (!Number.isFinite(height) || height <= 0) return 320;
  return Math.round(Math.max(150, Math.min(420, height * 0.78)));
}

export default function PatternEditor({
  activePieceId,
  onActivePieceChange,
  onCanvasReady,
  fabricColor,
  unit,
  onUnitChange,
  zoom,
  onZoomChange,
  canvasGeneration = 0,
  onLoadError,
}) {
  const [showMeasurements, setShowMeasurements] = useState(false);
  const [gridColumns, setGridColumns] = useState(1);
  const [canvasViewportHeight, setCanvasViewportHeight] = useState(320);
  const pieceGridRef = useRef(null);
  const selectedPiece = TSHIRT_PATTERN.pieces.find((piece) => piece.id === activePieceId)
    || TSHIRT_PATTERN.pieces[0];
  const halfWidth = selectedPiece.kind === "body" ? selectedPiece.widthMm / 2 : null;

  useEffect(() => {
    const grid = pieceGridRef.current;
    if (!grid) return undefined;

    const updateGridLayout = (width = grid.clientWidth, height = grid.clientHeight) => {
      setGridColumns(getPatternGridColumnCount(width));
      setCanvasViewportHeight(getPatternCanvasViewportHeight(height));
    };
    updateGridLayout();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateGridLayout);
      return () => window.removeEventListener("resize", updateGridLayout);
    }

    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      updateGridLayout(rect?.width, rect?.height);
    });
    observer.observe(grid);
    return () => observer.disconnect();
  }, []);

  return (
    <section className="flex h-full min-h-0 min-w-0 flex-1 flex-col gap-1.5" aria-label="Patrón 2D por piezas">
      <div data-testid="pattern-controls-toolbar" className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl border border-[#e2e4ed] bg-white px-2 py-1.5">
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2">
          <h2 className="text-xs font-black text-gray-900">Sewing Pattern · borrador no verificado</h2>
          <p className="text-[9px] font-semibold text-amber-900">
            Vista de referencia · no usar para fabricación
          </p>
        </div>
        <label className="flex shrink-0 items-center gap-1 text-[10px] font-semibold">
          Unidad
          <select
            aria-label="Unidad del patrón"
            value={unit}
            onChange={(event) => onUnitChange(event.target.value)}
            className="rounded-md border border-[#e2e4ed] bg-white px-2 py-1"
          >
            {UNITS.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
        </label>
        <label className="flex min-w-[150px] flex-1 items-center gap-2 text-[10px] font-semibold">
          Zoom
          <input
            aria-label="Zoom del patrón"
            type="range"
            min="0.75"
            max="1.5"
            step="0.05"
            value={zoom}
            onChange={(event) => onZoomChange(Number(event.target.value))}
            className="min-w-16 flex-1 accent-[#86a92b]"
          />
          {Math.round(zoom * 100)}%
        </label>
        <button
          type="button"
          onClick={() => onZoomChange(1)}
          className="rounded-lg border border-[#e2e4ed] px-2.5 py-1.5 text-[10px] font-bold"
          aria-label="Ajustar las piezas completas a sus lienzos"
        >
          Ajustar
        </button>
        <button
          type="button"
          aria-expanded={showMeasurements}
          onClick={() => setShowMeasurements((value) => !value)}
          className="rounded-lg border border-[#e2e4ed] px-2.5 py-1.5 text-[10px] font-bold"
        >
          {showMeasurements ? "Ocultar información" : "Información técnica"}
        </button>
      </div>

      {showMeasurements && (
        <div className="max-h-[28dvh] overflow-y-auto rounded-xl border border-amber-300 bg-amber-50 p-3 text-[10px] leading-relaxed text-gray-700">
          <p className="font-bold text-amber-950">
            No hay medidas reales ni geometría de confección verificadas. Este trazado es un borrador y no debe usarse para fabricación.
          </p>
          <p className="mt-1">
            Supuestos: margen {formatLength(TSHIRT_PATTERN.assumptions.seamAllowanceMm, unit)} {unit}; pecho {formatLength(TSHIRT_PATTERN.assumptions.finishedChestCircumferenceMm, unit)} {unit};
            largo {formatLength(TSHIRT_PATTERN.assumptions.finishedBodyLengthMm, unit)} {unit}; relación de cuello 0,90.
            Las conversiones mm/cm no establecen escala 1:1. {TSHIRT_PATTERN.assumptions.validation}
          </p>
          <p className="mt-2">
            Pecho terminado: {formatLength(TSHIRT_PATTERN.assumptions.finishedChestCircumferenceMm, unit)} {unit};
            largo terminado: {formatLength(TSHIRT_PATTERN.assumptions.finishedBodyLengthMm, unit)} {unit}.
            {halfWidth
              ? `La pieza ${selectedPiece.label.toLowerCase()} se dibuja desplegada y simétrica; el ancho al doblez es ${formatLength(halfWidth, unit)} ${unit}.`
              : `La pieza ${selectedPiece.label.toLowerCase()} mide ${formatLength(selectedPiece.widthMm, unit)} × ${formatLength(selectedPiece.heightMm, unit)} ${unit}.`}
          </p>
          <p className="mt-1">
            Curvas estimadas: copa de manga {formatLength(TSHIRT_PATTERN.seamFit.sleeveCapLengthMm, unit)} {unit};
            sisa del cuerpo por manga {formatLength(TSHIRT_PATTERN.seamFit.armholeLengthPerSleeveMm, unit)} {unit};
            contorno de escote {formatLength(TSHIRT_PATTERN.seamFit.necklineCircumferenceMm, unit)} {unit}.
            La banda reduce el escote un 10% para punto elástico.
          </p>
          <p className="mt-1 font-semibold">
            Faltan patrón de confección validado, escala física confirmada, tolerancias y prueba de calce. No usar como archivo de corte ni especificación de producción.
          </p>
          <p className="mt-2 border-t border-amber-300 pt-2 text-cyan-950">
            Vista 3D: proyección gráfica para frente, espalda y mangas. Cuello y etiqueta interior no tienen superficie asignada. La proyección no valida costuras, escala ni calce.
          </p>
        </div>
      )}

      <div
        ref={pieceGridRef}
        data-testid="pattern-piece-grid"
        className="grid min-h-0 min-w-0 flex-1 content-start gap-2 overflow-auto"
        style={{ gridTemplateColumns: `repeat(${gridColumns}, minmax(0, 1fr))` }}
      >
        {TSHIRT_PATTERN.pieces.map((piece) => (
          <PatternPieceCanvas
            key={`${piece.id}-${canvasGeneration}`}
            piece={piece}
            active={piece.id === activePieceId}
            viewportHeight={canvasViewportHeight}
            unit={unit}
            fabricColor={fabricColor}
            zoom={zoom}
            onSelect={onActivePieceChange}
            onCanvasReady={onCanvasReady}
            onLoadError={onLoadError}
          />
        ))}
      </div>
    </section>
  );
}
