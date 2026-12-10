export function getProductPreviewKind(model) {
  if (model?.id === "cap-standard" || /gorra|cap|hat/i.test(`${model?.id || ""} ${model?.name || ""}`)) {
    return "cap";
  }
  if (model?.id?.startsWith("plate-") || /plato|plate/i.test(`${model?.id || ""} ${model?.name || ""}`)) {
    return "plate";
  }
  return null;
}

export function getPlateShape(model) {
  const shape = String(model?.geometryShape || model?.shape || "").toLowerCase();
  if (["circle", "square", "rectangle", "special"].includes(shape)) return shape;
  if (/rectangular|rectangulo/i.test(`${model?.id || ""} ${model?.name || ""}`)) return "rectangle";
  if (/cuadrad|square/i.test(`${model?.id || ""} ${model?.name || ""}`)) return "square";
  if (/especial|special|organic/i.test(`${model?.id || ""} ${model?.name || ""}`)) return "special";
  return "circle";
}
