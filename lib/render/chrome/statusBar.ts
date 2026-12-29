import type { MockupFrame, ScreenChrome } from "@/lib/types/editor";
import type { ChromeOp } from "@/lib/render/drawOps";
import { frameHasDynamicIsland, type ChromeSpec } from "@/lib/render/deviceChrome";
import { type ChromePalette, cardClipId, lockBatteryLevel, textOp } from "@/lib/render/chrome/resolvers";

export interface StatusBarParams {
  chrome: ScreenChrome;
  w: number;
  h: number;
  spec: ChromeSpec;
  os: string;
  uid: string;
  frame?: MockupFrame;
  palette: ChromePalette;
}

/** Top status bar: time (clipped to the left strip), battery with optional
 *  percentage and charging bolt, Wi-Fi fan and the cellular signal glyph. */
export function pushStatusBar(out: ChromeOp[], p: StatusBarParams): void {
  const { chrome, w, h, spec, os, uid, frame, palette } = p;
  if (!chrome.showStatusBar) return;
  const { fg } = palette;
  // One shared row center keeps the time and the right glyph cluster on the
  // same optical line; sizes come from the frame spec.
  const timeSize = h * spec.statusBarFontSize;
  const textTop = h * spec.statusBarTimeY;
  const textX = w * spec.statusBarTimeX;
  const rowCenter = textTop + timeSize * 0.36;
  const glyphH = h * spec.statusBarFontSize * (0.026 / 0.021);
  const px = w / 390;
  // Dynamic Island lock screens show no status-bar clock (the big lock
  // clock serves instead); the island itself lives in the frame SVG skin.
  // Home screens and notch/punch-hole frames keep the time.
  const showStatusTime = !(chrome.style === "lock" && os === "ios" && frameHasDynamicIsland(frame));
  if (showStatusTime) {
    // Long custom time strings are clipped to the left strip so they can't
    // spill into the island area (real OS constrains the time width).
    const timeClip = cardClipId(uid, 0, 0, w * 0.4, h * 0.1);
    out.push({
      k: "clip",
      id: timeClip,
      x: 0,
      y: 0,
      w: w * 0.4,
      h: h * 0.1,
      children: [textOp({ x: textX, y: textTop, text: chrome.time, size: timeSize, weight: 600, fill: fg })]
    });
  }

  // Battery (rightmost), inset from the frame's right edge. The charge
  // level drives the fill (red at ≤20%); the % number uses a difference
  // blend so it knocks out over both the fill and the background, like
  // the iOS 16+ battery glyph.
  const batteryLevel = lockBatteryLevel(chrome);
  const batteryFg = chrome.batteryCharging === true ? "#34c759" : batteryLevel <= 20 ? "#ff453a" : fg;
  const bw = w * 0.062;
  const bh = h * 0.015;
  const bx = w * (1 - spec.statusBarRightInset) - bw;
  const by = rowCenter - bh / 2;
  const cy = rowCenter;
  out.push(
    { k: "rect", x: bx, y: by, w: bw, h: bh, r: bh / 2.5, fill: "none", stroke: batteryFg, strokeW: 1.3 * px },
    { k: "rect", x: bx + bw + 1.5 * px, y: cy - h * 0.0036, w: h * 0.002, h: h * 0.0072, r: h * 0.001, fill: batteryFg },
    {
      k: "rect",
      x: bx + 2 * px,
      y: by + 2 * px,
      w: (bw - 4 * px) * (batteryLevel / 100),
      h: bh - 4 * px,
      r: (bh - 4 * px) / 2.5,
      fill: batteryFg
    }
  );
  if (chrome.showBatteryPercentage === true) {
    const pctSize = bh * 0.66;
    // The charging bolt occupies the left slot, so the number shifts right.
    const pctX = chrome.batteryCharging === true ? bx + bw * 0.64 : bx + bw / 2;
    out.push(
      textOp({
        x: pctX,
        y: by + (bh - pctSize * 0.72) / 2,
        text: String(batteryLevel),
        size: pctSize,
        weight: 700,
        fill: "#ffffff",
        anchor: "middle",
        blend: "difference"
      })
    );
  }
  if (chrome.batteryCharging === true) {
    // Lightning bolt inside the battery body (charging glyph).
    const bs = bh;
    const bcx = bx + bw * 0.28;
    out.push({
      k: "path",
      d: [
        ["M", bcx + bs * 0.12, cy - bs * 0.36],
        ["L", bcx - bs * 0.16, cy + bs * 0.03],
        ["L", bcx - bs * 0.02, cy + bs * 0.03],
        ["L", bcx - bs * 0.12, cy + bs * 0.36],
        ["L", bcx + bs * 0.16, cy - bs * 0.05],
        ["L", bcx + bs * 0.02, cy - bs * 0.05],
        ["Z"]
      ],
      fill: "#ffffff"
    });
  }

  // Wi-Fi fan: three ~90° arcs opening upward from a vertex dot,
  // bottom-aligned with the battery like the real status bar row.
  const wx = bx - w * 0.046;
  const wy = by + bh;
  const radii = [w * 0.0272, w * 0.0187, w * 0.0103];
  const sw = Math.max(1.1, w * 0.0042);
  const k = Math.SQRT1_2;
  // Android uses a smaller vertex dot than iOS; the arcs are identical.
  for (const r of radii) {
    out.push({
      k: "path",
      d: [
        ["M", wx - r * k, wy - r * k],
        ["A", r, r, 0, 0, 1, wx + r * k, wy - r * k]
      ],
      fill: "none",
      stroke: fg,
      strokeW: sw,
      linecap: "round"
    });
  }
  out.push(
    os === "android"
      ? { k: "circle", cx: wx, cy: wy - sw * 0.1, r: sw * 0.6, fill: fg }
      : { k: "circle", cx: wx, cy: wy - sw * 0.2, r: sw * 0.75, fill: fg }
  );

  // Signal icon left of the Wi-Fi with a clear gap; bar heights stay within
  // the battery's vertical extent so the cluster reads as one row.
  const glyphBottom = cy + bh / 2;
  const barW = w * 0.0075;
  const barGap = barW + w * 0.0049;
  const sx = wx - w * 0.042 - (barW * 4 + barGap * 3);
  if (os === "android") {
    // Android-style cellular signal: a filled right triangle.
    const triW = w * 0.028;
    const triH = glyphH * 0.48;
    out.push({
      k: "path",
      d: [
        ["M", sx, glyphBottom],
        ["L", sx + triW, glyphBottom],
        ["L", sx + triW, glyphBottom - triH],
        ["Z"]
      ],
      fill: fg
    });
  } else {
    // iOS 4-bar signal, tallest bar kept below the battery height.
    const barScale = [0.22, 0.28, 0.38, 0.48];
    barScale.forEach((scale, i) => {
      const bhBar = glyphH * scale;
      out.push({ k: "rect", x: sx + i * barGap, y: glyphBottom - bhBar, w: barW, h: bhBar, r: barW / 2, fill: fg });
    });
  }
}
