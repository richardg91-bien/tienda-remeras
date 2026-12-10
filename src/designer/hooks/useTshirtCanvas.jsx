import { useEffect, useRef } from "react";
import { useSelector } from "react-redux";
import * as fabric from "fabric";
import { CANVAS_CONFIG } from "../constants/designConstants.js";
import { useCanvas } from "./useCanvas.jsx";
import canvasStorageManager from "../utils/canvasStorageManager.js";
import { hydrateProjectCanvas } from "../utils/designerApi.js";
import { adaptCanvasToSurface } from "../utils/surfaceUtils.js";
import { getPrintableSurfaceBounds } from "../utils/surfaceUtils.js";
import { bindImageTransforms, IMAGE_TRANSFORM_PROPERTIES } from "../utils/imageTransformUtils.js";

export const useTshirtCanvas = ({
  view,
  productRef = "tee-classic",
  surfaceId = view,
  width = CANVAS_CONFIG.width,
  height = CANVAS_CONFIG.height,
  surfaceShape = "rectangle",
  initialDesign,
  onLoadError,
}) => {
  const canvasRef  = useRef(null);
  const tshirtColor = useSelector((state) => state.designer.tshirtColor);
  const { setFrontCanvas, setBackCanvas, setSelectedObject } = useCanvas();

  useEffect(() => {
    if (!canvasRef.current) return;

    const canvas = new fabric.Canvas(canvasRef.current, {
      width,
      height,
      backgroundColor: CANVAS_CONFIG.backgroundColor,
      preserveObjectStacking: true,
    });
    const printableBounds = getPrintableSurfaceBounds(surfaceShape, width, height);
    if (surfaceShape === "circle") {
      canvas.clipPath = new fabric.Circle({
        radius: printableBounds.width / 2,
        left: printableBounds.x + printableBounds.width / 2,
        top: printableBounds.y + printableBounds.height / 2,
        originX: "center",
        originY: "center",
        absolutePositioned: true,
      });
    } else if (surfaceShape === "square" || surfaceShape === "rectangle") {
      canvas.clipPath = new fabric.Rect({
        left: printableBounds.x,
        top: printableBounds.y,
        width: printableBounds.width,
        height: printableBounds.height,
        originX: "left",
        originY: "top",
        absolutePositioned: true,
      });
    } else if (surfaceShape === "special") {
      canvas.clipPath = new fabric.Polygon([
        { x: width * 0.08, y: height * 0.25 },
        { x: width * 0.24, y: height * 0.06 },
        { x: width * 0.52, y: height * 0.10 },
        { x: width * 0.78, y: height * 0.04 },
        { x: width * 0.94, y: height * 0.28 },
        { x: width * 0.88, y: height * 0.62 },
        { x: width * 0.70, y: height * 0.88 },
        { x: width * 0.42, y: height * 0.94 },
        { x: width * 0.16, y: height * 0.82 },
        { x: width * 0.04, y: height * 0.58 },
      ], {
        originX: "left",
        originY: "top",
        absolutePositioned: true,
      });
    }
    const unbindImageTransforms = bindImageTransforms(canvas);

    // Registra en el contexto
    if (view === "front") setFrontCanvas(canvas);
    else                  setBackCanvas(canvas);

    let disposed = false;
    const restore = async () => {
      const saved = canvasStorageManager.loadProductCanvasObjects(productRef, surfaceId);
      let copiedSource = false;
      if (saved) {
        await canvas.loadFromJSON(await hydrateProjectCanvas({ objects: saved }));
      } else if (initialDesign?.json) {
        const adapted = adaptCanvasToSurface(
          initialDesign.json,
          { width: initialDesign.width, height: initialDesign.height },
          { width, height },
        );
        await canvas.loadFromJSON(await hydrateProjectCanvas(adapted));
        copiedSource = true;
      }
      if (disposed) return;
      canvas.renderAll();

      canvas.on("selection:created", (event) => setSelectedObject(event.selected?.[0] || null));
      canvas.on("selection:updated", (event) => setSelectedObject(event.selected?.[0] || null));
      canvas.on("selection:cleared", () => setSelectedObject(null));

      const save = () => canvasStorageManager.saveProductCanvasObjects(
        productRef,
        surfaceId,
        canvas.getObjects().map((object) => object.toObject(IMAGE_TRANSFORM_PROPERTIES)),
      );
      ["object:modified", "object:added", "object:removed", "text:changed"].forEach((event) => canvas.on(event, save));
      if (copiedSource) save();
    };
    restore().catch((error) => {
      if (!disposed) onLoadError?.(error);
    });

    return () => {
      disposed = true;
      unbindImageTransforms();
      canvas.dispose();
      setSelectedObject(null);
      if (view === "front") setFrontCanvas(null);
      else                  setBackCanvas(null);
    };
  }, [view, productRef, surfaceId, width, height, surfaceShape, initialDesign, onLoadError, setBackCanvas, setFrontCanvas, setSelectedObject]);

  return { canvasRef, tshirtColor };
};
