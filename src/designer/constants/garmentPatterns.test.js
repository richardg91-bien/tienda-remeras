import { describe, expect, it } from "vitest";
import { getPatternPiece, TSHIRT_PATTERN } from "./garmentPatterns.js";

describe("draft T-shirt pattern", () => {
  it("defines six stable, independently editable pattern pieces", () => {
    const expectedIds = [
      "front",
      "back",
      "sleeve-left",
      "sleeve-right",
      "neckband",
      "inner-label",
    ];
    expect(TSHIRT_PATTERN.pieces.map(({ id }) => id)).toEqual(expectedIds);
    expect(new Set(expectedIds).size).toBe(expectedIds.length);
    expect(getPatternPiece("sleeve-left")).toMatchObject({
      id: "sleeve-left",
      mirrored: false,
    });
    expect(getPatternPiece("sleeve-right")).toMatchObject({
      id: "sleeve-right",
      mirrored: true,
    });
  });

  it("keeps printable areas inside their piece and documents unverified assumptions", () => {
    for (const piece of TSHIRT_PATTERN.pieces) {
      expect(piece.widthMm).toBeGreaterThan(0);
      expect(piece.heightMm).toBeGreaterThan(0);
      expect(piece.printArea.x + piece.printArea.width).toBeLessThanOrEqual(piece.widthMm);
      expect(piece.printArea.y + piece.printArea.height).toBeLessThanOrEqual(piece.heightMm);
      expect(piece.cutPath).toContain("M ");
      expect(piece.stitchPath).toContain("M ");
    }

    expect(TSHIRT_PATTERN.status).toBe("draft");
    expect(TSHIRT_PATTERN.assumptions.validation).toMatch(/no validado/i);
    expect(TSHIRT_PATTERN.assumptions.finishedChestCircumferenceMm).toBe(1000);
    expect(TSHIRT_PATTERN.assumptions.finishedBodyLengthMm).toBe(700);
    expect(TSHIRT_PATTERN.seamFit.neckbandFinishedLengthMm).toBeLessThan(
      TSHIRT_PATTERN.seamFit.necklineCircumferenceMm,
    );
    expect(TSHIRT_PATTERN.seamFit.sleeveCapLengthMm).toBe(
      TSHIRT_PATTERN.seamFit.armholeLengthPerSleeveMm,
    );
  });
});
