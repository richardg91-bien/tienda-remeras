export const IMAGE_TRANSFORM_PROPERTIES = [
  "assetId",
  "privateAssetPath",
  "originalScaleX",
  "originalScaleY",
];

export function isFabricImage(object) {
  return String(object?.type || "").toLowerCase() === "image";
}

export function captureOriginalImageScale(object) {
  if (!isFabricImage(object)) return object;
  if (!Number.isFinite(object.originalScaleX) || object.originalScaleX <= 0) {
    object.originalScaleX = object.scaleX || 1;
  }
  if (!Number.isFinite(object.originalScaleY) || object.originalScaleY <= 0) {
    object.originalScaleY = object.scaleY || object.originalScaleX;
  }
  return object;
}

export function constrainImageToCanvas(canvas, image) {
  if (!canvas || !isFabricImage(image)) return false;
  image.setCoords();
  let bounds = image.getBoundingRect();
  if (!bounds.width || !bounds.height) return false;

  const fitScale = Math.min(1, canvas.width / bounds.width, canvas.height / bounds.height);
  if (fitScale < 1) {
    image.set({
      scaleX: image.scaleX * fitScale,
      scaleY: image.scaleY * fitScale,
    });
    image.setCoords();
    bounds = image.getBoundingRect();
  }

  const dx = bounds.left < 0
    ? -bounds.left
    : bounds.left + bounds.width > canvas.width
      ? canvas.width - bounds.left - bounds.width
      : 0;
  const dy = bounds.top < 0
    ? -bounds.top
    : bounds.top + bounds.height > canvas.height
      ? canvas.height - bounds.top - bounds.height
      : 0;
  if (dx || dy) image.set({ left: image.left + dx, top: image.top + dy });
  image.setCoords();
  return Boolean(fitScale < 1 || dx || dy);
}

export function bindImageTransforms(canvas) {
  const configureImage = (object) => {
    if (!isFabricImage(object)) return;
    captureOriginalImageScale(object);
    object.set({ lockScalingFlip: true });
  };
  const constrainTarget = ({ target }) => {
    if (constrainImageToCanvas(canvas, target)) canvas.requestRenderAll();
  };
  const added = ({ target }) => configureImage(target);
  const selected = ({ selected, target }) => {
    const activeObject = selected?.[0] || target;
    canvas.uniScaleKey = isFabricImage(activeObject) ? null : "shiftKey";
  };
  const cleared = () => { canvas.uniScaleKey = "shiftKey"; };

  canvas.getObjects().forEach(configureImage);
  canvas.uniScaleKey = "shiftKey";
  canvas.on("object:added", added);
  canvas.on("object:moving", constrainTarget);
  canvas.on("object:scaling", constrainTarget);
  canvas.on("selection:created", selected);
  canvas.on("selection:updated", selected);
  canvas.on("selection:cleared", cleared);

  return () => {
    canvas.off("object:added", added);
    canvas.off("object:moving", constrainTarget);
    canvas.off("object:scaling", constrainTarget);
    canvas.off("selection:created", selected);
    canvas.off("selection:updated", selected);
    canvas.off("selection:cleared", cleared);
  };
}
