import * as fabric from "fabric";
import { CANVAS_CONFIG } from "../constants/designConstants.js";
import { getPrivateDesignAssetUrl } from "./designerApi.js";

export async function insertDesignAsset({ asset, target, manualSync, privateAsset = false }) {
  const source = privateAsset ? await getPrivateDesignAssetUrl(asset.path) : asset.url;
  const img = await fabric.Image.fromURL(source, { crossOrigin: "anonymous" });
  const maxW = CANVAS_CONFIG.width * 0.4;
  const maxH = CANVAS_CONFIG.height * 0.4;
  const scale = Math.min(maxW / img.width, maxH / img.height);
  img.scale(scale);
  img.set({
    left: (target.width - img.getScaledWidth()) / 2,
    top: (target.height - img.getScaledHeight()) / 2,
    originalScaleX: scale,
    originalScaleY: scale,
    lockScalingFlip: true,
    ...(!asset.path && asset.id ? { assetId: asset.id } : {}),
    ...(privateAsset ? { privateAssetPath: asset.path } : {}),
  });
  target.add(img);
  target.setActiveObject(img);
  target.renderAll();
  await new Promise((resolve) => setTimeout(resolve, 80));
  manualSync?.();
}
