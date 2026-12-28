import { describe, expect, it, vi } from "vitest";
import { layerMediaSelector, resolveExportTransform, waitForImage } from "@/lib/export/exportImageCore";
import { initialScene } from "@/lib/state/editorStore";
import type { EditorScene, MediaLayer } from "@/lib/types/editor";

function layerWith(patch: Partial<MediaLayer>): MediaLayer {
  return { ...initialScene.layers[0]!, id: "l-1", ...patch };
}

function sceneWith(layer: MediaLayer): EditorScene {
  return { ...initialScene, layers: [layer], activeLayerId: "l-1" };
}

describe("resolveExportTransform", () => {
  it("returns identity for a scene without layers", () => {
    const scene = { ...initialScene, layers: [], activeLayerId: null };
    expect(resolveExportTransform(scene)).toEqual({ zoom: 1, offsetX: 0, offsetY: 0 });
  });

  it("returns identity when the animation preset is none", () => {
    const scene = sceneWith(layerWith({ animationPreset: "none" }));
    expect(resolveExportTransform(scene)).toEqual({ zoom: 1, offsetX: 0, offsetY: 0 });
  });

  it("samples the mid-animation frame for an animated layer", () => {
    // zoomIn runs zoom 1 → 1.12, so the mid-animation sample sits above 1.
    const scene = sceneWith(layerWith({ animationPreset: "zoomIn" }));
    const t = resolveExportTransform(scene);
    expect(t.zoom).toBeGreaterThan(1);
    expect(t.zoom).toBeLessThan(1.12);
    expect(t.offsetX).toBe(0);
    expect(t.offsetY).toBe(0);
  });

  it("samples the exact start frame at progress 0.5 for a two-stop preset", () => {
    // zoomOut starts at 1.12 and eases down; the midpoint lands strictly
    // between the stops for any easing.
    const scene = sceneWith(layerWith({ animationPreset: "zoomOut" }));
    const t = resolveExportTransform(scene);
    expect(t.zoom).toBeGreaterThan(1);
    expect(t.zoom).toBeLessThan(1.12);
  });

  it("falls back to the first layer when the active id is unknown", () => {
    const scene = { ...sceneWith(layerWith({ animationPreset: "zoomIn" })), activeLayerId: "missing" };
    expect(resolveExportTransform(scene).zoom).toBeGreaterThan(1);
  });

  it("resolves the layer by the explicit activeLayerId argument", () => {
    const other = { ...layerWith({ id: "l-2", animationPreset: "zoomIn" as const }) };
    const scene = { ...sceneWith(layerWith({ animationPreset: "none" })), layers: [layerWith({ animationPreset: "none" }), other] };
    expect(resolveExportTransform(scene, "l-2").zoom).toBeGreaterThan(1);
  });
});

describe("waitForImage", () => {
  it("resolves immediately for an already-decoded image", async () => {
    const img = { complete: true, naturalWidth: 4 } as unknown as HTMLImageElement;
    await expect(waitForImage(img)).resolves.toBeUndefined();
  });

  it("resolves when the image finishes loading", async () => {
    const img = { complete: false, naturalWidth: 0, onload: null, onerror: null } as unknown as HTMLImageElement;
    const promise = waitForImage(img, 50);
    queueMicrotask(() => (img as unknown as { onload: () => void }).onload());
    await expect(promise).resolves.toBeUndefined();
  });

  it("rejects when the image fails to load", async () => {
    const img = { complete: false, naturalWidth: 0, onload: null, onerror: null } as unknown as HTMLImageElement;
    const promise = waitForImage(img, 50);
    queueMicrotask(() => (img as unknown as { onerror: () => void }).onerror());
    await expect(promise).rejects.toThrow("Image load failed");
  });

  it("rejects with a timeout when the image never settles", async () => {
    vi.useFakeTimers();
    try {
      const img = { complete: false, naturalWidth: 0 } as unknown as HTMLImageElement;
      const promise = waitForImage(img, 50);
      const assertion = expect(promise).rejects.toThrow("Image load timed out");
      await vi.advanceTimersByTimeAsync(60);
      await assertion;
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("layerMediaSelector", () => {
  it("matches the data-layer-media attribute of the layer", () => {
    expect(layerMediaSelector("l-1")).toBe('[data-layer-media="l-1"]');
  });

  it("escapes backslashes and quotes so crafted ids can't break the selector", () => {
    expect(layerMediaSelector('a"b\\c')).toBe('[data-layer-media="a\\"b\\\\c"]');
  });
});
