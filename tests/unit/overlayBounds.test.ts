import { describe, expect, it } from "vitest";
import { OVERLAY_POS_MAX, OVERLAY_POS_MIN, clampOverlayPosition } from "@/lib/render/overlayBounds";

describe("clampOverlayPosition", () => {
  it("keeps coordinates inside the canvas unchanged", () => {
    expect(clampOverlayPosition(0)).toBe(0);
    expect(clampOverlayPosition(0.5)).toBe(0.5);
    expect(clampOverlayPosition(1)).toBe(1);
  });

  it("allows moving one canvas size past either edge", () => {
    expect(clampOverlayPosition(-0.5)).toBe(-0.5);
    expect(clampOverlayPosition(1.5)).toBe(1.5);
    expect(clampOverlayPosition(-5)).toBe(OVERLAY_POS_MIN);
    expect(clampOverlayPosition(5)).toBe(OVERLAY_POS_MAX);
  });
});
