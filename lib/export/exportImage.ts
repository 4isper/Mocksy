"use client";

import type { EditorScene, ExportSize } from "@/lib/types/editor";
import { loadDepthCutout, loadImage, loadVideoFrame } from "@/lib/render/canvasMedia";
import { renderMockupToCanvas } from "@/lib/render/renderMockup";
import { getFrameSpec } from "@/lib/render/frames";
import { isVideoLayer } from "@/lib/render/mediaKind";
import { downloadBlob } from "@/lib/export/downloadBlob";
import { encodeCanvasToBlob } from "@/lib/export/offthreadEncode";
import { renderSceneInWorker } from "@/lib/export/offthreadRender";
import {
  buildRenderWorkerPayload,
  canRenderSceneInWorker,
  isSvgAssetUrl,
  type RenderWorkerPayload
} from "@/lib/render/renderWorkerProtocol";
import { resolveExportTransform, waitForImage, layerMediaSelector } from "@/lib/export/exportImageCore";
import { fitRatioForCustomSize, intrinsicExportSize } from "@/lib/export/exportSize";
import { singleFrameCssSize, isVisibleFrameInstance } from "@/lib/render/frameGeometry";
import { loadExportAssets } from "@/lib/export/exportAssets";

/** Escapes a value for use inside a double-quoted CSS attribute selector. */
function escapeSelectorValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/**
 * Rasterizes every SVG asset referenced by the payload (device skins, custom
 * frames, SVG media/backgrounds/watermarks) into transferred ImageBitmaps.
 * Workers can't decode SVG themselves (no Image constructor, and
 * createImageBitmap rejects SVG blobs), so this runs on the main thread right
 * before the payload ships. Failures are skipped: the worker then throws for
 * mandatory slots (overlay) or degrades optional ones, and the export falls
 * back to the main-thread render. Exported for tests — this contract is what
 * keeps device skins (and their drop shadows) alive in off-thread exports.
 */
export async function decodeSvgAssetsForWorker(payload: RenderWorkerPayload): Promise<Array<{ url: string; bitmap: ImageBitmap }>> {
  const urls = new Set<string>();
  if (payload.overlayUrl && isSvgAssetUrl(payload.overlayUrl)) urls.add(payload.overlayUrl);
  if (payload.backgroundImageUrl && isSvgAssetUrl(payload.backgroundImageUrl)) urls.add(payload.backgroundImageUrl);
  if (payload.watermarkImageUrl && isSvgAssetUrl(payload.watermarkImageUrl)) urls.add(payload.watermarkImageUrl);
  for (const slot of payload.images) {
    if (isSvgAssetUrl(slot.url)) urls.add(slot.url);
  }
  const out: Array<{ url: string; bitmap: ImageBitmap }> = [];
  await Promise.all(
    [...urls].map(async (url) => {
      try {
        const img = await loadImage(url);
        out.push({ url, bitmap: await createImageBitmap(img) });
      } catch {
        // Skipped: the worker's strict/optional decode handles the miss.
      }
    })
  );
  return out;
}

/**
 * Renders the current scene to a raster `Blob` (PNG, JPEG or WebP) at an
 * intrinsic, viewport-independent resolution (see exportSize.ts), reusing the
 * exact geometry the preview uses (frame box, zoom/animation transform, overlay
 * skin, transparent background). Returns null
 * (and routes the reason through `onError`) when the scene can't be rendered
 * or the canvas can't be read. Shared by `exportImage`, `exportWebp`,
 * `exportJpeg` and `copyPngToClipboard`.
 */
export async function renderSceneToImageBlob(
  scene: EditorScene,
  containerId: string,
  mimeType: "image/png" | "image/webp" | "image/jpeg" | "image/avif",
  onError?: (message: string) => void,
  /** Pixel ratio for the export. Defaults to `Math.max(2, devicePixelRatio)`
   *  when omitted so existing callers keep 2× output on standard displays. */
  scale?: number,
  /** Absolute output size in pixels. When width/height > 0, overrides `scale`:
   *  the canvas is exactly that size and the frame scales to fit (keeping its
   *  aspect ratio, letterboxed within the canvas). */
  customSize?: ExportSize | null,
  /** Live layer selection from the store root; defaults to the scene snapshot. */
  activeLayerId: string | null = scene.activeLayerId
): Promise<Blob | null> {
  try {
    const node = document.getElementById(containerId);
    if (!node) {
      onError?.("Preview area not found.");
      return null;
    }

    const isMultiFrame = scene.frameInstances.length > 0;
    const active = scene.layers.find((l) => l.id === activeLayerId) ?? scene.layers[0];
    let media: CanvasImageSource | null = null;

    // Single-frame mode paints EVERY visible layer's media (the CSS preview
    // stacks them in the media slot), so resolve media per layer, not just for
    // the active one. Multi-frame mode loads per-instance media further below.
    let singleFrameMedias: Map<string, CanvasImageSource | null> | undefined;
    // Depth subject cutouts keyed by layer id (preloaded beside the media).
    let depthImages: Map<string, CanvasImageSource | null> | undefined;
    if (!isMultiFrame) {
      singleFrameMedias = new Map();
      depthImages = new Map();
      for (const layer of scene.layers) {
        if (layer.hidden || !layer.mediaUrl) continue;
        try {
          const depth = await loadDepthCutout(layer);
          if (depth) depthImages.set(layer.id, depth);
        } catch {
          // Undecodable cutout — export proceeds without the subject.
        }
        if (isVideoLayer(layer)) {
          // Always capture the layer's poster frame for a video layer: reusing
          // the preview element would snapshot whatever frame its playhead
          // happens to be on, making the export depend on transient preview
          // state (and differ from the multi-frame path, which always loads
          // the poster frame).
          try {
            singleFrameMedias.set(layer.id, await loadVideoFrame(layer.mediaUrl, layer.videoPosterTime ?? 0));
          } catch {
            singleFrameMedias.set(layer.id, null);
          }
          continue;
        }
        // Resolve the layer's media element by identity, never by DOM order:
        // the preview container also holds unrelated <img>s (device-skin
        // overlays, the watermark logo) and other layers' media, which a blind
        // querySelector would export with this layer's fit/filters applied.
        const el = node.querySelector(layerMediaSelector(layer.id));
        if (el instanceof HTMLImageElement) {
          await waitForImage(el);
          singleFrameMedias.set(layer.id, el);
        } else {
          try {
            singleFrameMedias.set(layer.id, await loadImage(layer.mediaUrl));
          } catch {
            singleFrameMedias.set(layer.id, null);
          }
        }
      }
      media = (active && singleFrameMedias.get(active.id)) || null;
    }

    const hasCustomSize = customSize !== null && customSize !== undefined && customSize.width > 0 && customSize.height > 0;
    // Exports anchor to the scene's intrinsic artboard (exportSize.ts), not to
    // the live preview's CSS box — so the output is identical regardless of
    // window size, browser page zoom or devicePixelRatio. The scale argument
    // is a pure quality multiplier on top of that base.
    const base = intrinsicExportSize(scene, 1);
    const pixelRatio = hasCustomSize
      ? fitRatioForCustomSize(scene, customSize)
      : typeof scale === "number" && scale > 0
        ? scale
        : 2;

    const canvas = document.createElement("canvas");
    const canvasWidth = Math.max(1, Math.round(hasCustomSize ? customSize.width : base.width * pixelRatio));
    const canvasHeight = Math.max(1, Math.round(hasCustomSize ? customSize.height : base.height * pixelRatio));
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;

    // Frame box comes from the same pure math as the CSS layout instead of a
    // DOM measurement, keeping exports deterministic (and correct in tests).
    const frameCss = isMultiFrame ? undefined : singleFrameCssSize(scene, base.width, base.height);
    const frameWidth = frameCss ? Math.max(1, Math.round(frameCss.w * pixelRatio)) : undefined;
    const frameHeight = frameCss ? Math.max(1, Math.round(frameCss.h * pixelRatio)) : undefined;

    const transform = resolveExportTransform(scene, activeLayerId);

    // JPEG has no alpha channel: a transparent background would encode as
    // black. Flatten onto white instead (same call the video pipeline makes
    // with black) so both render paths — worker and main thread — agree.
    const jpegFlattenFill = mimeType === "image/jpeg" && scene.backgroundMode === "transparent" ? "#ffffff" : undefined;

    // Fast path: render the whole composite inside a worker so big exports
    // don't block input. Video layers can't decode off-thread and any worker
    // hiccup resolves null, both falling through to the synchronous path.
    if (canRenderSceneInWorker(scene, activeLayerId)) {
      const payload = buildRenderWorkerPayload({
        id: 0,
        scene,
        activeLayerId,
        width: canvasWidth,
        height: canvasHeight,
        pixelRatio,
        mimeType,
        transform,
        frameWidth,
        frameHeight,
        backgroundFill: jpegFlattenFill
      });
      if (payload) {
        const predecoded = await decodeSvgAssetsForWorker(payload);
        const blob = await renderSceneInWorker(payload, predecoded);
        if (blob) return blob;
      }
    }

    const { overlay, backgroundImage, watermarkImage } = await loadExportAssets(scene);

    // For multi-frame mode, load media for each frame's layer
    let layerMedias: Map<string, CanvasImageSource | null> | undefined;
    // For multi-frame mode, load overlay for each frame with isOverlay spec
    let frameOverlays: Map<string, CanvasImageSource | null> | undefined;
    if (scene.frameInstances.length > 0) {
      layerMedias = new Map();
      frameOverlays = new Map();
      depthImages = new Map();
      // Hidden layers' instances aren't rendered — skip their media too. All
      // loads run concurrently: each instance waits on its own media + skin
      // fetch instead of queueing behind every earlier frame's round-trip.
        const visible = scene.frameInstances.filter((inst) => isVisibleFrameInstance(scene, inst));
        const loaded = await Promise.all(
          visible.map(async (inst) => {
            const layer = scene.layers.find((l) => l.id === inst.layerId);
            let media: CanvasImageSource | null = null;
            let hasMedia = false;
            if (layer?.mediaUrl) {
              hasMedia = true;
              try {
                // An <img> can't decode a video URL; load video frames through a
                // <video> element that has actually decoded a frame, so the static
                // export shows the poster frame instead of an empty screen.
                media = isVideoLayer(layer)
                  ? await loadVideoFrame(layer.mediaUrl, layer.videoPosterTime ?? 0)
                  : await loadImage(layer.mediaUrl);
              } catch {
                media = null;
              }
            }
            // Load the overlay skin for this instance's frame + material.
            let overlay: CanvasImageSource | null = null;
            let hasOverlay = false;
            const instSpec = getFrameSpec(inst.frame, scene.customFrame, inst.material);
            if (instSpec.isOverlay && instSpec.asset) {
              try {
                overlay = await loadImage(instSpec.asset);
                hasOverlay = true;
              } catch {
                // Overlay failed to load - leave empty
              }
            }
        let depth: CanvasImageSource | null = null;
        try {
          depth = await loadDepthCutout(layer);
        } catch {
          // Undecodable cutout — export proceeds without the subject.
        }
        return { inst, layerId: layer?.id ?? null, media, hasMedia, overlay, hasOverlay, depth };
      })
    );
      // Apply in instance order. Skins are keyed by instance id (two
      // instances can share a layer with different materials); media stays
      // keyed by layer id (shared between instances).
      for (const { inst, layerId, media, hasMedia, overlay, hasOverlay, depth } of loaded) {
        if (hasMedia && layerId) layerMedias.set(layerId, media);
        if (hasOverlay && overlay && inst.id) frameOverlays.set(inst.id, overlay);
        if (depth && layerId) depthImages.set(layerId, depth);
      }
    }

    renderMockupToCanvas(
      canvas,
      scene,
      media,
      undefined,
      undefined,
      frameWidth,
      frameHeight,
      pixelRatio,
      transform,
      jpegFlattenFill,
      overlay,
      backgroundImage,
      isMultiFrame ? layerMedias : singleFrameMedias,
      frameOverlays,
      activeLayerId,
      watermarkImage,
      depthImages
    );

    const imageBlob = await encodeCanvasToBlob(canvas, mimeType);
    if (!imageBlob) {
      onError?.("Failed to render image.");
      return null;
    }
    return imageBlob;
  } catch (err) {
    onError?.(err instanceof Error ? err.message : "Image export failed.");
    return null;
  }
}

/** PNG-specific wrapper around `renderSceneToImageBlob`. */
export async function renderSceneToPngBlob(
  scene: EditorScene,
  containerId: string,
  onError?: (message: string) => void,
  scale?: number,
  customSize?: ExportSize | null,
  activeLayerId: string | null = scene.activeLayerId
): Promise<Blob | null> {
  return renderSceneToImageBlob(scene, containerId, "image/png", onError, scale, customSize, activeLayerId);
}

export async function exportImage(
  scene: EditorScene,
  containerId: string,
  filename: string,
  onError?: (message: string) => void,
  /** Export pixel ratio (1×/2×/4×), read from the editor's PNG scale control. */
  scale?: number,
  /** Absolute output size in pixels; overrides `scale` when set. */
  customSize?: ExportSize | null,
  activeLayerId: string | null = scene.activeLayerId
): Promise<boolean> {
  const blob = await renderSceneToPngBlob(scene, containerId, onError, scale, customSize, activeLayerId);
  if (!blob) return false;
  downloadBlob(blob, `${filename}.png`);
  return true;
}

/**
 * Exports the scene as a static WebP image (lossy, ~half the PNG size for
 * photos). Rendered through the same canvas pipeline as PNG so the output
 * matches the preview pixel-for-pixel.
 */
export async function exportWebp(
  scene: EditorScene,
  containerId: string,
  filename: string,
  onError?: (message: string) => void,
  /** Export pixel ratio (1×/2×/4×), read from the editor's scale control. */
  scale?: number,
  /** Absolute output size in pixels; overrides `scale` when set. */
  customSize?: ExportSize | null,
  activeLayerId: string | null = scene.activeLayerId
): Promise<boolean> {
  const blob = await renderSceneToImageBlob(scene, containerId, "image/webp", onError, scale, customSize, activeLayerId);
  if (!blob) return false;
  downloadBlob(blob, `${filename}.webp`);
  return true;
}

/**
 * Exports the scene as a static JPEG image (lossy, universally supported).
 * Rendered through the same canvas pipeline as PNG; a transparent background
 * is flattened onto white because JPEG has no alpha channel.
 */
export async function exportJpeg(
  scene: EditorScene,
  containerId: string,
  filename: string,
  onError?: (message: string) => void,
  /** Export pixel ratio (1×/2×/4×), read from the editor's scale control. */
  scale?: number,
  /** Absolute output size in pixels; overrides `scale` when set. */
  customSize?: ExportSize | null,
  activeLayerId: string | null = scene.activeLayerId
): Promise<boolean> {
  const blob = await renderSceneToImageBlob(scene, containerId, "image/jpeg", onError, scale, customSize, activeLayerId);
  if (!blob) return false;
  downloadBlob(blob, `${filename}.jpg`);
  return true;
}

/**
 * Exports the scene as a static AVIF image. AVIF encoding via canvas is only
 * supported in Chromium-based browsers (Chrome 121+); other browsers will fail
 * gracefully with an error message through `onError`.
 */
export async function exportAvif(
  scene: EditorScene,
  containerId: string,
  filename: string,
  onError?: (message: string) => void,
  scale?: number,
  customSize?: ExportSize | null,
  activeLayerId: string | null = scene.activeLayerId
): Promise<boolean> {
  const blob = await renderSceneToImageBlob(scene, containerId, "image/avif", onError, scale, customSize, activeLayerId);
  if (!blob) {
    onError?.("AVIF export is not supported in this browser. Try Chrome or Edge.");
    return false;
  }
  downloadBlob(blob, `${filename}.avif`);
  return true;
}

/**
 * Copies a PNG snapshot of the scene to the system clipboard. Handy for pasting
 * a mockup straight into Slack/Notion without a file download. Needs a secure
 * context (https or localhost) and the Clipboard Image write permission; falls
 * back through `onError` when unavailable.
 */
export async function copyPngToClipboard(
  scene: EditorScene,
  containerId: string,
  onError?: (message: string) => void,
  onStatus?: (message: string) => void,
  /** Export pixel ratio (1×/2×/4×), read from the editor's PNG scale control. */
  scale?: number,
  /** Absolute output size in pixels; overrides `scale` when set. */
  customSize?: ExportSize | null,
  activeLayerId: string | null = scene.activeLayerId
) {
  try {
    if (typeof navigator === "undefined" || !navigator.clipboard || typeof ClipboardItem === "undefined") {
      onError?.("Clipboard isn't available here (open over https or localhost).");
      return;
    }
    const blob = await renderSceneToPngBlob(scene, containerId, onError, scale, customSize, activeLayerId);
    if (!blob) return;
    await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
    onStatus?.("Copied PNG to clipboard");
  } catch (err) {
    onError?.(err instanceof Error ? err.message : "Could not copy the image.");
  }
}

/** Copies a JPEG snapshot to the clipboard. Transparent backgrounds are
 *  flattened onto white because JPEG has no alpha channel. */
export async function copyJpegToClipboard(
  scene: EditorScene,
  containerId: string,
  onError?: (message: string) => void,
  onStatus?: (message: string) => void,
  scale?: number,
  customSize?: ExportSize | null,
  activeLayerId: string | null = scene.activeLayerId
) {
  try {
    if (typeof navigator === "undefined" || !navigator.clipboard || typeof ClipboardItem === "undefined") {
      onError?.("Clipboard isn't available here (open over https or localhost).");
      return;
    }
    const blob = await renderSceneToImageBlob(scene, containerId, "image/jpeg", onError, scale, customSize, activeLayerId);
    if (!blob) return;
    await navigator.clipboard.write([new ClipboardItem({ "image/jpeg": blob })]);
    onStatus?.("Copied JPEG to clipboard");
  } catch (err) {
    onError?.(err instanceof Error ? err.message : "Could not copy the image.");
  }
}

/** Copies a WebP snapshot to the clipboard. */
export async function copyWebpToClipboard(
  scene: EditorScene,
  containerId: string,
  onError?: (message: string) => void,
  onStatus?: (message: string) => void,
  scale?: number,
  customSize?: ExportSize | null,
  activeLayerId: string | null = scene.activeLayerId
) {
  try {
    if (typeof navigator === "undefined" || !navigator.clipboard || typeof ClipboardItem === "undefined") {
      onError?.("Clipboard isn't available here (open over https or localhost).");
      return;
    }
    const blob = await renderSceneToImageBlob(scene, containerId, "image/webp", onError, scale, customSize, activeLayerId);
    if (!blob) return;
    await navigator.clipboard.write([new ClipboardItem({ "image/webp": blob })]);
    onStatus?.("Copied WebP to clipboard");
  } catch (err) {
    onError?.(err instanceof Error ? err.message : "Could not copy the image.");
  }
}

// Re-exported for callers that previously imported these pure helpers from the
// image export module; they now live in exportImageCore (DOM-free, shared with
// the SVG/HTML exporters).
export { resolveExportTransform, waitForImage } from "@/lib/export/exportImageCore";
