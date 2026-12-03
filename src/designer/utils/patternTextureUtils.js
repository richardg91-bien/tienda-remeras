export async function clipPatternTexture(dataUrl, width, height, cutPath) {
  if (!dataUrl) return null;
  if (typeof Path2D !== "function") {
    throw new Error("Este navegador no permite recortar texturas con el contorno del patrón.");
  }

  const image = new Image();
  image.src = dataUrl;
  if (typeof image.decode === "function") {
    await image.decode();
  } else {
    await new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error("No se pudo preparar la textura de la pieza."));
    });
  }

  const output = document.createElement("canvas");
  const scaleX = image.width / width || 1;
  const scaleY = image.height / height || 1;
  output.width = image.width || width;
  output.height = image.height || height;
  const context = output.getContext("2d");
  if (!context) throw new Error("No se pudo crear el recorte de textura del patrón.");
  context.save();
  context.scale(scaleX, scaleY);
  context.clip(new Path2D(cutPath));
  context.drawImage(image, 0, 0, width, height);
  context.restore();
  return output.toDataURL("image/png");
}
