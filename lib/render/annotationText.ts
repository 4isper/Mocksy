import type { Annotation } from "@/lib/types/editor";
import { OVERLAY_REFERENCE_WIDTH } from "@/lib/render/overlayMetrics";

/**
 * Annotation text layout shared by every exporter. The live preview renders a
 * text annotation as a `white-space: pre-wrap` block inside the annotation
 * box, so the browser soft-wraps long lines at the box width. Canvas and SVG
 * exports replay that same wrap here (same available width, same greedy word
 * break) instead of splitting on "\n" only, so a wrapped preview stays wrapped
 * in every export. All widths are reference pixels on the 800-wide artboard,
 * which makes the wrap points independent of the export scale.
 */

/** CSS font shorthand for a text annotation at `fontSizePx` px. */
export function annotationFont(a: Annotation, fontSizePx: number): string {
  const weight = a.fontWeight === "normal" ? "400" : "bold";
  const style = a.fontStyle === "italic" ? "italic " : "";
  return `${style}${weight} ${fontSizePx}px ${a.fontFamily ?? "Inter, system-ui, sans-serif"}`;
}

/** Reference-px width available to the text inside the annotation box: the
 *  box itself minus the background box's horizontal padding (the preview's
 *  inline-block reserves that padding inside the box). */
export function annotationTextBoxWidth(a: Annotation): number {
  const box = Math.abs(a.w) * OVERLAY_REFERENCE_WIDTH;
  const padding = a.bgColor ? (a.bgPadding ?? 0) * 2 : 0;
  return Math.max(0, box - padding);
}

/** Greedy word wrap of one paragraph (no hard breaks). Mirrors `pre-wrap`:
 *  whitespace inside a line is preserved, trailing whitespace at a wrap point
 *  hangs and is dropped from the rendered line, and a word wider than
 *  maxWidth stays intact and overflows (CSS `overflow-wrap: normal`). */
function wrapParagraph(paragraph: string, maxWidth: number, measure: (text: string) => number): string[] {
  if (paragraph === "") return [""];
  const tokens = paragraph.split(/(\s+)/).filter((t) => t.length > 0);
  const lines: string[] = [];
  let line = "";
  let space = "";
  for (const token of tokens) {
    if (/^\s+$/.test(token)) {
      space += token;
      continue;
    }
    if (line === "") {
      // Leading whitespace is preserved by pre-wrap.
      line = space + token;
      space = "";
      continue;
    }
    const candidate = line + space + token;
    if (measure(candidate) > maxWidth) {
      lines.push(line);
      line = token;
    } else {
      line = candidate;
    }
    space = "";
  }
  if (line !== "") lines.push(line);
  else if (space !== "") lines.push(space);
  return lines.length > 0 ? lines : [""];
}

/** Splits text into rendered lines: hard breaks on "\n" plus soft wrap at
 *  `maxWidth` using `measure` (same units as maxWidth). */
export function wrapAnnotationText(text: string, maxWidth: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.replace(/\r\n?/g, "\n").split("\n")) {
    lines.push(...wrapParagraph(paragraph, maxWidth, measure));
  }
  return lines;
}

/** Text measurer for the exporters: a scratch 2D context (DOM canvas on the
 *  main thread, OffscreenCanvas inside the render worker) set to `font` in
 *  reference px, falling back to the 0.6em-per-char estimate when no 2D
 *  context is available (SSR / unit tests). */
export function annotationTextMeasurer(font: string, fontSize: number): (text: string) => number {
  let ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
  try {
    if (typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      const candidate = typeof canvas.getContext === "function" ? canvas.getContext("2d") : null;
      if (candidate && typeof candidate.measureText === "function") ctx = candidate;
    } else if (typeof OffscreenCanvas !== "undefined") {
      const candidate = new OffscreenCanvas(1, 1).getContext("2d");
      if (candidate && typeof candidate.measureText === "function") ctx = candidate;
    }
  } catch {
    ctx = null;
  }
  if (ctx) {
    ctx.font = font;
    const c = ctx;
    return (text: string) => c.measureText(text).width;
  }
  return (text: string) => text.length * fontSize * 0.6;
}

/** Canonical wrapped lines for a text annotation, laid out in reference px
 *  (a.fontSize on the 800-wide artboard). Every renderer uses these lines — or
 *  lays out at reference size and scales — so the preview and every export
 *  break at the same words regardless of the target scale. */
export function annotationTextLines(a: Annotation): string[] {
  return wrapAnnotationText(
    a.text,
    annotationTextBoxWidth(a),
    annotationTextMeasurer(annotationFont(a, a.fontSize), a.fontSize)
  );
}
