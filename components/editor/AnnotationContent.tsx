"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import type { Annotation } from "@/lib/types/editor";
import { computeArrowGeometry } from "@/lib/render/annotationArrow";
import { annotationPreviewAnimation } from "@/lib/render/annotationAnimation";
import { annotationGradientCSS, annotationSvgGradientDef } from "@/lib/render/annotationGradient";
import { annotationTextLines } from "@/lib/render/annotationText";
import { OVERLAY_REFERENCE_WIDTH } from "@/lib/render/overlayMetrics";

interface AnnotationContentProps {
  annotation: Annotation;
  size: { w: number; h: number };
  /** Overlay chrome scale (artboard width / reference width): multiplies every
   *  px-authored value below so annotations keep their proportions relative
   *  to the mockup at any canvas size, matching the exports. */
  scale: number;
  bx: number;
  by: number;
  editing: boolean;
  editRef: React.RefObject<HTMLDivElement | null>;
  onTextInput: (text: string) => void;
  onStopEditing: () => void;
  onStartEditing: () => void;
}

/** Renders the inner body of an annotation by type: editable text, a rect or
 *  circle outline, or the measured SVG arrow. Purely presentational — all
 *  gesture/drag handling lives in the parent AnnotationItem. */
export function AnnotationContent({
  annotation,
  size,
  scale,
  bx,
  by,
  editing,
  editRef,
  onTextInput,
  onStopEditing,
  onStartEditing
}: AnnotationContentProps): ReactNode {
  if (annotation.type === "text") {
    const gradientCSS = annotationGradientCSS(annotation);
    const align = annotation.textAlign ?? "left";
    // Text is laid out in reference pixels (the 800-wide artboard space the
    // exporters lay out in) and scaled visually with a transform. Laying out
    // at reference size keeps the browser's soft wrap identical to the
    // canvas/SVG exporters — glyph advances hint wider at small rendered sizes,
    // which would otherwise wrap a line in the preview that stays whole on
    // export.
    const refWidth = Math.abs(annotation.w) * OVERLAY_REFERENCE_WIDTH;
    const padding = annotation.bgColor ? annotation.bgPadding ?? 0 : 0;
    const lines = annotationTextLines(annotation);
    const blockHeight = (lines.length * annotation.fontSize * 1.2 + padding * 2) * scale;
    const textStyle: CSSProperties = {
      fontSize: annotation.fontSize,
      color: gradientCSS ? "transparent" : annotation.color,
      lineHeight: 1.2,
      fontWeight: annotation.fontWeight ?? "bold",
      fontStyle: annotation.fontStyle ?? "normal",
      textAlign: align,
      fontFamily: annotation.fontFamily ?? "Inter, system-ui, sans-serif",
      // Display renders the canonical wrapped lines with explicit breaks so the
      // browser never re-wraps them at a different size than the exporters.
      whiteSpace: "pre",
      textShadow: gradientCSS ? "none" : "0 1px 3px rgba(0,0,0,0.5)",
      background: gradientCSS
        ? `${gradientCSS}, ${annotation.bgColor ?? "transparent"}`
        : annotation.bgColor ?? undefined,
      backgroundClip: gradientCSS ? "text" : undefined,
      WebkitBackgroundClip: gradientCSS ? "text" : undefined,
      padding,
      borderRadius: annotation.bgColor ? annotation.bgRadius ?? 0 : 0,
      display: "inline-block",
      verticalAlign: "top"
    };
    // Double-click edits the text in place: the label becomes contentEditable
    // until it loses focus, then the edited value is committed back to the
    // scene. Pointer-down must not start a drag while editing.
    const body = editing ? (
      <div
        ref={editRef as React.RefObject<HTMLDivElement>}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        style={{ ...textStyle, whiteSpace: "pre-wrap", outline: "none", minWidth: 24, cursor: "text" }}
        onPointerDown={(e) => e.stopPropagation()}
        onInput={(e) => onTextInput(e.currentTarget.textContent ?? "")}
        onKeyDown={(e) => {
          // While editing, every key belongs to the text editor: without this
          // the keydown bubbles to #preview-canvas (whose Delete/Backspace
          // handler removes the annotation being typed in) and to the global
          // shortcut handler. Escape still ends editing first.
          e.stopPropagation();
          if (e.key === "Escape") {
            e.currentTarget.blur();
          }
        }}
        onBlur={onStopEditing}
      >
        {annotation.text}
      </div>
    ) : (
      <div className={annotationPreviewAnimation(annotation)?.className} style={textStyle} onDoubleClick={onStartEditing}>
        {lines.join("\n")}
      </div>
    );
    return (
      <div style={{ position: "relative", width: "100%", height: blockHeight, textAlign: align }}>
        <div
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width: refWidth,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
            textAlign: align
          }}
        >
          {body}
        </div>
      </div>
    );
  }

  if (annotation.type === "rect") {
    const gradientCSS = annotationGradientCSS(annotation);
    const sw = Math.max(1, annotation.strokeWidth * scale);
    const borderStyle: CSSProperties = gradientCSS
      ? {
          width: "100%",
          height: "100%",
          border: `${sw}px solid transparent`,
          borderRadius: 4,
          boxSizing: "border-box",
          background: `${gradientCSS} padding-box, ${gradientCSS} border-box`
        }
      : {
          width: "100%",
          height: "100%",
          border: `${sw}px solid ${annotation.color}`,
          borderRadius: 4,
          boxSizing: "border-box"
        };
    return (
      <div
        className={annotationPreviewAnimation(annotation)?.className}
        style={borderStyle}
      />
    );
  }

  if (annotation.type === "circle") {
    const gradientCSS = annotationGradientCSS(annotation);
    const sw = Math.max(1, annotation.strokeWidth * scale);
    const borderStyle: CSSProperties = gradientCSS
      ? {
          width: "100%",
          height: "100%",
          border: `${sw}px solid transparent`,
          borderRadius: "50%",
          boxSizing: "border-box",
          background: `${gradientCSS} padding-box, ${gradientCSS} border-box`
        }
      : {
          width: "100%",
          height: "100%",
          border: `${sw}px solid ${annotation.color}`,
          borderRadius: "50%",
          boxSizing: "border-box"
        };
    return (
      <div
        className={annotationPreviewAnimation(annotation)?.className}
        style={borderStyle}
      />
    );
  }

  if (annotation.type === "blur") {
    // Frosted-glass region: blurs whatever is painted beneath it. The canvas
    // export mirrors this by re-drawing a blurred snapshot of the composite.
    return (
      <div
        className={annotationPreviewAnimation(annotation)?.className}
        style={{
          width: "100%",
          height: "100%",
          borderRadius: 8,
          backdropFilter: `blur(${Math.max(1, annotation.strokeWidth * scale)}px)`,
          WebkitBackdropFilter: `blur(${Math.max(1, annotation.strokeWidth * scale)}px)`
        }}
      />
    );
  }

  // arrow
  const bw = Math.abs(annotation.w) || 1e-4;
  const bh = Math.abs(annotation.h) || 1e-4;
  const { startX, startY, endX, endY, shaftEndX, shaftEndY, points } = computeArrowGeometry(annotation, size.w, size.h, bx, by, scale);
  const gradId = `anno-grad-${annotation.id}`;
  const grad = annotationSvgGradientDef(annotation, gradId, 0, 0, bw * (size.w || 1), bh * (size.h || 1));
  const strokeColor = grad ? grad.ref : annotation.color;
  return (
    <svg className={annotationPreviewAnimation(annotation)?.className} width={bw * (size.w || 1)} height={bh * (size.h || 1)} style={{ position: "absolute", inset: 0, overflow: "visible" }}>
      {grad ? <defs dangerouslySetInnerHTML={{ __html: grad.def }} /> : null}
      <line pathLength={1} x1={startX} y1={startY} x2={shaftEndX} y2={shaftEndY} stroke={strokeColor} strokeWidth={Math.max(0.5, annotation.strokeWidth * scale)} strokeLinecap="round" />
      <polygon points={points} fill={strokeColor} />
    </svg>
  );
}
