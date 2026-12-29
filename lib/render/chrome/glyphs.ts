import type { ChromeOp, PathCmd } from "@/lib/render/drawOps";
import { SUPERELLIPSE_EXPONENT, SUPERELLIPSE_SAMPLES } from "@/lib/render/chrome/constants";

/** Shape helpers for the chrome scene: each returns ops and never draws
 *  directly, so both backends (SVG + canvas) stay in lockstep. */

/** Smooth-corner squircle outline (superellipse) for iOS-style icons. */
function superellipsePath(x: number, y: number, w: number, h: number): PathCmd[] {
  const a = w / 2;
  const b = h / 2;
  const cx = x + a;
  const cy = y + b;
  const cmds: PathCmd[] = [];
  for (let i = 0; i < SUPERELLIPSE_SAMPLES; i++) {
    const t = (i / SUPERELLIPSE_SAMPLES) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const px = cx + Math.sign(c) * Math.pow(Math.abs(c), 2 / SUPERELLIPSE_EXPONENT) * a;
    const py = cy + Math.sign(s) * Math.pow(Math.abs(s), 2 / SUPERELLIPSE_EXPONENT) * b;
    cmds.push([i === 0 ? "M" : "L", px, py]);
  }
  cmds.push(["Z"]);
  return cmds;
}

export function superellipseOp(x: number, y: number, w: number, h: number, fill: string): ChromeOp {
  return { k: "path", d: superellipsePath(x, y, w, h), fill };
}

/** Flashlight glyph inside the lock-screen shortcut circle, centered at (cx, cy):
 *  a broad trapezoidal head over a stubby handle (reads as a torch). */
export function flashlightGlyphOps(cx: number, cy: number, g: number, fg: string): ChromeOp[] {
  return [
    {
      k: "path",
      d: [
        ["M", cx - g * 0.42, cy - g * 0.62],
        ["L", cx + g * 0.42, cy - g * 0.62],
        ["L", cx + g * 0.2, cy - g * 0.2],
        ["L", cx - g * 0.2, cy - g * 0.2],
        ["Z"]
      ],
      fill: fg
    },
    { k: "rect", x: cx - g * 0.15, y: cy - g * 0.2, w: g * 0.3, h: g * 0.62, r: g * 0.1, fill: fg }
  ];
}

/** Camera glyph inside the lock-screen shortcut circle, centered at (cx, cy). */
export function cameraGlyphOps(cx: number, cy: number, g: number, fg: string): ChromeOp[] {
  return [
    { k: "rect", x: cx - g * 0.16, y: cy - g * 0.44, w: g * 0.32, h: g * 0.14, r: g * 0.05, fill: fg },
    { k: "rect", x: cx - g * 0.5, y: cy - g * 0.32, w: g, h: g * 0.68, r: g * 0.14, fill: fg },
    { k: "circle", cx, cy: cy + g * 0.02, r: g * 0.19, fill: "none", stroke: fg, strokeW: g * 0.09 }
  ];
}

/** Wallet glyph inside the lock-screen shortcut circle: a card body with a
 *  pocket slit and a clasp dot in a contrasting detail tone (a translucent
 *  button-background cutout would vanish on the light body). */
export function walletGlyphOps(cx: number, cy: number, g: number, fg: string, detail: string): ChromeOp[] {
  const x = cx - g * 0.44;
  const y = cy - g * 0.3;
  const w = g * 0.88;
  const h = g * 0.6;
  return [
    { k: "rect", x, y, w, h, r: g * 0.12, fill: fg },
    { k: "rect", x, y: cy - g * 0.04, w, h: g * 0.08, fill: detail },
    { k: "circle", cx: cx + g * 0.26, cy: cy + g * 0.14, r: g * 0.06, fill: detail }
  ];
}

/** Do-not-disturb crescent: a solid disc with an offset punch-out in the
 *  button background color, centered at (cx, cy). */
export function dndGlyphOps(cx: number, cy: number, g: number, fg: string, bg: string): ChromeOp[] {
  return [
    { k: "circle", cx, cy, r: g * 0.3, fill: fg },
    { k: "circle", cx: cx + g * 0.13, cy: cy - g * 0.08, r: g * 0.25, fill: bg }
  ];
}

/** Padlock icon for the top of the lock screen. `top` is the shackle top;
 *  `hole` is the keyhole color (contrasting with the body). */
export function padlockOps(cx: number, top: number, s: number, fg: string, hole: string): ChromeOp[] {
  const bodyW = s;
  const bodyH = s * 0.78;
  const bodyX = cx - bodyW / 2;
  const bodyY = top + s * 0.44;
  const r = s * 0.28;
  return [
    {
      k: "path",
      d: [
        ["M", cx - r, bodyY],
        ["L", cx - r, bodyY - s * 0.08],
        ["A", r, r, 0, 0, 1, cx + r, bodyY - s * 0.08],
        ["L", cx + r, bodyY]
      ],
      fill: "none",
      stroke: fg,
      strokeW: s * 0.15,
      linecap: "round"
    },
    { k: "rect", x: bodyX, y: bodyY, w: bodyW, h: bodyH, r: s * 0.16, fill: fg },
    { k: "circle", cx, cy: bodyY + bodyH * 0.42, r: s * 0.09, fill: hole }
  ];
}

/** Fingerprint hint for the Android lock screen (UDFPS sensor mark), centered
 *  at (cx, cy) with outer radius r: broken concentric rings + center dot. */
export function fingerprintOps(cx: number, cy: number, r: number, fg: string): ChromeOp[] {
  const sw = r * 0.14;
  const ring = (frac: number, dash: number, rot: number): ChromeOp => {
    const c = 2 * Math.PI * r * frac;
    const len = c * dash;
    return {
      k: "circle",
      cx,
      cy,
      r: r * frac,
      fill: "none",
      stroke: fg,
      strokeW: sw,
      linecap: "round",
      dash: [len, c - len],
      dashRotate: rot
    };
  };
  return [
    ring(1, 0.72, -90),
    ring(0.68, 0.58, 50),
    ring(0.38, 0.45, 190),
    { k: "circle", cx, cy, r: r * 0.12, fill: fg }
  ];
}

/** Multicolor Google "G" glyph centered at (cx, cy) with overall height g. */
export function androidGoogleGlyphOps(cx: number, cy: number, g: number): ChromeOp[] {
  const r = g * 0.5;
  const sw = g * 0.18;
  return [
    // Blue outer ring.
    { k: "circle", cx, cy, r, fill: "none", stroke: "#4285f4", strokeW: sw },
    // Green crossbar.
    {
      k: "path",
      d: [
        ["M", cx - r * 0.5, cy],
        ["H", cx + r * 0.36]
      ],
      fill: "none",
      stroke: "#34a853",
      strokeW: sw * 0.9,
      linecap: "round"
    },
    // Yellow positive hook (bottom-right).
    {
      k: "path",
      d: [
        ["M", cx + r * 0.36, cy],
        ["A", r * 0.62, r * 0.62, 0, 0, 1, cx, cy + r * 0.62]
      ],
      fill: "none",
      stroke: "#fbbc05",
      strokeW: sw * 0.9,
      linecap: "round"
    }
  ];
}

/** Media controls row (prev / play / next) for the Now Playing card,
 *  centered at (cx, cy) with overall glyph size s. Vector shapes keep the
 *  SVG and canvas renderers pixel-identical (no emoji-font dependency). */
export function mediaControlsOps(cx: number, cy: number, s: number, fg: string): ChromeOp[] {
  const gap = s * 1.7;
  const h = s * 0.42;
  return [
    { k: "rect", x: cx - gap - s * 0.55, y: cy - h, w: s * 0.16, h: s * 0.84, r: s * 0.05, fill: fg },
    {
      k: "path",
      d: [
        ["M", cx - gap + s * 0.42, cy - h],
        ["L", cx - gap + s * 0.42, cy + h],
        ["L", cx - gap - s * 0.28, cy],
        ["Z"]
      ],
      fill: fg
    },
    {
      k: "path",
      d: [
        ["M", cx - s * 0.32, cy - h],
        ["L", cx - s * 0.32, cy + h],
        ["L", cx + s * 0.38, cy],
        ["Z"]
      ],
      fill: fg
    },
    {
      k: "path",
      d: [
        ["M", cx + gap - s * 0.42, cy - h],
        ["L", cx + gap - s * 0.42, cy + h],
        ["L", cx + gap + s * 0.28, cy],
        ["Z"]
      ],
      fill: fg
    },
    { k: "rect", x: cx + gap + s * 0.39, y: cy - h, w: s * 0.16, h: s * 0.84, r: s * 0.05, fill: fg }
  ];
}

/** Microphone glyph at the right end of the Google search pill. */
export function searchMicOps(cx: number, cy: number, m: number): ChromeOp[] {
  const c = "#5f6368";
  return [
    { k: "rect", x: cx - m * 0.09, y: cy - m * 0.21, w: m * 0.18, h: m * 0.3, r: m * 0.09, fill: c },
    {
      k: "path",
      d: [
        ["M", cx - m * 0.14, cy - m * 0.02],
        ["A", m * 0.14, m * 0.14, 0, 0, 0, cx + m * 0.14, cy - m * 0.02]
      ],
      fill: "none",
      stroke: c,
      strokeW: m * 0.045,
      linecap: "round"
    },
    {
      k: "path",
      d: [
        ["M", cx, cy + m * 0.12],
        ["L", cx, cy + m * 0.2],
        ["M", cx - m * 0.06, cy + m * 0.2],
        ["L", cx + m * 0.06, cy + m * 0.2]
      ],
      fill: "none",
      stroke: c,
      strokeW: m * 0.045,
      linecap: "round"
    }
  ];
}

/** Lens glyph: ringed lens with a handle, right of the mic. */
export function searchLensOps(cx: number, cy: number, m: number): ChromeOp[] {
  const c = "#5f6368";
  const r = m * 0.13;
  return [
    { k: "circle", cx, cy, r, fill: "none", stroke: c, strokeW: m * 0.05 },
    {
      k: "path",
      d: [
        ["M", cx + r * 0.7, cy + r * 0.7],
        ["L", cx + r * 1.5, cy + r * 1.5]
      ],
      stroke: c,
      strokeW: m * 0.05,
      linecap: "round"
    }
  ];
}
