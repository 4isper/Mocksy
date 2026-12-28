import { describe, expect, it } from "vitest";
import {
  ARROW_HEAD,
  arrowHeadSize,
  computeArrowGeometry,
  computeArrowHeadGeometry
} from "@/lib/render/annotationArrow";
import type { Annotation } from "@/lib/types/editor";

function arrow(overrides: Partial<Annotation> = {}): Annotation {
  return {
    id: "a",
    type: "arrow",
    x: 0.1,
    y: 0.2,
    w: 0.4,
    h: 0.3,
    text: "",
    color: "#fff",
    strokeWidth: 2,
    fontSize: 24,
    ...overrides,
  };
}

describe("computeArrowGeometry", () => {
  it("maps fractional coords to canvas-pixel line endpoints", () => {
    // bx/by normalize negative w/h; here both are positive so box top-left is
    // the annotation origin.
    const g = computeArrowGeometry(arrow(), 1000, 1000, 0.1, 0.2);
    expect(g.startX).toBeCloseTo(0);
    expect(g.startY).toBeCloseTo(0);
    expect(g.endX).toBeCloseTo(400);
    expect(g.endY).toBeCloseTo(300);
    // Arrowhead points anchor at the end point (the polygon's first coord).
    expect(g.points.startsWith("400,300")).toBe(true);
  });

  it("inverts endpoints when the arrow points up-left (negative w/h)", () => {
    const g = computeArrowGeometry(arrow({ x: 0.5, y: 0.5, w: -0.4, h: -0.3 }), 1000, 1000, 0.1, 0.2);
    expect(g.startX).toBeCloseTo(400);
    expect(g.startY).toBeCloseTo(300);
    expect(g.endX).toBeCloseTo(0);
    expect(g.endY).toBeCloseTo(0);
  });

  it("falls back to a 1px canvas when size is missing", () => {
    const g = computeArrowGeometry(arrow(), 0, 0, 0, 0);
    // 1px canvas -> fractions map nearly 1:1, shifted by the box origin.
    expect(g.startX).toBeCloseTo(0.1);
    expect(g.startY).toBeCloseTo(0.2);
    expect(g.endX).toBeCloseTo(0.5);
    expect(g.endY).toBeCloseTo(0.5);
  });

  it("stops the shaft at the arrowhead base so its round cap never pokes past the tip", () => {
    // Horizontal 400px arrow, strokeWidth 2 -> head 14, base 14*cos(0.45) behind the tip.
    const g = computeArrowGeometry(arrow({ w: 0.4, h: 0, strokeWidth: 2 }), 1000, 1000, 0.1, 0.2);
    expect(g.endX).toBeCloseTo(400);
    expect(g.endY).toBeCloseTo(0);
    expect(g.shaftEndX).toBeCloseTo(400 - ARROW_HEAD * Math.cos(0.45));
    expect(g.shaftEndY).toBeCloseTo(0);
    // The head triangle still anchors its tip at the end point.
    expect(g.points.startsWith("400,0 ")).toBe(true);
  });

  it("clamps the shaft to the start point when the arrow is shorter than its head", () => {
    const g = computeArrowHeadGeometry(0, 0, 5, 0, 4, 1);
    expect(g.shaftEndX).toBeCloseTo(0);
    expect(g.shaftEndY).toBeCloseTo(0);
  });
});

describe("arrowHeadSize", () => {
  it("keeps the 14px head for thin shafts and grows it with thick strokes", () => {
    expect(arrowHeadSize(1)).toBe(14);
    expect(arrowHeadSize(4)).toBe(14);
    expect(arrowHeadSize(10)).toBeCloseTo(32);
  });

  it("scales the head wings with the overlay scale", () => {
    const g = computeArrowHeadGeometry(0, 0, 100, 0, 4, 2);
    // Base corners sit `head` px from the tip on either side of the axis.
    expect(Math.hypot(g.p1x - 100, g.p1y)).toBeCloseTo(28);
    expect(Math.hypot(g.p2x - 100, g.p2y)).toBeCloseTo(28);
  });
});
