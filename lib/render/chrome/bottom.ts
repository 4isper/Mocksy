import type { ScreenChrome } from "@/lib/types/editor";
import type { ChromeOp } from "@/lib/render/drawOps";
import type { ChromeSpec } from "@/lib/render/deviceChrome";
import { type ChromePalette, lockHintLabel, textOp } from "@/lib/render/chrome/resolvers";

export interface BottomChromeParams {
  chrome: ScreenChrome;
  w: number;
  h: number;
  spec: ChromeSpec;
  os: string;
  palette: ChromePalette;
}

/** Bottom of the screen: the "swipe to open" hint, the iOS home indicator
 *  pill and the Android gesture pill. */
export function pushBottomChrome(out: ChromeOp[], p: BottomChromeParams): void {
  const { chrome, w, h, spec, os, palette } = p;
  const { fgDim, indicator } = palette;
  const showHint = chrome.style === "lock" && os !== "desktop" && chrome.showLockHint === true;

  // Bottom "swipe to open" hint above the home indicator.
  if (showHint) {
    const hintSize = h * 0.016;
    let hintY: number;
    if (os === "ios" && spec.homeIndicator) {
      // A full line of clearance so the hint never touches the pill.
      hintY = h - h * spec.homeIndicator.height - h * spec.homeIndicator.bottomOffset - h * 0.034;
    } else {
      hintY = h - h * 0.04;
    }
    out.push(
      textOp({
        x: w / 2,
        y: hintY,
        text: lockHintLabel(chrome, os),
        size: hintSize,
        weight: 500,
        fill: fgDim,
        anchor: "middle"
      })
    );
  }

  if (chrome.showHomeIndicator && os === "ios" && spec.homeIndicator) {
    const { bottomOffset, width, height } = spec.homeIndicator;
    const ih = h * height;
    const iw = w * width;
    out.push({ k: "rect", x: w / 2 - iw / 2, y: h - ih - h * bottomOffset, w: iw, h: ih, r: ih / 2, fill: indicator });
  }

  // Android gesture pill (Pixel navigation handle).
  if (chrome.style === "home" && chrome.showHomeIndicator && os === "android") {
    const gh = Math.max(2, h * 0.005);
    const gw = w * 0.26;
    out.push({ k: "rect", x: w / 2 - gw / 2, y: h - gh - h * 0.02, w: gw, h: gh, r: gh / 2, fill: indicator });
  }
}
