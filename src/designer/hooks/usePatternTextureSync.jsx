import { useCallback, useEffect, useState } from "react";
import { canvasSyncManager } from "../utils/canvasSyncManager.js";
import { clipPatternTexture } from "../utils/patternTextureUtils.js";
import {
  getPatternPiece,
  TSHIRT_3D_PREVIEW_PIECE_IDS,
} from "../constants/garmentPatterns.js";

const TEXTURE_EVENTS = [
  "object:modified",
  "object:added",
  "object:removed",
  "object:moving",
  "object:scaling",
  "object:rotating",
  "text:changed",
];
const THREE_D_PREVIEW_PIECES = new Set(TSHIRT_3D_PREVIEW_PIECE_IDS);

export function usePatternTextureSync(canvases) {
  const [pieceTextures, setPieceTextures] = useState({});
  const [textureErrors, setTextureErrors] = useState({});

  const syncPiece = useCallback(async (pieceId, canvas) => {
    if (!canvas || !THREE_D_PREVIEW_PIECES.has(pieceId)) return null;
    try {
      const source = await canvasSyncManager.getCanvasTexture(canvas);
      const piece = getPatternPiece(pieceId);
      const texture = piece
        ? await clipPatternTexture(source, canvas.width, canvas.height, piece.cutPath)
        : source;
      if (texture) {
        setTextureErrors((current) => {
          if (!current[pieceId]) return current;
          const next = { ...current };
          delete next[pieceId];
          return next;
        });
        setPieceTextures((current) => ({ ...current, [pieceId]: texture }));
      }
      return texture;
    } catch (error) {
      setTextureErrors((current) => ({ ...current, [pieceId]: error.message }));
      return null;
    }
  }, []);

  useEffect(() => {
    const listeners = [];

    Object.entries(canvases || {}).forEach(([pieceId, canvas]) => {
      if (!canvas || !THREE_D_PREVIEW_PIECES.has(pieceId)) return;
      const update = () => {
        void syncPiece(pieceId, canvas);
      };
      let timer;
      const scheduleUpdate = () => {
        clearTimeout(timer);
        timer = setTimeout(update, 80);
      };
      void syncPiece(pieceId, canvas);
      TEXTURE_EVENTS.forEach((event) => canvas.on(event, scheduleUpdate));
      listeners.push(() => {
        clearTimeout(timer);
        TEXTURE_EVENTS.forEach((event) => canvas.off(event, scheduleUpdate));
      });
    });

    return () => {
      listeners.forEach((removeListener) => removeListener());
    };
  }, [canvases, syncPiece]);

  const manualSyncPiece = useCallback(
    (pieceId) => syncPiece(pieceId, canvases?.[pieceId]),
    [canvases, syncPiece],
  );

  return { pieceTextures, manualSyncPiece, textureErrors };
}
