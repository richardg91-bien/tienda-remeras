const PATTERN_ID = "tee-knit-basic-draft-v1";
const SEAM_ALLOWANCE_MM = 10;

// Only these existing GLB meshes currently receive a live decal texture.
export const TSHIRT_3D_PREVIEW_PIECE_IDS = Object.freeze([
  "front",
  "back",
  "sleeve-left",
  "sleeve-right",
]);

const point = (x, y) => [x, y];

export function cubicBezierLength(start, control1, control2, end, steps = 80) {
  let length = 0;
  let previous = start;

  for (let index = 1; index <= steps; index += 1) {
    const t = index / steps;
    const inverse = 1 - t;
    const current = [
      inverse ** 3 * start[0] +
        3 * inverse ** 2 * t * control1[0] +
        3 * inverse * t ** 2 * control2[0] +
        t ** 3 * end[0],
      inverse ** 3 * start[1] +
        3 * inverse ** 2 * t * control1[1] +
        3 * inverse * t ** 2 * control2[1] +
        t ** 3 * end[1],
    ];
    length += Math.hypot(current[0] - previous[0], current[1] - previous[1]);
    previous = current;
  }

  return length;
}

function createBodyPiece(id, label, necklineDepthMm) {
  const widthMm = 540;
  const heightMm = 745;
  const centerX = widthMm / 2;
  const neckX = centerX + 100;
  const shoulderX = centerX + 210;
  const underarmX = centerX + 250;
  const underarmY = 230;
  const sideY = heightMm - SEAM_ALLOWANCE_MM;
  const neckY = necklineDepthMm;
  const neckCutY = id === "front" ? 105 : 35;
  const shoulderY = 35;
  const cutShoulderX = centerX + 220;
  const cutUnderarmX = centerX + 260;
  const armholeLengthMm = cubicBezierLength(
    point(shoulderX, shoulderY),
    point(centerX + 232, 60),
    point(centerX + 252, 150),
    point(underarmX, underarmY),
  );
  const necklineHalfLengthMm = cubicBezierLength(
    point(centerX, neckY),
    point(centerX + 28, id === "front" ? 28 : 19),
    point(centerX + 62, 24),
    point(neckX, shoulderY),
  );

  const cutPath = [
    `M ${centerX} ${neckCutY}`,
    `C ${centerX + 20} ${neckCutY - 55} ${centerX + 61} 18 ${neckX + 10} 20`,
    `L ${cutShoulderX} 25`,
    `C ${centerX + 252} 65 ${cutUnderarmX} 152 ${cutUnderarmX} 238`,
    `L ${cutUnderarmX} ${heightMm - 10}`,
    `L ${centerX} ${heightMm - 10}`,
    `L 10 ${heightMm - 10}`,
    `L 10 238`,
    `C 10 152 ${centerX - 232} 65 ${centerX - 220} 25`,
    `L ${centerX - 110} 20`,
    `C ${centerX - 61} 18 ${centerX - 20} ${neckCutY - 55} ${centerX} ${neckCutY}`,
    "Z",
  ].join(" ");

  const stitchPath = [
    `M ${centerX} ${neckY}`,
    `C ${centerX + 28} ${id === "front" ? 28 : 19} ${centerX + 62} 24 ${neckX} ${shoulderY}`,
    `L ${shoulderX} ${shoulderY}`,
    `C ${centerX + 232} 60 ${centerX + 252} 150 ${underarmX} ${underarmY}`,
    `L ${underarmX} ${sideY}`,
    `L ${centerX} ${sideY}`,
    `L ${widthMm - underarmX} ${sideY}`,
    `L ${widthMm - underarmX} ${underarmY}`,
    `C ${centerX - 252} 150 ${centerX - 232} 60 ${centerX - 210} ${shoulderY}`,
    `L ${centerX - 100} ${shoulderY}`,
    `C ${centerX - 62} 24 ${centerX - 28} ${id === "front" ? 28 : 19} ${centerX} ${neckY}`,
  ].join(" ");

  return {
    id,
    label,
    kind: "body",
    widthMm,
    heightMm,
    seamAllowanceMm: SEAM_ALLOWANCE_MM,
    cutInstruction: "Cortar 1 al doblez; la vista completa es simétrica.",
    cutPath,
    stitchPath,
    centerFold: { x1: centerX, y1: neckCutY, x2: centerX, y2: heightMm - 10 },
    printArea: { x: 120, y: 210, width: 300, height: 330 },
    measures: {
      finishedChestCircumferenceMm: 1000,
      finishedBodyLengthMm: 700,
      halfNecklineLengthMm: Math.round(necklineHalfLengthMm),
      halfArmholeLengthMm: Math.round(armholeLengthMm),
    },
  };
}

const sleeveWidthMm = 380;
const sleeveHeightMm = 330;
const sleeveCapHalfLengthMm = cubicBezierLength(
  point(sleeveWidthMm / 2, 10),
  point(sleeveWidthMm / 2 + 60, 5),
  point(sleeveWidthMm - 50, 35),
  point(sleeveWidthMm - 28, 105),
);

const sleevePiece = (id, label, mirror) => ({
  id,
  label,
  kind: "sleeve",
  widthMm: sleeveWidthMm,
  heightMm: sleeveHeightMm,
  seamAllowanceMm: SEAM_ALLOWANCE_MM,
  cutInstruction: "Cortar 1; usar la pieza opuesta como espejo.",
  cutPath: [
    `M ${sleeveWidthMm / 2} 0`,
    `C ${sleeveWidthMm / 2 + 65} 0 ${sleeveWidthMm - 40} 45 ${sleeveWidthMm - 18} 115`,
    `L ${sleeveWidthMm - 10} ${sleeveHeightMm - 10}`,
    `L 10 ${sleeveHeightMm - 10}`,
    `L 10 120`,
    `C 18 115 ${sleeveWidthMm / 2 - 65} 0 ${sleeveWidthMm / 2} 0`,
    "Z",
  ].join(" "),
  stitchPath: [
    `M ${sleeveWidthMm / 2} 10`,
    `C ${sleeveWidthMm / 2 + 60} 5 ${sleeveWidthMm - 50} 35 ${sleeveWidthMm - 28} 105`,
    `L ${sleeveWidthMm - 20} ${sleeveHeightMm - 20}`,
    `L 20 ${sleeveHeightMm - 20}`,
    `L 20 110`,
    `C 50 35 ${sleeveWidthMm / 2 - 60} 5 ${sleeveWidthMm / 2} 10`,
  ].join(" "),
  printArea: { x: 135, y: 205, width: 110, height: 90 },
  mirrored: mirror,
  measures: {
    capHalfLengthMm: Math.round(sleeveCapHalfLengthMm),
    targetArmholePairLengthMm: Math.round(
      (createBodyPiece("front", "Frente", 90).measures.halfArmholeLengthMm +
        createBodyPiece("back", "Espalda", 28).measures.halfArmholeLengthMm) *
        2,
    ),
  },
});

const front = createBodyPiece("front", "Frente", 90);
const back = createBodyPiece("back", "Espalda", 28);
const necklineCircumferenceMm =
  (front.measures.halfNecklineLengthMm + back.measures.halfNecklineLengthMm) * 2;
const neckbandLengthMm = Math.round(necklineCircumferenceMm * 0.9);

export const TSHIRT_PATTERN = Object.freeze({
  id: PATTERN_ID,
  name: "Remera de punto · base unisex M",
  status: "draft",
  assumptions: Object.freeze({
    sizeLabel: "M de referencia",
    finishedChestCircumferenceMm: 1000,
    finishedBodyLengthMm: 700,
    seamAllowanceMm: SEAM_ALLOWANCE_MM,
    neckbandStretchRatio: 0.9,
    validation: "Borrador paramétrico; no validado con fabricante, patronista ni prueba de calce.",
  }),
  pieces: Object.freeze([
    front,
    back,
    sleevePiece("sleeve-left", "Manga izquierda", false),
    sleevePiece("sleeve-right", "Manga derecha", true),
    {
      id: "neckband",
      label: "Cuello",
      kind: "rectangle",
      widthMm: neckbandLengthMm + SEAM_ALLOWANCE_MM * 2,
      heightMm: 70,
      seamAllowanceMm: SEAM_ALLOWANCE_MM,
      cutInstruction: "Cortar 1 en punto; unir extremos y doblar a lo largo.",
      cutPath: `M 0 0 H ${neckbandLengthMm + SEAM_ALLOWANCE_MM * 2} V 70 H 0 Z`,
      stitchPath: `M 10 10 H ${neckbandLengthMm + SEAM_ALLOWANCE_MM} V 60 H 10 Z`,
      printArea: { x: 20, y: 22, width: Math.max(40, neckbandLengthMm - 30), height: 26 },
      measures: {
        cutLengthMm: neckbandLengthMm + SEAM_ALLOWANCE_MM * 2,
        finishedLengthMm: neckbandLengthMm,
        cutWidthMm: 70,
        finishedFoldedWidthMm: 25,
        necklineCircumferenceMm,
      },
    },
    {
      id: "inner-label",
      label: "Etiqueta interior",
      kind: "rectangle",
      widthMm: 80,
      heightMm: 34,
      seamAllowanceMm: 5,
      cutInstruction: "Cortar 1; ubicación de costura y material por definir.",
      cutPath: "M 0 0 H 80 V 34 H 0 Z",
      stitchPath: "M 5 5 H 75 V 29 H 5 Z",
      printArea: { x: 8, y: 7, width: 64, height: 20 },
      measures: { cutWidthMm: 80, cutHeightMm: 34, finishedWidthMm: 70, finishedHeightMm: 24 },
    },
  ]),
  seamFit: Object.freeze({
    sleeveCapLengthMm: Math.round(sleeveCapHalfLengthMm * 2),
    armholeLengthPerSleeveMm: Math.round(
      front.measures.halfArmholeLengthMm + back.measures.halfArmholeLengthMm,
    ),
    necklineCircumferenceMm,
    neckbandFinishedLengthMm: neckbandLengthMm,
  }),
});

export function getPatternPiece(pieceId) {
  return TSHIRT_PATTERN.pieces.find((piece) => piece.id === pieceId) || null;
}
