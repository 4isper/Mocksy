import type { MediaLayer } from "@/lib/types/editor";
import { removeImageBackground, type BackgroundRemovalProgress } from "@/lib/media/backgroundRemoval";
import { layerContext } from "@/lib/render/canvasFactory";
import { loadVideoFrame } from "@/lib/render/canvasMedia";
import { isVideoLayer } from "@/lib/render/mediaKind";

/**
 * Depth-effect subject cutouts (iOS-style "photo in front of the clock").
 * Reuses the background-removal segmentation pipeline (RMBG-1.4): its
 * foreground output IS the subject on transparency, so no mask extraction is
 * needed. Everything runs in the browser — images never leave the device.
 */

/** Max edge (px) of the cached cutout: portrait-subject edges stay smooth
 *  well below this, while localStorage/IndexedDB pressure stays bounded.
 *  Alignment is unaffected — the cutout keeps the source aspect, and every
 *  renderer lays it out with the same fit math as the wallpaper. */
export const DEPTH_CUTOUT_MAX_EDGE = 1024;

/** Subject alpha-coverage bounds for accepting a cutout. Outside them the
 *  photo has no isolated subject (empty cutout or near-full-frame), and the
 *  effect would look broken — the caller reports "no subject" instead. */
export const DEPTH_MIN_COVERAGE = 0.03;
export const DEPTH_MAX_COVERAGE = 0.97;

/** Rejected by `generateDepthCutout` when the photo yields no usable
 *  subject (empty or full-frame cutout). Callers surface a dedicated hint
 *  instead of the generic failure message. */
export class DepthNoSubjectError extends Error {
  constructor() {
    super("No clear subject found for the depth effect.");
    this.name = "DepthNoSubjectError";
  }
}

/** Fits w×h inside maxEdge preserving aspect (pure, tested). Never upscales. */
export function fitWithinBounds(w: number, h: number, maxEdge: number): { w: number; h: number } {
  if (w <= 0 || h <= 0 || maxEdge <= 0) return { w: 1, h: 1 };
  const scale = Math.min(1, maxEdge / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

/** Fraction of pixels with meaningful alpha (pure, tested). */
export function subjectCoverage(data: Uint8ClampedArray): number {
  const pixels = Math.floor(data.length / 4);
  if (pixels <= 0) return 0;
  let opaque = 0;
  for (let i = 3; i < data.length; i += 4) {
    if ((data[i] ?? 0) > 127) opaque++;
  }
  return opaque / pixels;
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Failed to decode the depth cutout."));
    img.src = src;
  });
}

/** A layer can feed the depth effect when it carries image or video media
 *  (videos segment from the poster frame). Pure. */
export function canGenerateDepth(layer: MediaLayer | undefined): boolean {
  return (
    !!layer &&
    typeof layer.mediaUrl === "string" &&
    layer.mediaUrl.length > 0 &&
    (layer.mediaType === "image" || layer.mediaType === "video")
  );
}

/** Snapshots a decoded video element to a JPEG data URL (pure pixels, no
 *  metadata dependency beyond the element itself). */
function videoFrameToDataUrl(video: HTMLVideoElement): string {
  const w = video.videoWidth || 2;
  const h = video.videoHeight || 2;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Failed to capture the video poster frame.");
  ctx.drawImage(video, 0, 0, w, h);
  return canvas.toDataURL("image/jpeg", 0.92);
}

/** Segments the subject out of any eligible layer — video layers contribute
 *  their poster frame. Rejects with `DepthNoSubjectError`/generic errors
 *  like `generateDepthCutout`. Client-only. */
export async function generateLayerDepthCutout(
  layer: MediaLayer,
  onProgress?: (p: BackgroundRemovalProgress) => void
): Promise<string> {
  if (isVideoLayer(layer) && layer.mediaUrl) {
    const frame = await loadVideoFrame(layer.mediaUrl, layer.videoPosterTime ?? 0);
    try {
      return await generateDepthCutout(videoFrameToDataUrl(frame), onProgress);
    } finally {
      frame.remove();
    }
  }
  if (!layer.mediaUrl) throw new Error("This layer has no media to segment.");
  return generateDepthCutout(layer.mediaUrl, onProgress);
}

/** Segments the subject out of an image data/blob URL and resolves with a
 *  bounded-size transparent PNG data URL ready to sandwich over the lock
 *  clock. Rejects with `DepthNoSubjectError` when the photo has no isolated
 *  subject. Client-only (canvas + FileReader). */
export async function generateDepthCutout(
  mediaUrl: string,
  onProgress?: (p: BackgroundRemovalProgress) => void
): Promise<string> {
  const rawUrl = await removeImageBackground(mediaUrl, onProgress);
  const img = await loadHtmlImage(rawUrl);
  const size = fitWithinBounds(img.naturalWidth || 1, img.naturalHeight || 1, DEPTH_CUTOUT_MAX_EDGE);
  const canvas = document.createElement("canvas");
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = layerContext(canvas);
  if (!ctx) throw new Error("Failed to prepare the depth cutout.");
  ctx.drawImage(img, 0, 0, size.w, size.h);
  const coverage = subjectCoverage(ctx.getImageData(0, 0, size.w, size.h).data);
  if (coverage < DEPTH_MIN_COVERAGE || coverage > DEPTH_MAX_COVERAGE) {
    throw new DepthNoSubjectError();
  }
  return canvas.toDataURL("image/png");
}
