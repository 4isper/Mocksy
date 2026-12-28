"use client";

import type { EditorScene } from "@/lib/types/editor";
import { computeFrameBox, computeFrameInstances, isVisibleFrameInstance, singleFrameCssSize, type FrameBox } from "@/lib/render/frameGeometry";
import { intrinsicExportSize } from "@/lib/export/exportSize";
import { getFrameSpec, frameViewBox } from "@/lib/render/frames";
import { isBrowserFrameSpec } from "@/lib/render/browserChrome";
import { loadImage, loadVideoFrame } from "@/lib/render/canvasMedia";
import { resolveExportTransform, waitForImage, layerMediaSelector } from "@/lib/export/exportImageCore";
import { isVideoLayer } from "@/lib/render/mediaKind";
import { isTextLayer } from "@/lib/render/layerText";
import { buildEmbeddedFontCss, collectFontStacks } from "@/lib/export/fontEmbed";
import { downloadBlob } from "@/lib/export/downloadBlob";
import { buildSvgMarkup, type SvgFrameGroup, type SvgExportOptions } from "@/lib/export/svgMarkup";

export { buildSvgMarkup };
export type { SvgFrameGroup, SvgExportOptions };

function loadMediaElement(src: string): Promise<HTMLImageElement> {
  return loadImage(src);
}

/**
 * Converts a media URL to a data: URL plus its intrinsic size. Data URLs pass
 * through untouched; blob/http URLs are re-encoded through a canvas so the SVG
 * stays self-contained.
 */
export async function mediaToDataUrl(src: string): Promise<{ href: string; width: number; height: number } | null> {
  try {
    const img = await loadMediaElement(src);
    const width = img.naturalWidth || img.width || 1;
    const height = img.naturalHeight || img.height || 1;
    if (src.startsWith("data:")) return { href: src, width, height };
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { href: src, width, height };
    ctx.drawImage(img, 0, 0);
    return { href: canvas.toDataURL("image/png"), width, height };
  } catch {
    return null;
  }
}

/** Captures the current frame of a preview <video> as a PNG data URL. */
export function videoToDataUrl(video: HTMLVideoElement): { href: string; width: number; height: number } | null {
  if (!video.videoWidth || !video.videoHeight) return null;
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  try {
    ctx.drawImage(video, 0, 0);
    return { href: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height };
  } catch {
    return null;
  }
}

/** Fetches a device-skin SVG and returns its inner markup for inlining. */
export async function inlineSvgAsset(asset: string): Promise<string | null> {
  try {
    const res = await fetch(asset);
    const text = await res.text();
    // Strip XML declarations, the <svg> root wrapper and closing tag so the
    // inner markup can be inlined into a <g>. The replacement is deliberately
    // simple — device skins are authored in-house and never contain nested
    // <svg> elements or CDATA sections.
    return text
      .replace(/<\?xml[^>]*\?>/gi, "")
      .replace(/<svg[\s\S]*?>/i, "<g>")
      .replace(/<\/svg>\s*$/i, "</g>")
      .trim();
  } catch {
    return null;
  }
}

export interface StandaloneSvg {
  markup: string;
  width: number;
  height: number;
}

/**
 * Builds a standalone SVG document from the live preview. Geometry is
 * measured from the DOM (so it matches the PNG/video exports), media is
 * embedded as data URLs, and overlay device skins are inlined so the result
 * opens cleanly in Figma/Illustrator/browsers. Shared by the SVG and PDF
 * exporters so both stay pixel-identical. Returns null when the preview
 * area is missing.
 */
export async function buildStandaloneSvg(
  scene: EditorScene,
  containerId: string,
  activeLayerId: string | null = scene.activeLayerId
): Promise<StandaloneSvg | null> {
  const node = document.getElementById(containerId);
  if (!node) return null;
    // Anchor the SVG canvas to the scene's intrinsic artboard (exportSize.ts)
    // so vector output matches the raster exports and never depends on the
    // preview's on-screen size.
    const base = intrinsicExportSize(scene, 1);
    const width = base.width;
    const height = base.height;
    // Single-frame box from pure scene math (mirrors the CSS contain logic).
    const frameCss = scene.frameInstances.length > 0 ? undefined : singleFrameCssSize(scene, width, height);

    let background: { href: string; width: number; height: number } | null = null;
    if (scene.backgroundMode === "image" && scene.backgroundImageUrl) {
      background = await mediaToDataUrl(scene.backgroundImageUrl);
    }

    let watermark: { href: string; width: number; height: number } | null = null;
    if (scene.watermarkEnabled && scene.watermarkImageUrl) {
      watermark = await mediaToDataUrl(scene.watermarkImageUrl);
    }

    const isMulti = scene.frameInstances.length > 0;
    const activeLayer = scene.layers.find((l) => l.id === activeLayerId) ?? scene.layers[0];
    const transform = resolveExportTransform(scene, activeLayerId);
    const groups: SvgFrameGroup[] = [];

    if (isMulti) {
      const boxes = computeFrameInstances(scene, width, height, 1, transform, activeLayerId);
      for (let i = 0; i < boxes.length; i++) {
        const box: FrameBox | undefined = boxes[i];
        const inst = scene.frameInstances[i];
        if (!box || !inst) continue;
        // Hidden layers' instances are invisible in the preview — skip them.
        if (!isVisibleFrameInstance(scene, inst)) continue;
        const layer = scene.layers.find((l) => l.id === inst.layerId) ?? activeLayer;
        const spec = getFrameSpec(inst.frame, scene.customFrame, inst.material);
        let media: { href: string; width: number; height: number } | null = null;
        if (layer?.mediaUrl) {
          if (isVideoLayer(layer)) {
            // Embed the video's poster frame as PNG so the frame isn't blank.
            const videoFrame = await loadVideoFrame(layer.mediaUrl, layer.videoPosterTime ?? 0);
            media = videoToDataUrl(videoFrame);
          } else {
            media = await mediaToDataUrl(layer.mediaUrl);
          }
        }
        const overlayInner = spec.isOverlay && spec.asset ? await inlineSvgAsset(spec.asset) : null;
        groups.push({
          box,
          mediaHref: media?.href ?? null,
          mediaWidth: media?.width ?? box.innerW,
          mediaHeight: media?.height ?? box.innerH,
          isOverlay: spec.isOverlay,
          viewBox: frameViewBox(spec),
          isCircular: false,
          overlayInner,
          cutout: spec.cutout ?? null,
          browserUrl: isBrowserFrameSpec(spec) ? scene.browserUrl : null,
          mediaFit: layer?.mediaFit,
          offsetX: layer?.mediaOffsetX,
          offsetY: layer?.mediaOffsetY,
          mediaZoom: layer?.zoom,
          rotation: layer?.rotation ?? 0,
          opacity: layer?.opacity,
          blendMode: layer?.blendMode,
          orientation: box.rotation ? (box.rotation * 180) / Math.PI : undefined,
          frame: inst.frame,
          screen: inst.screen ?? scene.screen,
          floorReflection: inst.floorReflection ?? scene.floorReflection,
          textLayer: isTextLayer(layer) ? layer : null,
          depthHref: layer?.depthEnabled && layer.depthCutoutUrl ? layer.depthCutoutUrl : null
        });
      }
    } else {
      const spec = getFrameSpec(scene.frame, scene.customFrame, scene.frameMaterial);
      let media: { href: string; width: number; height: number } | null = null;
      if (!activeLayer?.hidden && activeLayer) {
        // Resolve the active layer's media element by identity, never by DOM
        // order: the preview also holds device-skin overlays, the watermark
        // logo and other layers' media.
        const el = node.querySelector(layerMediaSelector(activeLayer.id));
        if (el instanceof HTMLVideoElement) {
          // Always snapshot the poster frame like the PNG and multi-frame SVG
          // paths do: the preview playhead is transient, so whatever frame it
          // happens to show would make SVG exports diverge from PNG exports
          // of the same scene.
          let src: HTMLVideoElement = el;
          if (isVideoLayer(activeLayer) && activeLayer.mediaUrl) {
            try {
              src = await loadVideoFrame(activeLayer.mediaUrl, activeLayer.videoPosterTime ?? 0);
            } catch {
              src = el;
            }
          }
          media = videoToDataUrl(src);
        } else if (el instanceof HTMLImageElement) {
          await waitForImage(el);
          media = {
            href: el.src,
            width: el.naturalWidth || el.width || 1,
            height: el.naturalHeight || el.height || 1
          };
        }
      }
      const box = computeFrameBox(scene, width, height, 1, frameCss?.w, frameCss?.h, transform, undefined, undefined, activeLayerId);
      const overlayInner = spec.isOverlay && spec.asset ? await inlineSvgAsset(spec.asset) : null;
      groups.push({
        box,
        mediaHref: media?.href ?? null,
        mediaWidth: media?.width ?? box.innerW,
        mediaHeight: media?.height ?? box.innerH,
        isOverlay: spec.isOverlay,
        viewBox: frameViewBox(spec),
        isCircular: false,
        overlayInner,
        cutout: spec.cutout ?? null,
        browserUrl: isBrowserFrameSpec(spec) ? scene.browserUrl : null,
        mediaFit: activeLayer?.mediaFit,
        offsetX: activeLayer?.mediaOffsetX,
        offsetY: activeLayer?.mediaOffsetY,
        mediaZoom: activeLayer?.zoom,
        rotation: activeLayer?.rotation ?? 0,
        frame: scene.frame,
        screen: scene.screen,
        floorReflection: scene.floorReflection,
        depthHref: activeLayer?.depthEnabled && activeLayer.depthCutoutUrl ? activeLayer.depthCutoutUrl : null,
        opacity: activeLayer?.opacity,
        blendMode: activeLayer?.blendMode,
        textLayer: isTextLayer(activeLayer) ? activeLayer : null
      });
    }

    const markup = buildSvgMarkup(scene, {
      width,
      height,
      backgroundHref: background?.href ?? null,
      backgroundWidth: background?.width,
      backgroundHeight: background?.height,
      watermarkHref: watermark?.href ?? null,
      watermarkWidth: watermark?.width,
      watermarkHeight: watermark?.height,
      zoom: transform.zoom,
      groups,
      fontCss: await buildEmbeddedFontCss(collectFontStacks(scene))
    });
    return { markup, width, height };
}

/**
 * Exports the scene as a standalone SVG file.
 */
export async function exportSvg(
  scene: EditorScene,
  containerId: string,
  filename = "mocksy-export",
  onError?: (message: string) => void,
  activeLayerId: string | null = scene.activeLayerId
) {
  try {
    const svg = await buildStandaloneSvg(scene, containerId, activeLayerId);
    if (!svg) {
      onError?.("Preview area not found.");
      return;
    }
    downloadBlob(new Blob([svg.markup], { type: "image/svg+xml" }), `${filename}.svg`);
  } catch (err) {
    onError?.(err instanceof Error ? err.message : "SVG export failed.");
  }
}

/**
 * Copies the scene as SVG markup to the system clipboard as text.
 */
export async function copySvgToClipboard(
  scene: EditorScene,
  containerId: string,
  onError?: (message: string) => void,
  onStatus?: (message: string) => void,
  activeLayerId: string | null = scene.activeLayerId
) {
  try {
    if (typeof navigator === "undefined" || !navigator.clipboard) {
      onError?.("Clipboard isn't available here (open over https or localhost).");
      return;
    }
    const svg = await buildStandaloneSvg(scene, containerId, activeLayerId);
    if (!svg) {
      onError?.("Preview area not found.");
      return;
    }
    await navigator.clipboard.writeText(svg.markup);
    onStatus?.("Copied SVG to clipboard");
  } catch (err) {
    onError?.(err instanceof Error ? err.message : "Could not copy SVG.");
  }
}
