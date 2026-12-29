import type { LockShortcutKind, ScreenChrome } from "@/lib/types/editor";
import type { ChromeOp } from "@/lib/render/drawOps";
import { type ChromePalette, lockShortcutKind } from "@/lib/render/chrome/resolvers";
import { cameraGlyphOps, dndGlyphOps, flashlightGlyphOps, walletGlyphOps } from "@/lib/render/chrome/glyphs";

export interface ShortcutsParams {
  chrome: ScreenChrome;
  w: number;
  h: number;
  /** Shortcut button diameter (fixed bottom row). */
  shotD: number;
  /** Shortcut row center Y. */
  shotCy: number;
  shortcutsOn: boolean;
  palette: ChromePalette;
}

/** Lock-screen corner shortcuts (flashlight / camera / wallet / DND, one per
 *  side): a translucent ring with the action's vector glyph. */
export function pushShortcuts(out: ChromeOp[], p: ShortcutsParams): void {
  const { chrome, w, h, shotD, shotCy, shortcutsOn, palette } = p;
  if (!shortcutsOn) return;
  const { fg, circleBg, circleRing } = palette;
  // Corner shortcuts near the bottom edges (customizable on modern OS).
  const d = shotD;
  const cy = shotCy;
  const g = d * 0.44;
  const sides: Array<{ dir: number; kind: LockShortcutKind }> = [
    { dir: -1, kind: lockShortcutKind("left", chrome) },
    { dir: 1, kind: lockShortcutKind("right", chrome) }
  ];
  // Wallet slit/clasp tone contrasting with the glyph body.
  const walletDetail = chrome.theme === "dark" ? "rgba(0,0,0,0.45)" : "rgba(255,255,255,0.8)";
  for (const { dir, kind } of sides) {
    if (kind === "none") continue;
    const cx = w / 2 + dir * w * 0.346;
    out.push(
      { k: "circle", cx, cy, r: d / 2, fill: circleBg, stroke: circleRing, strokeW: h * 0.0012 },
      ...(kind === "flashlight"
        ? flashlightGlyphOps(cx, cy, g, fg)
        : kind === "camera"
          ? cameraGlyphOps(cx, cy, g, fg)
          : kind === "wallet"
            ? walletGlyphOps(cx, cy, g, fg, walletDetail)
            : dndGlyphOps(cx, cy, g, fg, circleBg))
    );
  }
}
