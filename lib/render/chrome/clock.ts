import type { ScreenChrome } from "@/lib/types/editor";
import type { ChromeOp } from "@/lib/render/drawOps";
import type { ChromeSpec } from "@/lib/render/deviceChrome";
import { LOCK_WIDGET_CONTENT } from "@/lib/render/chrome/constants";
import { fingerprintOps, padlockOps } from "@/lib/render/chrome/glyphs";
import {
  type ChromePalette,
  lockClockFontFamily,
  lockClockLayout,
  lockClockWeight,
  lockWidgetList,
  showsLockWidgets,
  textOp
} from "@/lib/render/chrome/resolvers";

export interface LockClockMetrics {
  androidLock: boolean;
  clockSize: number;
  clockY: number;
  dateY: number;
  dateSize: number;
  compactSize: number;
  compactY: number;
  clockBottom: number;
  widgetsBottom: number;
}

export function lockClockMetrics(chrome: ScreenChrome, h: number, spec: ChromeSpec, os: string): LockClockMetrics {
  const clockSizeFactor = chrome.clockSizeFactor ?? spec.clockSizeFactor;
  const clockYFactor = chrome.clockYFactor ?? spec.clockYFactor;
  const clockLayout = lockClockLayout(chrome);
  const showLockIcon = chrome.style === "lock" && os !== "desktop" && chrome.showLockIcon === true;
  const androidLock = chrome.style === "lock" && os === "android" && clockLayout === "large";
  let clockSize = 0;
  let clockY = 0;
  let dateY = 0;
  let dateSize = 0;
  let compactSize = 0;
  let compactY = 0;
  if (chrome.style === "lock") {
    clockSize = h * clockSizeFactor * (androidLock ? 1.4 : 1);
    clockY = h * clockYFactor;
    dateSize = h * 0.028;
    dateY =
      androidLock && chrome.showClock
        ? clockY + clockSize + dateSize * 0.6
        : chrome.showClock
          ? clockY - Math.max(dateSize, clockSize * 0.22) * 1.6
          : clockY;
    if (clockLayout === "compact") {
      // iOS 27 compact clock: a small date + time row pinned to the top so
      // the wallpaper stays uncovered (size/position factors don't apply).
      const statusH = h * (spec.statusBarTimeY + spec.statusBarFontSize * 1.2);
      compactSize = h * 0.024;
      compactY = statusH + h * 0.012 + (showLockIcon ? h * 0.03 : 0);
    }
  }
  let clockBottom = 0;
  if (chrome.style === "lock" && os !== "desktop") {
    clockBottom =
      clockLayout === "compact"
        ? chrome.showClock || chrome.showDate
          ? compactY + compactSize
          : 0
        : androidLock
          ? chrome.showDate
            ? dateY + dateSize * 1.2
            : chrome.showClock
              ? clockY + clockSize
              : 0
          : chrome.showClock
            ? clockY + clockSize
            : chrome.showDate
              ? dateY + dateSize * 1.2
              : 0;
  }
  let widgetsBottom = 0;
  if (showsLockWidgets(chrome, os)) {
    const pillH = h * (os === "ios" ? 0.03 : 0.04);
    widgetsBottom = (clockBottom ? clockBottom + h * 0.015 : h * 0.3) + pillH;
  }
  return { androidLock, clockSize, clockY, dateY, dateSize, compactSize, compactY, clockBottom, widgetsBottom };
}

/** Top-flow anchor numbers for the overlay renderer: bottom of the clock
 *  block and of the widgets row. Derived from the same metrics the scene
 *  builder uses, so the canvas overlay lands exactly where the preview puts it. */
export function lockClockAnchor(
  chrome: ScreenChrome,
  _w: number,
  h: number,
  spec: ChromeSpec,
  os: string
): { clockBottom: number; widgetsBottom: number } {
  const { clockBottom, widgetsBottom } = lockClockMetrics(chrome, h, spec, os);
  return { clockBottom, widgetsBottom };
}

export interface ClockLayerParams {
  chrome: ScreenChrome;
  w: number;
  h: number;
  os: string;
  palette: ChromePalette;
  metrics: LockClockMetrics;
  notifBg: string;
}

/** Under-subject lock layer pieces: the lock clock/date block and the lock
 *  widget pills row beneath it. Pushed into the scene's `under` group. */
export function pushClockLayer(out: ChromeOp[], p: ClockLayerParams): void {
  const { chrome, w, h, os, palette, metrics, notifBg } = p;
  const { fg, fgDim } = palette;
  const clockColor = chrome.clockColor ?? fg;
  const clockDim = chrome.clockColor ?? fgDim;
  const clockWeight = lockClockWeight(chrome);
  const clockFamily = lockClockFontFamily(chrome.clockFont);
  const clockLayout = lockClockLayout(chrome);
  const { clockBottom, androidLock, clockSize, clockY, dateY, dateSize, compactSize, compactY } = metrics;

  // Lock-screen clock/date geometry, computed for both the clock block and the
  // stack underneath it (widgets → notifications → Now Playing).
  if (chrome.style === "lock" && os !== "desktop" && (chrome.showClock || chrome.showDate)) {
    if (clockLayout === "compact") {
      // iOS 27 compact clock: a small date + time row pinned to the top so
      // the wallpaper stays uncovered (size/position factors don't apply).
      const bits: string[] = [];
      if (chrome.showDate) bits.push(chrome.date);
      if (chrome.showClock) bits.push(chrome.time);
      if (bits.length > 0) {
        out.push(
          textOp({
            x: w / 2,
            y: compactY,
            text: bits.join("   "),
            size: compactSize,
            weight: chrome.clockWeight ?? 600,
            fill: clockColor,
            anchor: "middle",
            family: clockFamily
          })
        );
      }
    } else {
      if (chrome.showDate) {
        // At a Glance weather suffix on the Android date line (Pixel style).
        const glance = LOCK_WIDGET_CONTENT.weather;
        const dateText =
          androidLock && chrome.showGlanceWeather === true
            ? `${chrome.date} · ${glance.emoji} ${glance.label}`
            : chrome.date;
        out.push(
          textOp({
            x: w / 2,
            y: dateY,
            text: dateText,
            size: dateSize,
            weight: 600,
            fill: clockDim,
            anchor: "middle",
            family: clockFamily
          })
        );
      }
      if (chrome.showClock) {
        out.push(
          textOp({
            x: w / 2,
            y: clockY,
            text: chrome.time,
            size: clockSize,
            weight: clockWeight,
            fill: clockColor,
            anchor: "middle",
            family: clockFamily
          })
        );
      }
    }
  }

  // Lock-screen widgets row under the clock: compact inline tiles on iOS,
  // At a Glance pills on Android.
  if (showsLockWidgets(chrome, os)) {
    const widgets = lockWidgetList(chrome);
    const widgetsTop = clockBottom ? clockBottom + h * 0.015 : h * 0.3;
    const count = widgets.length;
    const compactTiles = os === "ios";
    const gapW = w * 0.02;
    const pillW = Math.min(w * (compactTiles ? 0.22 : 0.28), (w * 0.9 - gapW * (count - 1)) / count);
    const pillH = h * (compactTiles ? 0.03 : 0.04);
    const totalW = pillW * count + gapW * (count - 1);
    let px = (w - totalW) / 2;
    const labelSize = h * (compactTiles ? 0.0145 : 0.017);
    const pillRx = pillH * (compactTiles ? 0.4 : 0.32);
    for (const widget of widgets) {
      const content = LOCK_WIDGET_CONTENT[widget.type] ?? LOCK_WIDGET_CONTENT.weather;
      out.push(
        { k: "rect", x: px, y: widgetsTop, w: pillW, h: pillH, r: pillRx, fill: notifBg },
        textOp({
          x: px + pillW / 2,
          y: widgetsTop + pillH * 0.24,
          text: `${content.emoji} ${content.label}`,
          size: labelSize,
          weight: 600,
          fill: fg,
          anchor: "middle"
        })
      );
      px += pillW + gapW;
    }
  }
}

export interface LockIconParams {
  chrome: ScreenChrome;
  w: number;
  h: number;
  spec: ChromeSpec;
  os: string;
  shotCy: number;
  palette: ChromePalette;
}

/** Lock-state mark: padlock at the top on iOS, fingerprint sensor hint in the
 *  bottom row on Android (like the Pixel UDFPS mark). */
export function pushLockIcon(out: ChromeOp[], p: LockIconParams): void {
  const { chrome, w, h, spec, os, shotCy, palette } = p;
  const showLockIcon = chrome.style === "lock" && os !== "desktop" && chrome.showLockIcon === true;
  if (!showLockIcon) return;
  const { fg } = palette;
  if (os === "android") {
    out.push(...fingerprintOps(w / 2, shotCy, w * 0.055, fg));
  } else {
    const statusH = h * (spec.statusBarTimeY + spec.statusBarFontSize * 1.2);
    const hole = chrome.theme === "dark" ? "rgba(0,0,0,0.6)" : "rgba(255,255,255,0.85)";
    out.push(...padlockOps(w / 2, statusH + h * 0.008, h * 0.022, fg, hole));
  }
}
