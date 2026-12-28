import { escapeAttr, escapeMarkup } from "@/lib/export/markupUtils";

/**
 * Shared drawing primitives for chrome overlays (the on-screen decoration in
 * `screenChrome.ts` and the browser address bar in `browserChrome.ts`).
 *
 * A chrome is described once as a flat `ChromeOp[]` list by its scene builder,
 * then consumed by two thin backends: `chromeOpsToSvg` serializes the list to
 * SVG markup (CSS preview, SVG/HTML/PDF export) and `paintChromeOps` replays
 * it on a 2D canvas (PNG/video export). Geometry never lives in a backend, so
 * the preview and every export cannot drift apart.
 */

export type PathCmd =
  | ["M", number, number]
  | ["L", number, number]
  | ["H", number]
  | ["V", number]
  | ["Q", number, number, number, number]
  | ["A", number, number, number, number, number, number, number]
  | ["Z"];

export type ChromeOp =
  | {
      k: "rect";
      x: number;
      y: number;
      w: number;
      h: number;
      r?: number;
      fill?: string;
      stroke?: string;
      strokeW?: number;
      opacity?: number;
    }
  | {
      k: "circle";
      cx: number;
      cy: number;
      r: number;
      fill?: string;
      stroke?: string;
      strokeW?: number;
      linecap?: "round";
      /** Dashed stroke pattern (dash length, gap length) — fingerprint rings. */
      dash?: [number, number];
      /** Rotation in degrees of the dash start — fingerprint rings. */
      dashRotate?: number;
      opacity?: number;
    }
  | {
      k: "path";
      d: PathCmd[];
      /** "none" strokes without filling; omitted leaves the SVG fill attribute
       *  off entirely (straight-line strokes only). */
      fill?: string;
      stroke?: string;
      strokeW?: number;
      linecap?: "round";
      opacity?: number;
    }
  | {
      k: "text";
      x: number;
      y: number;
      text: string;
      size: number;
      /** Omitted on emoji glyphs and the browser URL (SVG keeps the default
       *  weight attribute off). */
      weight?: number;
      fill: string;
      family: string;
      /** Omitted leaves the SVG text-anchor attribute off (canvas defaults to
       *  left). */
      anchor?: "start" | "middle" | "end";
      /** SVG dominant-baseline; the canvas backend maps central → middle.
       *  Defaults to "hanging". */
      baseline?: "hanging" | "central";
      /** CSS mix-blend-mode for the battery percentage readout. */
      blend?: "difference";
    }
  | {
      k: "vgrad";
      id: string;
      x: number;
      y: number;
      w: number;
      h: number;
      from: string;
      to: string;
    }
  | {
      k: "clip";
      id: string;
      x: number;
      y: number;
      w: number;
      h: number;
      /** Corner radius of the clip region (omitted = square clip rect). */
      r?: number;
      children: ChromeOp[];
    };

export type TextOp = Extract<ChromeOp, { k: "text" }>;

/** Rounds to 1 decimal so generated markup stays compact and deterministic. */
function n(v: number): string {
  return String(Math.round(v * 10) / 10);
}

/* ── SVG backend ──────────────────────────────────────────────────────── */

function pathD(cmds: PathCmd[]): string {
  return cmds
    .map((c) => {
      switch (c[0]) {
        case "M":
        case "L":
          return `${c[0]} ${n(c[1])} ${n(c[2])}`;
        case "H":
          return `H ${n(c[1])}`;
        case "V":
          return `V ${n(c[1])}`;
        case "Q":
          return `Q ${n(c[1])} ${n(c[2])} ${n(c[3])} ${n(c[4])}`;
        case "A":
          return `A ${n(c[1])} ${n(c[2])} ${c[3]} ${c[4]} ${c[5]} ${n(c[6])} ${n(c[7])}`;
        case "Z":
          return "Z";
      }
    })
    .join(" ");
}

function opToSvg(op: ChromeOp): string {
  switch (op.k) {
    case "rect": {
      const r = op.r != null ? ` rx="${n(op.r)}"` : "";
      const fill = op.fill != null ? ` fill="${escapeAttr(op.fill)}"` : "";
      const stroke =
        op.stroke != null ? ` stroke="${escapeAttr(op.stroke)}" stroke-width="${n(op.strokeW ?? 1)}"` : "";
      const opacity = op.opacity != null ? ` opacity="${n(op.opacity)}"` : "";
      return `<rect x="${n(op.x)}" y="${n(op.y)}" width="${n(op.w)}" height="${n(op.h)}"${r}${fill}${stroke}${opacity}/>`;
    }
    case "circle": {
      const fill = op.fill != null ? ` fill="${escapeAttr(op.fill)}"` : "";
      const stroke =
        op.stroke != null ? ` stroke="${escapeAttr(op.stroke)}" stroke-width="${n(op.strokeW ?? 1)}"` : "";
      const cap = op.linecap ? ` stroke-linecap="${op.linecap}"` : "";
      const dash = op.dash ? ` stroke-dasharray="${n(op.dash[0])} ${n(op.dash[1])}"` : "";
      const rot = op.dashRotate != null ? ` transform="rotate(${op.dashRotate} ${n(op.cx)} ${n(op.cy)})"` : "";
      const opacity = op.opacity != null ? ` opacity="${n(op.opacity)}"` : "";
      return `<circle cx="${n(op.cx)}" cy="${n(op.cy)}" r="${n(op.r)}"${fill}${stroke}${cap}${dash}${rot}${opacity}/>`;
    }
    case "path": {
      const fill = op.fill != null ? ` fill="${escapeAttr(op.fill)}"` : "";
      const stroke =
        op.stroke != null ? ` stroke="${escapeAttr(op.stroke)}" stroke-width="${n(op.strokeW ?? 1)}"` : "";
      const cap = op.linecap ? ` stroke-linecap="${op.linecap}"` : "";
      const opacity = op.opacity != null ? ` opacity="${n(op.opacity)}"` : "";
      return `<path d="${pathD(op.d)}"${fill}${stroke}${cap}${opacity}/>`;
    }
    case "text": {
      const weight = op.weight != null ? ` font-weight="${n(op.weight)}"` : "";
      const blend = op.blend ? ` style="mix-blend-mode:${op.blend}"` : "";
      const anchor = op.anchor ? ` text-anchor="${op.anchor}"` : "";
      const baseline = op.baseline ?? "hanging";
      return (
        `<text x="${n(op.x)}" y="${n(op.y)}" font-size="${n(op.size)}"${weight} fill="${escapeAttr(op.fill)}"${blend}` +
        ` font-family="${escapeAttr(op.family)}"${anchor} dominant-baseline="${baseline}">${escapeMarkup(op.text)}</text>`
      );
    }
    case "vgrad":
      return (
        `<defs><linearGradient id="${op.id}" x1="0" y1="0" x2="0" y2="1">` +
        `<stop offset="0" stop-color="${escapeAttr(op.from)}"/><stop offset="1" stop-color="${escapeAttr(op.to)}"/>` +
        `</linearGradient></defs>` +
        `<rect x="${n(op.x)}" y="${n(op.y)}" width="${n(op.w)}" height="${n(op.h)}" fill="url(#${op.id})"/>`
      );
    case "clip": {
      const r = op.r != null && op.r > 0 ? ` rx="${n(op.r)}"` : "";
      return (
        `<clipPath id="${op.id}"><rect x="${n(op.x)}" y="${n(op.y)}" width="${n(op.w)}" height="${n(op.h)}"${r}/></clipPath>` +
        `<g clip-path="url(#${op.id})">${chromeOpsToSvg(op.children)}</g>`
      );
    }
  }
}

/** Serializes a chrome scene (or any op list) to SVG inner markup — the
 *  single SVG backend for the live preview and the SVG/HTML/PDF exports. */
export function chromeOpsToSvg(ops: ChromeOp[]): string {
  let out = "";
  for (const op of ops) out += opToSvg(op);
  return out;
}

/* ── Canvas backend ───────────────────────────────────────────────────── */

/** Replays an SVG-style circular arc command ("A" with rx = ry) on the 2D
 *  canvas by converting the endpoint parameterization to a center one. */
function paintArc(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r: number,
  largeArc: number,
  sweep: number
): void {
  const dx = (x1 - x2) / 2;
  const dy = (y1 - y2) / 2;
  const d2 = dx * dx + dy * dy;
  if (d2 === 0) return;
  const factor = Math.sqrt(Math.max(0, (r * r - d2) / d2));
  // SVG F.6.5: the center sits on the side chosen by fA != fS.
  const sign = largeArc === sweep ? -1 : 1;
  const cxp = sign * dy * factor;
  const cyp = -sign * dx * factor;
  const cx = cxp + (x1 + x2) / 2;
  const cy = cyp + (y1 + y2) / 2;
  const start = Math.atan2(y1 - cy, x1 - cx);
  const end = Math.atan2(y2 - cy, x2 - cx);
  ctx.arc(cx, cy, r, start, end, sweep === 0);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function paintRect(ctx: CanvasRenderingContext2D, op: Extract<ChromeOp, { k: "rect" }>): void {
  const hasFill = op.fill != null && op.fill !== "none";
  const hasStroke = op.stroke != null;
  if (!hasFill && !hasStroke) return;
  if (hasFill && !hasStroke && !(op.r != null && op.r > 0)) {
    // Sharp fills keep the fast fillRect path.
    if (op.opacity != null) ctx.globalAlpha = op.opacity;
    ctx.fillStyle = op.fill!;
    ctx.fillRect(op.x, op.y, op.w, op.h);
    if (op.opacity != null) ctx.globalAlpha = 1;
    return;
  }
  roundRect(ctx, op.x, op.y, op.w, op.h, op.r ?? 0);
  if (hasFill) {
    if (op.opacity != null) ctx.globalAlpha = op.opacity;
    ctx.fillStyle = op.fill!;
    ctx.fill();
    if (op.opacity != null) ctx.globalAlpha = 1;
  }
  if (hasStroke) {
    ctx.strokeStyle = op.stroke!;
    ctx.lineWidth = op.strokeW ?? 1;
    ctx.lineCap = "butt";
    ctx.stroke();
  }
}

function paintCircle(ctx: CanvasRenderingContext2D, op: Extract<ChromeOp, { k: "circle" }>): void {
  const hasFill = op.fill != null && op.fill !== "none";
  const hasStroke = op.stroke != null;
  if (!hasFill && !hasStroke) return;
  ctx.beginPath();
  ctx.arc(op.cx, op.cy, op.r, 0, Math.PI * 2);
  if (hasFill) {
    if (op.opacity != null) ctx.globalAlpha = op.opacity;
    ctx.fillStyle = op.fill!;
    ctx.fill();
    if (op.opacity != null) ctx.globalAlpha = 1;
  }
  if (hasStroke) {
    ctx.strokeStyle = op.stroke!;
    ctx.lineWidth = op.strokeW ?? 1;
    ctx.lineCap = op.linecap ?? "butt";
    if (op.dash) {
      ctx.setLineDash(op.dash);
      ctx.lineDashOffset = op.dashRotate != null ? -(op.dash[0] + op.dash[1]) * (op.dashRotate / 360) : 0;
    }
    ctx.stroke();
    if (op.dash) {
      ctx.setLineDash([]);
      ctx.lineDashOffset = 0;
    }
  }
}

function paintPath(ctx: CanvasRenderingContext2D, op: Extract<ChromeOp, { k: "path" }>): void {
  ctx.beginPath();
  let cx = 0;
  let cy = 0;
  for (const cmd of op.d) {
    switch (cmd[0]) {
      case "M":
        cx = cmd[1];
        cy = cmd[2];
        ctx.moveTo(cx, cy);
        break;
      case "L":
        cx = cmd[1];
        cy = cmd[2];
        ctx.lineTo(cx, cy);
        break;
      case "H":
        cx = cmd[1];
        ctx.lineTo(cx, cy);
        break;
      case "V":
        cy = cmd[1];
        ctx.lineTo(cx, cy);
        break;
      case "Q":
        ctx.quadraticCurveTo(cmd[1], cmd[2], cmd[3], cmd[4]);
        cx = cmd[3];
        cy = cmd[4];
        break;
      case "A":
        paintArc(ctx, cx, cy, cmd[6], cmd[7], cmd[1], cmd[4], cmd[5]);
        cx = cmd[6];
        cy = cmd[7];
        break;
      case "Z":
        ctx.closePath();
        break;
    }
  }
  if (op.fill != null && op.fill !== "none") {
    if (op.opacity != null) ctx.globalAlpha = op.opacity;
    ctx.fillStyle = op.fill;
    ctx.fill();
    if (op.opacity != null) ctx.globalAlpha = 1;
  }
  if (op.stroke != null) {
    ctx.strokeStyle = op.stroke;
    ctx.lineWidth = op.strokeW ?? 1;
    ctx.lineCap = op.linecap ?? "butt";
    ctx.stroke();
  }
}

function paintText(ctx: CanvasRenderingContext2D, op: TextOp): void {
  ctx.font = `${op.weight ?? 400} ${op.size}px ${op.family}`;
  ctx.textAlign = op.anchor === "middle" ? "center" : op.anchor === "end" ? "right" : "left";
  ctx.textBaseline = op.baseline === "central" ? "middle" : "hanging";
  ctx.fillStyle = op.fill;
  if (op.blend === "difference") {
    ctx.save();
    ctx.globalCompositeOperation = "difference";
    ctx.fillText(op.text, op.x, op.y);
    ctx.restore();
  } else {
    ctx.fillText(op.text, op.x, op.y);
  }
}

/** Replays a chrome scene (or any op list) on a 2D canvas — the single raster
 *  backend for PNG/JPEG/WebP/AVIF exports and video frames. */
export function paintChromeOps(ctx: CanvasRenderingContext2D, ops: ChromeOp[]): void {
  for (const op of ops) {
    switch (op.k) {
      case "rect":
        paintRect(ctx, op);
        break;
      case "circle":
        paintCircle(ctx, op);
        break;
      case "path":
        paintPath(ctx, op);
        break;
      case "text":
        paintText(ctx, op);
        break;
      case "vgrad": {
        const grad = ctx.createLinearGradient(0, op.y, 0, op.y + op.h);
        grad.addColorStop(0, op.from);
        grad.addColorStop(1, op.to);
        ctx.fillStyle = grad;
        ctx.fillRect(op.x, op.y, op.w, op.h);
        break;
      }
      case "clip":
        ctx.save();
        roundRect(ctx, op.x, op.y, op.w, op.h, op.r ?? 0);
        ctx.clip();
        paintChromeOps(ctx, op.children);
        ctx.restore();
        break;
    }
  }
}
