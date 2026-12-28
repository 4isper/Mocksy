import { describe, expect, it } from "vitest";
import type { MediaLayer } from "@/lib/types/editor";
import {
  DEPTH_CUTOUT_MAX_EDGE,
  DEPTH_MAX_COVERAGE,
  DEPTH_MIN_COVERAGE,
  DepthNoSubjectError,
  canGenerateDepth,
  fitWithinBounds,
  generateLayerDepthCutout,
  subjectCoverage
} from "@/lib/media/depthCutout";

describe("depthCutout pure helpers", () => {
  it("fitWithinBounds caps the long edge without upscaling", () => {
    expect(fitWithinBounds(4000, 3000, 1024)).toEqual({ w: 1024, h: 768 });
    expect(fitWithinBounds(800, 600, 1024)).toEqual({ w: 800, h: 600 });
    expect(fitWithinBounds(0, 0, 1024)).toEqual({ w: 1, h: 1 });
  });

  it("subjectCoverage counts opaque pixels", () => {
    // 2×2: two opaque, one transparent, one semi (200 > 127 counts).
    const data = new Uint8ClampedArray([
      0, 0, 0, 255,
      0, 0, 0, 255,
      0, 0, 0, 0,
      0, 0, 0, 200
    ]);
    expect(subjectCoverage(data)).toBe(0.75);
    expect(subjectCoverage(new Uint8ClampedArray([]))).toBe(0);
    expect(subjectCoverage(new Uint8ClampedArray([1, 2, 3, 10]))).toBe(0);
  });

  it("DepthNoSubjectError is identifiable", () => {
    const err = new DepthNoSubjectError();
    expect(err).toBeInstanceOf(Error);
    expect(err.name).toBe("DepthNoSubjectError");
  });

  it("canGenerateDepth accepts image and video layers with media", () => {
    const image = { mediaUrl: "data:image/png;base64,x", mediaType: "image" } as MediaLayer;
    const video = { mediaUrl: "blob:abc", mediaType: "video" } as MediaLayer;
    expect(canGenerateDepth(image)).toBe(true);
    expect(canGenerateDepth(video)).toBe(true);
    expect(canGenerateDepth(undefined)).toBe(false);
    expect(canGenerateDepth({ mediaUrl: null, mediaType: "none" } as MediaLayer)).toBe(false);
    expect(canGenerateDepth({ mediaUrl: "", mediaType: "image" } as MediaLayer)).toBe(false);
  });

  it("generateLayerDepthCutout rejects layers without media", async () => {
    await expect(generateLayerDepthCutout({ mediaUrl: null, mediaType: "none" } as MediaLayer)).rejects.toThrow(
      /no media to segment/i
    );
  });

  it("exposes sane coverage bounds", () => {
    expect(DEPTH_MIN_COVERAGE).toBeGreaterThan(0);
    expect(DEPTH_MAX_COVERAGE).toBeLessThan(1);
    expect(DEPTH_MIN_COVERAGE).toBeLessThan(DEPTH_MAX_COVERAGE);
    expect(DEPTH_CUTOUT_MAX_EDGE).toBe(1024);
  });
});
