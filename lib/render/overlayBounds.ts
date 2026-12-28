/**
 * Canvas-fraction position bounds shared by overlays (annotations and frame
 * instances). The center of an overlay may leave the canvas by one full canvas
 * size on every side, so a device or label can be cropped at the edge or even
 * pushed completely off-frame without ever getting lost.
 */
export const OVERLAY_POS_MIN = -1;
export const OVERLAY_POS_MAX = 2;

/** Clamps a canvas-fraction coordinate (x or y) into the overlay range. */
export function clampOverlayPosition(value: number): number {
  return Math.max(OVERLAY_POS_MIN, Math.min(OVERLAY_POS_MAX, value));
}

/** Size bounds for annotations (w/h in canvas fractions): up to two canvas
 *  sizes in either direction (negative = drawn left/up from the origin). */
export const OVERLAY_SIZE_MIN = -2;
export const OVERLAY_SIZE_MAX = 2;

/** Clamps an annotation's width/height into the overlay size range. */
export function clampOverlaySize(value: number): number {
  return Math.max(OVERLAY_SIZE_MIN, Math.min(OVERLAY_SIZE_MAX, value));
}
