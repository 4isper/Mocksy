import type { EditorScene } from "@/lib/types/editor";

/** Broad categories a history step can belong to. Each maps to a translation
 *  key under `history.change.*` so the panel can show a human-readable label
 *  without storing per-step descriptions in the history stack itself. */
export type HistoryChangeCategory =
  | "layers"
  | "annotations"
  | "frame"
  | "background"
  | "style"
  | "screen"
  | "watermark"
  | "canvas";

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Deep-ish equality for history snapshots. Scene updates are immutable, so
 *  unchanged subtrees keep object identity across `pushHistory` snapshots:
 *  a reference match short-circuits without touching the (potentially
 *  multi-megabyte, data:URL-carrying) value. Only when references differ do we
 *  fall back to a structural comparison. For arrays the fast path runs per
 *  element, so a one-layer edit stringifies just that layer, not every layer
 *  in the scene. */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i] && !sameJson(a[i], b[i])) return false;
    }
    return true;
  }
  return sameJson(a, b);
}

/** Classifies the change between two adjacent scenes for the history panel.
 *  Checks the most visually significant areas first; the first match wins. */
export function describeHistoryStep(prev: EditorScene, next: EditorScene): HistoryChangeCategory {
  if (!sameValue(prev.layers, next.layers)) return "layers";
  if (!sameValue(prev.annotations, next.annotations)) return "annotations";
  if (
    prev.frame !== next.frame ||
    !sameValue(prev.frameInstances, next.frameInstances) ||
    !sameValue(prev.customFrame, next.customFrame)
  ) {
    return "frame";
  }
  if (
    prev.backgroundMode !== next.backgroundMode ||
    prev.backgroundColor !== next.backgroundColor ||
    prev.gradientFrom !== next.gradientFrom ||
    prev.gradientTo !== next.gradientTo ||
    prev.gradientVia !== next.gradientVia ||
    prev.gradientType !== next.gradientType ||
    prev.gradientAngle !== next.gradientAngle ||
    prev.patternId !== next.patternId ||
    prev.backgroundImageUrl !== next.backgroundImageUrl ||
    prev.backgroundBlur !== next.backgroundBlur
  ) {
    return "background";
  }
  if (
    prev.stylePreset !== next.stylePreset ||
    prev.shadowOpacity !== next.shadowOpacity ||
    prev.borderRadius !== next.borderRadius ||
    prev.screenGlare !== next.screenGlare ||
    prev.floorReflection !== next.floorReflection
  ) {
    return "style";
  }
  if (!sameValue(prev.screen, next.screen)) return "screen";
  if (
    prev.watermarkText !== next.watermarkText ||
    prev.watermarkEnabled !== next.watermarkEnabled ||
    prev.watermarkPosition !== next.watermarkPosition ||
    prev.watermarkSize !== next.watermarkSize ||
    prev.watermarkImageUrl !== next.watermarkImageUrl
  ) {
    return "watermark";
  }
  return "canvas";
}
