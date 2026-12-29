import type { Annotation } from "@/lib/types/editor";

/** Half-angle of the arrowhead wings, in radians, around the reverse direction. */
export const ARROW_HEAD_HALF_ANGLE = 0.45;
/** Minimum arrowhead length (reference px, 800-wide artboard) for thin shafts. */
export const ARROW_HEAD = 14;
/** Arrowhead length grows with the stroke width so thick arrows keep a proper
 *  head instead of a stubby triangle on a fat shaft. */
export const ARROW_HEAD_STROKE_FACTOR = 3.2;

/** Arrowhead wing length (distance from the tip to each base corner) in
 *  reference px. */
export function arrowHeadSize(strokeWidth: number): number {
  return Math.max(ARROW_HEAD, strokeWidth * ARROW_HEAD_STROKE_FACTOR);
}

export interface ArrowHeadGeometry {
  /** Where the shaft stroke must stop (at the head's base) so its round cap
   *  stays inside the triangle and never pokes past the tip. */
  shaftEndX: number;
  shaftEndY: number;
  /** Base corners of the arrowhead triangle. */
  p1x: number;
  p1y: number;
  p2x: number;
  p2y: number;
}

/**
 * Arrowhead geometry for a shaft running from (startX, startY) to the tip
 * (endX, endY), in pixels of the target canvas/SVG. `scale` converts reference
 * px to those pixels (overlay chrome scale). Shared by the preview and every
 * exporter so the head and the shortened shaft always agree.
 */
export function computeArrowHeadGeometry(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  strokeWidth: number,
  scale = 1
): ArrowHeadGeometry {
  const angle = Math.atan2(endY - startY, endX - startX);
  const head = arrowHeadSize(strokeWidth) * scale;
  // Distance from the tip back to the head's base chord along the axis.
  const back = head * Math.cos(ARROW_HEAD_HALF_ANGLE);
  const len = Math.hypot(endX - startX, endY - startY);
  const shaft = Math.min(len, back);
  const dirX = len > 0 ? (endX - startX) / len : 1;
  const dirY = len > 0 ? (endY - startY) / len : 0;
  const a1 = angle + Math.PI - ARROW_HEAD_HALF_ANGLE;
  const a2 = angle + Math.PI + ARROW_HEAD_HALF_ANGLE;
  return {
    shaftEndX: endX - dirX * shaft,
    shaftEndY: endY - dirY * shaft,
    p1x: endX + head * Math.cos(a1),
    p1y: endY + head * Math.sin(a1),
    p2x: endX + head * Math.cos(a2),
    p2y: endY + head * Math.sin(a2)
  };
}

export interface ArrowGeometry {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  /** Where the preview's shaft line ends (the arrowhead's base). */
  shaftEndX: number;
  shaftEndY: number;
  points: string;
}

/**
 * Computes the SVG line + arrowhead geometry for an arrow annotation. All
 * values are in canvas pixels so the stroke width and arrowhead match the
 * exported PNG exactly. `bx`/`by` are the box's top-left in fraction space
 * (already normalized so the arrow points in the right direction regardless of
 * the sign of w/h), and `canvasW`/`canvasH` are the laid-out canvas size.
 * `headScale` multiplies the head size so it tracks the overlay chrome scale
 * (keep in sync with the exporters' overlay scale).
 */
export function computeArrowGeometry(
  annotation: Annotation,
  canvasW: number,
  canvasH: number,
  bx: number,
  by: number,
  headScale = 1
): ArrowGeometry {
  const cw = canvasW || 1;
  const ch = canvasH || 1;
  const startX = (annotation.x - bx) * cw;
  const startY = (annotation.y - by) * ch;
  const endX = startX + annotation.w * cw;
  const endY = startY + annotation.h * ch;
  const head = computeArrowHeadGeometry(startX, startY, endX, endY, annotation.strokeWidth, headScale);
  const points = `${endX},${endY} ${head.p1x},${head.p1y} ${head.p2x},${head.p2y}`;
  return {
    startX,
    startY,
    endX,
    endY,
    shaftEndX: head.shaftEndX,
    shaftEndY: head.shaftEndY,
    points
  };
}
