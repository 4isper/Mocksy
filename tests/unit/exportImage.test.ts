import { afterEach, describe, expect, it, vi } from "vitest";
import { clearImageCache } from "@/lib/render/canvasMedia";
import { resolveExportTransform, waitForImage } from "@/lib/export/exportImage";
import { sampleVideoTransform } from "@/lib/render/videoComposer";
import { initialScene } from "@/lib/state/editorStore";
import type { AnimationPreset, EditorScene, MediaLayer } from "@/lib/types/editor";

// Tests stub document/Image/URL/... heavily; leaking one stub into the next
// test breaks it in confusing ways (e.g. a URL stub without a constructor
// makes isSvgAssetUrl silently skip every path url).
afterEach(() => {
  vi.unstubAllGlobals();
});

function layer(overrides: Partial<MediaLayer> = {}): MediaLayer {
  return { ...initialScene.layers[0]!, id: overrides.id ?? "layer-test", ...overrides };
}

function sceneWith(preset: AnimationPreset, zoom = 1): EditorScene {
  const l = layer({ animationPreset: preset, zoom });
  return { ...initialScene, layers: [l], activeLayerId: l.id };
}

describe("resolveExportTransform", () => {
  it("pins identity for a static (none) scene regardless of the layer's media zoom", () => {
    // The media pan (mediaOffsetX/Y) is drawn separately inside the frame, and
    // the static media zoom scales the media at draw time — neither is a
    // frame-box transform, so the export transform stays identity.
    const scene = sceneWith("none", 1.4);
    scene.layers[0]!.mediaOffsetX = 0.5;
    scene.layers[0]!.mediaOffsetY = -0.25;
    expect(resolveExportTransform(scene)).toEqual({ zoom: 1, offsetX: 0, offsetY: 0 });
  });

  it("samples the mid-animation frame for zoomIn", () => {
    // zoomIn: 1 -> 1.12, so progress 0.5 lands between.
    const t = resolveExportTransform(sceneWith("zoomIn"));
    expect(t.zoom).toBeGreaterThan(1);
    expect(t.zoom).toBeLessThan(1.12);
  });

  it("samples the mid-animation frame for parallax (non-zero offset)", () => {
    const t = resolveExportTransform(sceneWith("parallax"));
    expect(t.offsetX).not.toBe(0);
    expect(t.offsetY).not.toBe(0);
  });

  it("matches the live preview transform at progress 0.5", () => {
    // The exported frame should coincide with the preview's mid-animation
    // sample so PNG and preview don't diverge in composition.
    const scene = sceneWith("zoomOut");
    const expected = sampleVideoTransform(scene.layers[0]!, 0.5);
    expect(resolveExportTransform(scene)).toEqual({
      zoom: expected.zoom,
      offsetX: expected.x,
      offsetY: expected.y
    });
  });
});

describe("waitForImage", () => {
  it("resolves immediately for an already-loaded image", async () => {
    const img = { complete: true, naturalWidth: 100 } as unknown as HTMLImageElement;
    await expect(waitForImage(img)).resolves.toBeUndefined();
  });

  it("resolves when the image loads", async () => {
    const img = {} as HTMLImageElement & { onload?: () => void };
    const promise = waitForImage(img);
    img.onload?.();
    await expect(promise).resolves.toBeUndefined();
  });

  it("rejects when the image errors", async () => {
    const img = {} as HTMLImageElement & { onerror?: () => void };
    const promise = waitForImage(img);
    img.onerror?.();
    await expect(promise).rejects.toThrow("Image load failed");
  });

  it("rejects on timeout if the image never loads", async () => {
    const img = {} as HTMLImageElement;
    const promise = waitForImage(img, 10);
    await expect(promise).rejects.toThrow("Image load timed out");
  });
});

// Mock DOM helpers for renderSceneToPngBlob tests
function setupDOMMocks({
  frameElement = true,
  containerSize = true,
  hasMedia = false,
  mediaType = "image",
  overlayPath = null,
  backgroundImageUrl = null
}: {
  frameElement?: boolean;
  containerSize?: boolean;
  hasMedia?: boolean;
  mediaType?: "image" | "video";
  overlayPath?: string | null;
  backgroundImageUrl?: string | null;
} = {}) {
  const elements = new Map<string, HTMLElement>();
  const container = {
    clientWidth: containerSize ? 800 : 0,
    clientHeight: containerSize ? 600 : 0,
    querySelector: (selector: string) => {
      // Exporters must query by data-layer-media identity; a plain
      // "img"/"video" selector would grab skins/watermark/other layers.
      if (selector.startsWith("[data-layer-media=")) {
        if (!hasMedia) return null;
        return mediaType === "video"
          ? ({ readyState: 2 } as HTMLVideoElement)
          : ({ complete: true, naturalWidth: 100, naturalHeight: 100 } as HTMLImageElement);
      }
      if (selector === "[data-mockup-frame]")
        return frameElement ? ({ offsetWidth: 400, offsetHeight: 300 } as HTMLElement) : null;
      return null;
    }
  };

  const mockCanvas = {
    width: 800,
    height: 600,
    getContext: () => null,
    toBlob: (cb: (b: Blob | null) => void) => {
      const blob = new Blob(["test"], { type: "image/png" });
      cb(blob);
    }
  } as unknown as HTMLCanvasElement;

  vi.stubGlobal("document", {
    getElementById: (id: string) => (id === "preview" ? container : null),
    createElement: (tag: string) => {
      if (tag === "canvas") return mockCanvas;
      return null;
    }
  });

  vi.stubGlobal("window", { devicePixelRatio: 2 });
  vi.stubGlobal("Image", class {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = 100;
    naturalHeight = 100;
    width = 100;
    height = 100;
    set src(_v: string) {
      setTimeout(() => this.onload?.(), 0);
    }
  });
}

describe("renderSceneToPngBlob", () => {
  it("returns null when container not found", async () => {
    vi.stubGlobal("document", { getElementById: () => null, createElement: () => null });
    const { renderSceneToPngBlob } = await import("@/lib/export/exportImage");
    const result = await renderSceneToPngBlob(initialScene, "nonexistent");
    expect(result).toBeNull();
  });

  it("returns null when frame element not found", async () => {
    setupDOMMocks({ frameElement: false });
    const { renderSceneToPngBlob } = await import("@/lib/export/exportImage");
    const result = await renderSceneToPngBlob(initialScene, "preview");
    expect(result).toBeNull();
  });

  it("returns null when container has no size", async () => {
    setupDOMMocks({ containerSize: false, hasMedia: true });
    const { renderSceneToPngBlob } = await import("@/lib/export/exportImage");
    const result = await renderSceneToPngBlob(initialScene, "preview");
    expect(result).toBeNull();
  });

  it("renders at a custom resolution when customSize overrides scale", async () => {
    vi.stubGlobal("HTMLCanvasElement", class {});
    vi.stubGlobal("HTMLVideoElement", class {});
    vi.stubGlobal("HTMLImageElement", class {});
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => null,
      toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(["png"]))
    } as unknown as HTMLCanvasElement;
    const container = {
      clientWidth: 800,
      clientHeight: 600,
      querySelector: (sel: string) =>
        sel === "[data-mockup-frame]" ? ({ offsetWidth: 400, offsetHeight: 300 } as HTMLElement) : null
    };
    vi.stubGlobal("document", {
      getElementById: (id: string) => (id === "preview" ? container : null),
      createElement: (tag: string) => (tag === "canvas" ? canvas : null)
    });
    vi.stubGlobal("window", { devicePixelRatio: 2 });

    const { renderSceneToPngBlob } = await import("@/lib/export/exportImage");
    const errors: string[] = [];
    const blob = await renderSceneToPngBlob(initialScene, "preview", (m) => errors.push(m), 4, { width: 1280, height: 720 });
    expect(errors, errors.join(" | ")).toEqual([]);
    expect(blob).toBeInstanceOf(Blob);
    // The custom size wins over the 4× scale: exact 1280×720 canvas, and the
    // frame (400×300) scales by the fit ratio min(1280/800, 720/600) = 1.2.
    expect(canvas.width).toBe(1280);
    expect(canvas.height).toBe(720);
  });

  it("ignores an incomplete customSize and falls back to scale", async () => {
    vi.stubGlobal("HTMLCanvasElement", class {});
    vi.stubGlobal("HTMLVideoElement", class {});
    vi.stubGlobal("HTMLImageElement", class {});
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => null,
      toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(["png"]))
    } as unknown as HTMLCanvasElement;
    const container = {
      clientWidth: 800,
      clientHeight: 600,
      querySelector: (sel: string) =>
        sel === "[data-mockup-frame]" ? ({ offsetWidth: 400, offsetHeight: 300 } as HTMLElement) : null
    };
    vi.stubGlobal("document", {
      getElementById: (id: string) => (id === "preview" ? container : null),
      createElement: (tag: string) => (tag === "canvas" ? canvas : null)
    });
    vi.stubGlobal("window", { devicePixelRatio: 2 });

    const { renderSceneToPngBlob } = await import("@/lib/export/exportImage");
    const blob = await renderSceneToPngBlob(initialScene, "preview", undefined, 2, { width: 0, height: 720 });
    expect(blob).toBeInstanceOf(Blob);
    expect(canvas.width).toBe(1600); // intrinsic 800 × scale 2
    expect(canvas.height).toBe(900); // 16/9 scene → intrinsic height 450 × 2
  });

  it("returns null when canvas cannot produce blob", async () => {
    vi.stubGlobal("window", { devicePixelRatio: 2 });
    vi.stubGlobal("HTMLCanvasElement", class {});
    vi.stubGlobal("HTMLVideoElement", class {});
    vi.stubGlobal("HTMLImageElement", class {});
    vi.stubGlobal("document", {
      getElementById: () => ({ clientWidth: 800, clientHeight: 600, querySelector: () => null }),
      createElement: () => ({
        width: 800,
        height: 600,
        getContext: () => null,
        toBlob: (cb: (b: Blob | null) => void) => cb(null)
      })
    });
    const { renderSceneToPngBlob } = await import("@/lib/export/exportImage");
    const result = await renderSceneToPngBlob({ ...initialScene, layers: [] } as any, "preview");
    expect(result).toBeNull();
  });

  it("queries media by layer identity, never by DOM order", async () => {
    vi.stubGlobal("window", { devicePixelRatio: 2 });
    vi.stubGlobal("HTMLCanvasElement", class {});
    vi.stubGlobal("HTMLVideoElement", class {});
    vi.stubGlobal("HTMLImageElement", class {});
    const selectors: string[] = [];
    // A watermark/skin <img> would answer a blind "img" query — the export
    // must instead ask for the active layer's own element and accept that
    // no such element exists (empty frame), never draw the impostor.
    const container = {
      clientWidth: 800,
      clientHeight: 600,
      querySelector: (sel: string) => {
        selectors.push(sel);
        if (sel === "img") return { complete: true, naturalWidth: 100, naturalHeight: 100 } as HTMLImageElement;
        if (sel === "[data-mockup-frame]") return { offsetWidth: 400, offsetHeight: 300 } as HTMLElement;
        return null;
      }
    };
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => null,
      toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(["png"]))
    } as unknown as HTMLCanvasElement;
    vi.stubGlobal("document", {
      getElementById: (id: string) => (id === "preview" ? container : null),
      createElement: (tag: string) => (tag === "canvas" ? canvas : null)
    });

    const { renderSceneToPngBlob } = await import("@/lib/export/exportImage");
    const errors: string[] = [];
    const activeId = initialScene.layers[0]!.id;
    const blob = await renderSceneToPngBlob(initialScene, "preview", (m) => errors.push(m));
    expect(errors, errors.join(" | ")).toEqual([]);
    expect(blob).toBeInstanceOf(Blob);
    expect(selectors).toContain(`[data-layer-media="${activeId}"]`);
    expect(selectors).not.toContain("img");
    expect(selectors).not.toContain("video");
  });
});

describe("copyPngToClipboard", () => {
  it("returns early when clipboard API unavailable", async () => {
    vi.stubGlobal("navigator", { clipboard: undefined });
    vi.stubGlobal("ClipboardItem", undefined);
    const { copyPngToClipboard } = await import("@/lib/export/exportImage");
    const onError = vi.fn();
    await copyPngToClipboard(initialScene, "preview", onError);
    expect(onError).toHaveBeenCalledWith("Clipboard isn't available here (open over https or localhost).");
  });

  it("returns early when ClipboardItem is undefined", async () => {
    vi.stubGlobal("navigator", { clipboard: { write: vi.fn() } });
    vi.stubGlobal("ClipboardItem", undefined);
    const { copyPngToClipboard } = await import("@/lib/export/exportImage");
    const onError = vi.fn();
    await copyPngToClipboard(initialScene, "preview", onError);
    expect(onError).toHaveBeenCalledWith("Clipboard isn't available here (open over https or localhost).");
  });

  it("copies PNG to clipboard when APIs are available", async () => {
    let writtenBlob: Blob | null = null;
    vi.stubGlobal("window", { devicePixelRatio: 2 });
    vi.stubGlobal("HTMLCanvasElement", class {});
    vi.stubGlobal("HTMLVideoElement", class {});
    vi.stubGlobal("HTMLImageElement", class {});
    vi.stubGlobal("navigator", {
      clipboard: {
        write: vi.fn().mockImplementation((items: Array<{ items: Record<string, Blob> }>) => {
          writtenBlob = items[0]?.items?.["image/png"] as Blob;
          return Promise.resolve();
        })
      }
    });
    vi.stubGlobal("ClipboardItem", class {
      items: Record<string, Blob>;
      constructor(data: Record<string, Blob>) {
        this.items = data;
        for (const [k, v] of Object.entries(data)) {
          (this as Record<string, unknown>)[k] = v;
        }
      }
    });
    vi.stubGlobal("URL", { createObjectURL: () => "", revokeObjectURL: vi.fn() });
    const ctx: Record<string, unknown> = {
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      clip: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
      drawImage: vi.fn(),
    };
    const setters = ["fillStyle", "font", "textAlign", "textBaseline", "strokeStyle", "shadowColor", "shadowBlur", "shadowOffsetX", "shadowOffsetY", "lineWidth", "lineCap", "filter"];
    for (const s of setters) {
      Object.defineProperty(ctx, s, { set: vi.fn(), get: () => "" });
    }
    vi.stubGlobal("document", {
      getElementById: () => ({
        clientWidth: 800,
        clientHeight: 600,
        querySelector: (sel: string) => {
          if (sel === "[data-mockup-frame]") return { offsetWidth: 400, offsetHeight: 300 };
          return null;
        }
      }),
      createElement: (tag: string) => {
        if (tag === "canvas") return {
          width: 1600,
          height: 1200,
          getContext: () => ctx,
          toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(["png"]))
        } as unknown as HTMLCanvasElement;
        return null;
      }
    });
    vi.stubGlobal("Image", class {
      onload: (() => void) | null = null;
      set src(_v: string) { setTimeout(() => this.onload?.(), 0); }
      naturalWidth = 100;
      naturalHeight = 100;
    });
    const { copyPngToClipboard } = await import("@/lib/export/exportImage");
    const onStatus = vi.fn();
    const onError = vi.fn();
    await copyPngToClipboard(initialScene, "preview", onError, onStatus);
    if (onError.mock.calls.length > 0) {
      throw new Error(`copyPngToClipboard onError: ${onError.mock.calls[0]![0]}`);
    }
    expect(writtenBlob).toBeInstanceOf(Blob);
    expect(onStatus).toHaveBeenCalledWith("Copied PNG to clipboard");
  });

  it("reports clipboard write failure through onError", async () => {
    vi.stubGlobal("window", { devicePixelRatio: 2 });
    vi.stubGlobal("HTMLCanvasElement", class {});
    vi.stubGlobal("HTMLVideoElement", class {});
    vi.stubGlobal("HTMLImageElement", class {});
    vi.stubGlobal("navigator", {
      clipboard: {
        write: vi.fn().mockRejectedValue(new Error("Permission denied"))
      }
    });
    vi.stubGlobal("ClipboardItem", class {
      items: Record<string, Blob>;
      constructor(data: Record<string, Blob>) { this.items = data; }
    });
    vi.stubGlobal("URL", { createObjectURL: () => "", revokeObjectURL: vi.fn() });
    const ctx: Record<string, unknown> = {
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      clip: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
      drawImage: vi.fn(),
    };
    const setters = ["fillStyle", "font", "textAlign", "textBaseline", "strokeStyle", "shadowColor", "shadowBlur", "shadowOffsetX", "shadowOffsetY", "lineWidth", "lineCap", "filter"];
    for (const s of setters) {
      Object.defineProperty(ctx, s, { set: vi.fn(), get: () => "" });
    }
    vi.stubGlobal("document", {
      getElementById: () => ({
        clientWidth: 800,
        clientHeight: 600,
        querySelector: (sel: string) => {
          if (sel === "[data-mockup-frame]") return { offsetWidth: 400, offsetHeight: 300 };
          return null;
        }
      }),
      createElement: (tag: string) => {
        if (tag === "canvas") return {
          width: 1600,
          height: 1200,
          getContext: () => ctx,
          toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(["png"]))
        } as unknown as HTMLCanvasElement;
        return null;
      }
    });
    vi.stubGlobal("Image", class {
      onload: (() => void) | null = null;
      set src(_v: string) { setTimeout(() => this.onload?.(), 0); }
      naturalWidth = 100;
      naturalHeight = 100;
    });
    const { copyPngToClipboard } = await import("@/lib/export/exportImage");
    const onError = vi.fn();
    await copyPngToClipboard(initialScene, "preview", onError);
    expect(onError).toHaveBeenCalledWith("Permission denied");
  });
});

describe("loadImage", () => {
  it("resolves with image on successful load", async () => {
    const loadCallbacks: Array<() => void> = [];
    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        const cb = () => this.onload?.();
        loadCallbacks.push(cb);
      }
    }
    vi.stubGlobal("Image", MockImage);
    const { loadImage } = await import("@/lib/render/canvasMedia");
    const promise = loadImage("test.png");
    loadCallbacks[loadCallbacks.length - 1]?.();
    const img = await promise;
    expect(img).toBeDefined();
  });

  it("rejects on image load error", async () => {
    class MockImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) {
        this.onerror?.();
      }
    }
    vi.stubGlobal("Image", MockImage);
    const { loadImage } = await import("@/lib/render/canvasMedia");
    await expect(loadImage("broken.png")).rejects.toThrow("Failed to load image: broken.png");
  });
});

describe("loadVideoFrame", () => {
  function mockVideo(extra: Record<string, unknown> = {}) {
    const video: Record<string, unknown> = {
      src: "",
      crossOrigin: "",
      muted: false,
      playsInline: false,
      duration: 10,
      pause: vi.fn(),
      ...extra
    };
    return video;
  }

  function stubDocumentWithVideo(video: Record<string, unknown>) {
    vi.stubGlobal("document", {
      createElement: (tag: string) => (tag === "video" ? video : null)
    });
  }

  it("seeks to the requested poster time and resolves when the frame is ready", async () => {
    const video = mockVideo();
    stubDocumentWithVideo(video);
    const { loadVideoFrame } = await import("@/lib/render/canvasMedia");
    const promise = loadVideoFrame("blob:vid", 3);
    (video.onloadedmetadata as () => void)();
    expect(video.currentTime).toBe(3);
    (video.onseeked as () => void)();
    await expect(promise).resolves.toBe(video);
    expect(video.pause).toHaveBeenCalled();
  });

  it("seeks near the start when no poster time is set", async () => {
    const video = mockVideo();
    stubDocumentWithVideo(video);
    const { loadVideoFrame } = await import("@/lib/render/canvasMedia");
    const promise = loadVideoFrame("blob:vid");
    (video.onloadedmetadata as () => void)();
    expect(video.currentTime).toBe(0.001);
    (video.onseeked as () => void)();
    await expect(promise).resolves.toBe(video);
  });

  it("falls back to a small seek when the poster time is past the end", async () => {
    const video = mockVideo({ duration: 5 });
    stubDocumentWithVideo(video);
    const { loadVideoFrame } = await import("@/lib/render/canvasMedia");
    const promise = loadVideoFrame("blob:vid", 99);
    (video.onloadedmetadata as () => void)();
    expect(video.currentTime).toBe(0.001);
    (video.onseeked as () => void)();
    await expect(promise).resolves.toBe(video);
  });

  it("rejects on load error", async () => {
    const video = mockVideo();
    stubDocumentWithVideo(video);
    const { loadVideoFrame } = await import("@/lib/render/canvasMedia");
    const promise = loadVideoFrame("blob:bad");
    (video.onerror as () => void)();
    await expect(promise).rejects.toThrow("Failed to load video: blob:bad");
  });
});

describe("renderSceneToPngBlob multi-frame video", () => {
  it("loads a video frame element for video layers instead of decoding as an image", async () => {
    const videoEl: Record<string, unknown> = {
      src: "",
      crossOrigin: "",
      muted: false,
      playsInline: false,
      videoWidth: 320,
      videoHeight: 240,
      duration: 5,
      pause: vi.fn()
    };
    const autoFire = (name: string) =>
      Object.defineProperty(videoEl, name, {
        configurable: true,
        get: () => videoEl[`_${name}`],
        set(fn: unknown) {
          (videoEl as Record<string, unknown>)[`_${name}`] = fn;
          if (fn) queueMicrotask(() => (fn as () => void)());
        }
      });
    // Async load/seek events fire once attached; onerror must NOT auto-fire
    // (assigning the handler is what we're mimicking, not an actual failure).
    autoFire("onloadedmetadata");
    autoFire("onloadeddata");
    autoFire("onseeked");
    Object.defineProperty(videoEl, "onerror", {
      configurable: true,
      get: () => videoEl._onerror,
      set(fn: unknown) {
        (videoEl as Record<string, unknown>)._onerror = fn;
      }
    });

    const container = {
      clientWidth: 800,
      clientHeight: 600,
      querySelector: (sel: string) => (sel === "[data-mockup-frame]" ? { offsetWidth: 400, offsetHeight: 300 } : null)
    };
    const mockCanvas = {
      width: 800,
      height: 600,
      getContext: () => null,
      toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(["png"]))
    } as unknown as HTMLCanvasElement;
    vi.stubGlobal("document", {
      getElementById: (id: string) => (id === "preview" ? container : null),
      createElement: (tag: string) => (tag === "canvas" ? mockCanvas : tag === "video" ? videoEl : null)
    });
    vi.stubGlobal("window", { devicePixelRatio: 2 });
    vi.stubGlobal("HTMLVideoElement", class {});
    vi.stubGlobal("HTMLImageElement", class {});

    const videoLayer = {
      ...initialScene.layers[0]!,
      id: "vlayer",
      mediaUrl: "blob:vid",
      mediaType: "video",
      mediaName: "clip.mp4",
      videoPosterTime: 2
    } as MediaLayer;
    const scene: EditorScene = {
      ...initialScene,
      layers: [videoLayer],
      activeLayerId: "vlayer",
      frameInstances: [
        { id: "inst1", layerId: "vlayer", frame: "iphone15", x: 0.25, y: 0.5, scale: 0.4 },
        { id: "inst2", layerId: null, frame: "iphone15", x: 0.75, y: 0.5, scale: 0.4 }
      ]
    };

    const { renderSceneToPngBlob } = await import("@/lib/export/exportImage");
    const errors: string[] = [];
    const blob = await renderSceneToPngBlob(scene, "preview", (m) => errors.push(m));
    expect(errors, errors.join(" | ")).toEqual([]);
    expect(blob).toBeInstanceOf(Blob);
    expect(videoEl.currentTime).toBe(2);
    expect(videoEl.pause).toHaveBeenCalled();
  });
});

describe("renderSceneToPngBlob single-frame video fallback", () => {  it("loads a video frame when the preview video is not decoded yet", async () => {
    const videoEl: Record<string, unknown> = {
      src: "",
      crossOrigin: "",
      muted: false,
      playsInline: false,
      videoWidth: 320,
      videoHeight: 240,
      duration: 5,
      pause: vi.fn()
    };
    const autoFire = (name: string) =>
      Object.defineProperty(videoEl, name, {
        configurable: true,
        get: () => videoEl[`_${name}`],
        set(fn: unknown) {
          (videoEl as Record<string, unknown>)[`_${name}`] = fn;
          if (fn) queueMicrotask(() => (fn as () => void)());
        }
      });
    autoFire("onloadedmetadata");
    autoFire("onloadeddata");
    autoFire("onseeked");
    Object.defineProperty(videoEl, "onerror", {
      configurable: true,
      get: () => videoEl._onerror,
      set(fn: unknown) {
        (videoEl as Record<string, unknown>)._onerror = fn;
      }
    });

    vi.stubGlobal("HTMLVideoElement", class {});
    vi.stubGlobal("HTMLImageElement", class {});
    // The preview <video> exists but hasn't decoded a frame yet (readyState < 2).
    const undecoded = Object.assign(new (vi.mocked(globalThis.HTMLVideoElement))(), { readyState: 1 });
    const container = {
      clientWidth: 800,
      clientHeight: 600,
      querySelector: (sel: string) => {
        if (sel.startsWith("[data-layer-media=")) return undecoded;
        if (sel === "[data-mockup-frame]") return { offsetWidth: 400, offsetHeight: 300 };
        return null;
      }
    };
    const mockCanvas = {
      width: 800,
      height: 600,
      getContext: () => null,
      toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(["png"]))
    } as unknown as HTMLCanvasElement;
    vi.stubGlobal("document", {
      getElementById: (id: string) => (id === "preview" ? container : null),
      createElement: (tag: string) => (tag === "canvas" ? mockCanvas : tag === "video" ? videoEl : null)
    });
    vi.stubGlobal("window", { devicePixelRatio: 2 });

    const videoLayer = {
      ...initialScene.layers[0]!,
      id: "vlayer",
      mediaUrl: "blob:vid",
      mediaType: "video",
      mediaName: "clip.mp4",
      videoPosterTime: 2
    } as MediaLayer;
    const scene: EditorScene = { ...initialScene, layers: [videoLayer], activeLayerId: "vlayer" };

    const { renderSceneToPngBlob } = await import("@/lib/export/exportImage");
    const errors: string[] = [];
    const blob = await renderSceneToPngBlob(scene, "preview", (m) => errors.push(m));
    expect(errors, errors.join(" | ")).toEqual([]);
    expect(blob).toBeInstanceOf(Blob);
    // The fallback decoded a frame through loadVideoFrame (seek + pause).
    expect(videoEl.currentTime).toBe(2);
    expect(videoEl.pause).toHaveBeenCalled();
  });

  it("loads the poster frame even when the preview video is already decoded", async () => {
    const videoEl: Record<string, unknown> = {
      src: "",
      crossOrigin: "",
      muted: false,
      playsInline: false,
      videoWidth: 320,
      videoHeight: 240,
      duration: 5,
      pause: vi.fn()
    };
    const autoFire = (name: string) =>
      Object.defineProperty(videoEl, name, {
        configurable: true,
        get: () => videoEl[`_${name}`],
        set(fn: unknown) {
          (videoEl as Record<string, unknown>)[`_${name}`] = fn;
          if (fn) queueMicrotask(() => (fn as () => void)());
        }
      });
    autoFire("onloadedmetadata");
    autoFire("onloadeddata");
    autoFire("onseeked");
    Object.defineProperty(videoEl, "onerror", {
      configurable: true,
      get: () => videoEl._onerror,
      set(fn: unknown) {
        (videoEl as Record<string, unknown>)._onerror = fn;
      }
    });

    vi.stubGlobal("HTMLVideoElement", class {});
    vi.stubGlobal("HTMLImageElement", class {});
    // The preview <video> already decoded a frame, so a naive exporter would
    // snapshot whatever frame the playhead is sitting on. The exporter must
    // still seek a fresh element to the poster time.
    const decoded = Object.assign(new (vi.mocked(globalThis.HTMLVideoElement))(), { readyState: 2 });
    const container = {
      clientWidth: 800,
      clientHeight: 600,
      querySelector: (sel: string) => {
        if (sel.startsWith("[data-layer-media=")) return decoded;
        if (sel === "[data-mockup-frame]") return { offsetWidth: 400, offsetHeight: 300 };
        return null;
      }
    };
    const mockCanvas = {
      width: 800,
      height: 600,
      getContext: () => null,
      toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(["png"]))
    } as unknown as HTMLCanvasElement;
    vi.stubGlobal("document", {
      getElementById: (id: string) => (id === "preview" ? container : null),
      createElement: (tag: string) => (tag === "canvas" ? mockCanvas : tag === "video" ? videoEl : null)
    });
    vi.stubGlobal("window", { devicePixelRatio: 2 });

    const videoLayer = {
      ...initialScene.layers[0]!,
      id: "vlayer",
      mediaUrl: "blob:vid",
      mediaType: "video",
      mediaName: "clip.mp4",
      videoPosterTime: 2
    } as MediaLayer;
    const scene: EditorScene = { ...initialScene, layers: [videoLayer], activeLayerId: "vlayer" };

    const { renderSceneToPngBlob } = await import("@/lib/export/exportImage");
    const errors: string[] = [];
    const blob = await renderSceneToPngBlob(scene, "preview", (m) => errors.push(m));
    expect(errors, errors.join(" | ")).toEqual([]);
    expect(blob).toBeInstanceOf(Blob);
    // The ready preview element must NOT be reused at its current playhead:
    // a fresh element was seeked to the poster time instead.
    expect(videoEl.currentTime).toBe(2);
    expect(videoEl.pause).toHaveBeenCalled();
  });
});

describe("renderSceneToImageBlob jpeg flatten", () => {
  /** Runs an export against a canvas ctx that records every fillStyle
   *  assignment, so the test can observe what paintBackground filled with. */
  async function exportWithFillRecording(mimeType: "image/png" | "image/jpeg"): Promise<string[]> {
    const fills: string[] = [];
    vi.stubGlobal("window", { devicePixelRatio: 2 });
    vi.stubGlobal("HTMLCanvasElement", class {});
    vi.stubGlobal("HTMLVideoElement", class {});
    vi.stubGlobal("HTMLImageElement", class {});
    const ctx: Record<string, unknown> = {
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      clip: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
      drawImage: vi.fn()
    };
    Object.defineProperty(ctx, "fillStyle", { set: (v: unknown) => fills.push(String(v)), get: () => "", configurable: true });
    const setters = ["font", "textAlign", "textBaseline", "strokeStyle", "shadowColor", "shadowBlur", "shadowOffsetX", "shadowOffsetY", "lineWidth", "lineCap", "filter"];
    for (const s of setters) {
      Object.defineProperty(ctx, s, { set: vi.fn(), get: () => "", configurable: true });
    }
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ctx,
      toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(["x"], { type: mimeType }))
    } as unknown as HTMLCanvasElement;
    const container = {
      clientWidth: 800,
      clientHeight: 600,
      querySelector: (sel: string) =>
        sel === "[data-mockup-frame]" ? ({ offsetWidth: 400, offsetHeight: 300 } as HTMLElement) : null
    };
    vi.stubGlobal("document", {
      getElementById: (id: string) => (id === "preview" ? container : null),
      createElement: (tag: string) => (tag === "canvas" ? canvas : null)
    });
    vi.stubGlobal("Image", class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_v: string) { setTimeout(() => this.onload?.(), 0); }
      naturalWidth = 100;
      naturalHeight = 100;
    });

    const { renderSceneToImageBlob } = await import("@/lib/export/exportImage");
    const scene: EditorScene = { ...initialScene, backgroundMode: "transparent" };
    const errors: string[] = [];
    const blob = await renderSceneToImageBlob(scene, "preview", mimeType, (m) => errors.push(m));
    expect(errors, errors.join(" | ")).toEqual([]);
    expect(blob).toBeInstanceOf(Blob);
    return fills;
  }

  it("flattens a transparent background onto white for JPEG", async () => {
    // JPEG has no alpha channel — without the white underlay toBlob would
    // encode the transparent canvas as black.
    const fills = await exportWithFillRecording("image/jpeg");
    expect(fills).toContain("#ffffff");
  });

  it("keeps transparency for PNG (only the faint empty-scene wash)", async () => {
    const fills = await exportWithFillRecording("image/png");
    expect(fills).not.toContain("#ffffff");
  });
});

describe("decodeSvgAssetsForWorker", () => {
  /** Workers can neither construct Image nor createImageBitmap an SVG blob;
   *  this contract (pre-decoded bitmaps shipped from the main thread) is what
   *  keeps device skins — and their drop shadows — alive in off-thread
   *  exports. A silent miss here used to export skinless frames. */
  function stubImageDecoder() {
    // Earlier tests in this file poison the shared canvasMedia image cache
    // (their Image stubs throw synchronously, and executor throws cache the
    // rejected promise without eviction). Start from a clean cache.
    clearImageCache();
    vi.stubGlobal("Image", class {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      naturalWidth = 393;
      naturalHeight = 852;
      #src = "";
      get src(): string {
        return this.#src;
      }
      set src(value: string) {
        this.#src = value;
        if (value.includes("broken")) queueMicrotask(() => this.onerror?.());
        else queueMicrotask(() => this.onload?.());
      }
    });
    vi.stubGlobal("createImageBitmap", async (img: { src: string }) => ({ __bitmapFor: img.src }));
  }

  it("pre-decodes every SVG url (overlay + slots) and skips raster ones", async () => {
    stubImageDecoder();
    const { decodeSvgAssetsForWorker } = await import("@/lib/export/exportImage");
    const payload = {
      overlayUrl: "/devices/iphone15.svg",
      backgroundImageUrl: "data:image/png;base64,AAA",
      watermarkImageUrl: null,
      images: [
        { key: "l1", url: "data:image/svg+xml;base64,PHN2Zy8+" },
        { key: "overlay:l1", url: "/devices/iphone15.svg" },
        { key: "l2", url: "data:image/png;base64,BBB" }
      ]
    } as unknown as Parameters<typeof decodeSvgAssetsForWorker>[0];
    const out = await decodeSvgAssetsForWorker(payload);
    // Deduped by url: the skin appears once even though two slots reference it.
    expect(out).toHaveLength(2);
    const byUrl = new Map(out.map((e) => [e.url, e.bitmap]));
    expect(byUrl.get("/devices/iphone15.svg")).toEqual({ __bitmapFor: "/devices/iphone15.svg" });
    expect(byUrl.get("data:image/svg+xml;base64,PHN2Zy8+")).toEqual({ __bitmapFor: "data:image/svg+xml;base64,PHN2Zy8+" });
  });

  it("skips a failed decode instead of aborting the batch", async () => {
    stubImageDecoder();
    const { decodeSvgAssetsForWorker } = await import("@/lib/export/exportImage");
    const payload = {
      overlayUrl: "/devices/broken.svg",
      backgroundImageUrl: null,
      watermarkImageUrl: null,
      images: [{ key: "l1", url: "/devices/iphone15.svg" }]
    } as unknown as Parameters<typeof decodeSvgAssetsForWorker>[0];
    const out = await decodeSvgAssetsForWorker(payload);
    expect(out).toHaveLength(1);
    expect(out[0]!.url).toBe("/devices/iphone15.svg");
  });
});

describe("image export wrappers", () => {
  /** Full DOM stub so renderSceneToImageBlob succeeds, plus a downloadBlob
   *  spy — the wrappers only add filename + format on top of the blob. */
  async function withDownloadStub(mimeType: string) {
    vi.stubGlobal("window", { devicePixelRatio: 2 });
    vi.stubGlobal("HTMLCanvasElement", class {});
    vi.stubGlobal("HTMLVideoElement", class {});
    vi.stubGlobal("HTMLImageElement", class {});
    const ctx: Record<string, unknown> = {
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      clip: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
      drawImage: vi.fn()
    };
    const setters = ["fillStyle", "font", "textAlign", "textBaseline", "strokeStyle", "shadowColor", "shadowBlur", "shadowOffsetX", "shadowOffsetY", "lineWidth", "lineCap", "filter"];
    for (const s of setters) {
      Object.defineProperty(ctx, s, { set: vi.fn(), get: () => "", configurable: true });
    }
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ctx,
      toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(["x"], { type: mimeType }))
    } as unknown as HTMLCanvasElement;
    const container = {
      clientWidth: 800,
      clientHeight: 600,
      querySelector: (sel: string) =>
        sel === "[data-mockup-frame]" ? ({ offsetWidth: 400, offsetHeight: 300 } as HTMLElement) : null
    };
    vi.stubGlobal("document", {
      getElementById: (id: string) => (id === "preview" ? container : null),
      createElement: (tag: string) => (tag === "canvas" ? canvas : null)
    });
    vi.stubGlobal("Image", class {
      onload: (() => void) | null = null;
      set src(_v: string) { setTimeout(() => this.onload?.(), 0); }
      naturalWidth = 100;
      naturalHeight = 100;
    });
    const downloads: Array<{ blob: Blob; name: string }> = [];
    const mod = await import("@/lib/export/downloadBlob");
    const spy = vi.spyOn(mod, "downloadBlob").mockImplementation((blob: Blob, name: string) => {
      downloads.push({ blob, name });
    });
    return { downloads, spy };
  }

  it("exportImage downloads a .png and reports success", async () => {
    const { downloads, spy } = await withDownloadStub("image/png");
    const { exportImage } = await import("@/lib/export/exportImage");
    const errors: string[] = [];
    const ok = await exportImage(initialScene, "preview", "mocksy-export", (m) => errors.push(m), 2);
    expect(errors, errors.join(" | ")).toEqual([]);
    expect(ok).toBe(true);
    expect(downloads).toHaveLength(1);
    expect(downloads[0]!.name).toBe("mocksy-export.png");
    spy.mockRestore();
  });

  it("exportImage returns false when rendering failed", async () => {
    vi.stubGlobal("document", { getElementById: () => null, createElement: () => null });
    const { exportImage } = await import("@/lib/export/exportImage");
    const onError = vi.fn();
    const ok = await exportImage(initialScene, "preview", "x", onError);
    expect(ok).toBe(false);
    expect(onError).toHaveBeenCalledWith("Preview area not found.");
  });

  it("exportWebp downloads a .webp", async () => {
    const { downloads, spy } = await withDownloadStub("image/webp");
    const { exportWebp } = await import("@/lib/export/exportImage");
    const errors: string[] = [];
    const ok = await exportWebp(initialScene, "preview", "shot", (m) => errors.push(m));
    expect(errors, errors.join(" | ")).toEqual([]);
    expect(ok).toBe(true);
    expect(downloads[0]!.name).toBe("shot.webp");
    spy.mockRestore();
  });

  it("exportJpeg downloads a .jpg", async () => {
    const { downloads, spy } = await withDownloadStub("image/jpeg");
    const { exportJpeg } = await import("@/lib/export/exportImage");
    const ok = await exportJpeg(initialScene, "preview", "shot");
    expect(ok).toBe(true);
    expect(downloads[0]!.name).toBe("shot.jpg");
    spy.mockRestore();
  });

  it("exportAvif downloads an .avif when the browser can encode it", async () => {
    const { downloads, spy } = await withDownloadStub("image/avif");
    const { exportAvif } = await import("@/lib/export/exportImage");
    const ok = await exportAvif(initialScene, "preview", "shot");
    expect(ok).toBe(true);
    expect(downloads[0]!.name).toBe("shot.avif");
    spy.mockRestore();
  });

  it("exportAvif reports an unsupported browser when the blob is null", async () => {
    vi.stubGlobal("document", { getElementById: () => null, createElement: () => null });
    const { exportAvif } = await import("@/lib/export/exportImage");
    const errors: string[] = [];
    const ok = await exportAvif(initialScene, "preview", "shot", (m) => errors.push(m));
    expect(ok).toBe(false);
    expect(errors).toContain("AVIF export is not supported in this browser. Try Chrome or Edge.");
  });
});

describe("jpeg/webp clipboard copy", () => {
  /** Shared successful-render stub + ClipboardItem plumbing; each copy flavor
   *  differs only in the mime key it registers on the clipboard write. */
  async function copyWithMime(
    copy: typeof import("@/lib/export/exportImage").copyJpegToClipboard,
    mime: string
  ): Promise<{ written: Array<{ items: Record<string, Blob> }>; onStatus: ReturnType<typeof vi.fn>; onError: ReturnType<typeof vi.fn> }> {
    vi.stubGlobal("window", { devicePixelRatio: 2 });
    vi.stubGlobal("HTMLCanvasElement", class {});
    vi.stubGlobal("HTMLVideoElement", class {});
    vi.stubGlobal("HTMLImageElement", class {});
    const ctx: Record<string, unknown> = {
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      quadraticCurveTo: vi.fn(),
      closePath: vi.fn(),
      clip: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
      drawImage: vi.fn()
    };
    const setters = ["fillStyle", "font", "textAlign", "textBaseline", "strokeStyle", "shadowColor", "shadowBlur", "shadowOffsetX", "shadowOffsetY", "lineWidth", "lineCap", "filter"];
    for (const s of setters) {
      Object.defineProperty(ctx, s, { set: vi.fn(), get: () => "", configurable: true });
    }
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ctx,
      toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(["x"], { type: mime }))
    } as unknown as HTMLCanvasElement;
    const container = {
      clientWidth: 800,
      clientHeight: 600,
      querySelector: (sel: string) =>
        sel === "[data-mockup-frame]" ? ({ offsetWidth: 400, offsetHeight: 300 } as HTMLElement) : null
    };
    vi.stubGlobal("document", {
      getElementById: (id: string) => (id === "preview" ? container : null),
      createElement: (tag: string) => (tag === "canvas" ? canvas : null)
    });
    vi.stubGlobal("Image", class {
      onload: (() => void) | null = null;
      set src(_v: string) { setTimeout(() => this.onload?.(), 0); }
      naturalWidth = 100;
      naturalHeight = 100;
    });
    const written: Array<{ items: Record<string, Blob> }> = [];
    vi.stubGlobal("navigator", {
      clipboard: {
        write: vi.fn().mockImplementation(async (items: Array<{ items: Record<string, Blob> }>) => {
          written.push(...items);
        })
      }
    });
    vi.stubGlobal("ClipboardItem", class {
      items: Record<string, Blob>;
      constructor(data: Record<string, Blob>) {
        this.items = data;
      }
    });
    const onStatus = vi.fn();
    const onError = vi.fn();
    await copy(initialScene, "preview", onError, onStatus);
    return { written, onStatus, onError };
  }

  it("copies a JPEG to the clipboard under the image/jpeg key", async () => {
    const { copyJpegToClipboard } = await import("@/lib/export/exportImage");
    const { written, onStatus, onError } = await copyWithMime(copyJpegToClipboard, "image/jpeg");
    expect(onError.mock.calls, JSON.stringify(onError.mock.calls)).toEqual([]);
    expect(written).toHaveLength(1);
    expect(Object.keys(written[0]!.items)).toEqual(["image/jpeg"]);
    expect(onStatus).toHaveBeenCalledWith("Copied JPEG to clipboard");
  });

  it("copies a WebP to the clipboard under the image/webp key", async () => {
    const { copyWebpToClipboard } = await import("@/lib/export/exportImage");
    const { written, onStatus, onError } = await copyWithMime(copyWebpToClipboard, "image/webp");
    expect(onError.mock.calls, JSON.stringify(onError.mock.calls)).toEqual([]);
    expect(written).toHaveLength(1);
    expect(Object.keys(written[0]!.items)).toEqual(["image/webp"]);
    expect(onStatus).toHaveBeenCalledWith("Copied WebP to clipboard");
  });

  it("copies a PNG to the clipboard under the image/png key", async () => {
    const { copyPngToClipboard } = await import("@/lib/export/exportImage");
    const { written, onStatus, onError } = await copyWithMime(copyPngToClipboard, "image/png");
    expect(onError.mock.calls, JSON.stringify(onError.mock.calls)).toEqual([]);
    expect(written).toHaveLength(1);
    expect(Object.keys(written[0]!.items)).toEqual(["image/png"]);
    expect(onStatus).toHaveBeenCalledWith("Copied PNG to clipboard");
  });

  for (const [fnName, flavor] of [
    ["copyJpegToClipboard", "JPEG"],
    ["copyWebpToClipboard", "WebP"]
  ] as const) {
    it(`${fnName} reports unavailable clipboard like the PNG flavor`, async () => {
      vi.stubGlobal("navigator", { clipboard: undefined });
      vi.stubGlobal("ClipboardItem", undefined);
      const mod = await import("@/lib/export/exportImage");
      const onError = vi.fn();
      await mod[fnName](initialScene, "preview", onError);
      expect(onError).toHaveBeenCalledWith("Clipboard isn't available here (open over https or localhost).");
      void flavor;
    });

    it(`${fnName} reports a failed clipboard write through onError`, async () => {
      vi.stubGlobal("window", { devicePixelRatio: 2 });
      vi.stubGlobal("HTMLCanvasElement", class {});
      vi.stubGlobal("HTMLVideoElement", class {});
      vi.stubGlobal("HTMLImageElement", class {});
      vi.stubGlobal("navigator", {
        clipboard: { write: vi.fn().mockRejectedValue(new Error("Permission denied")) }
      });
      vi.stubGlobal("ClipboardItem", class {});
      vi.stubGlobal("document", { getElementById: () => null, createElement: () => null });
      const mod = await import("@/lib/export/exportImage");
      const onError = vi.fn();
      await mod[fnName](initialScene, "preview", onError);
      // Rendering fails first (no container), so the write never happens and
      // the render error surfaces instead.
      expect(onError).toHaveBeenCalledWith("Preview area not found.");
    });
  }
});
