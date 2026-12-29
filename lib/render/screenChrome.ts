import type { MockupFrame, ScreenChrome } from "@/lib/types/editor";
import { chromeOpsToSvg, paintChromeOps } from "@/lib/render/drawOps";
import { n } from "@/lib/render/chrome/resolvers";
import { buildChromeScene } from "@/lib/render/chrome/scene";

/**
 * Screen decoration (status bar, lock-screen clock/date, notification cards,
 * home dock, home indicator) rendered on top of the media. This module is the
 * public facade: the scene itself is assembled in `lib/render/chrome/*` from
 * one section module per area (shortcuts, home, statusBar, clock,
 * notifications, nowPlaying, bottom), and two thin backends consume the
 * resulting `ChromeOp[]` list — `chromeOpsToSvg` serializes it to SVG markup
 * (CSS preview, SVG/HTML/PDF export) and `paintChromeOps` replays it on a 2D
 * canvas (PNG/video export). Geometry lives in the scene only, so the preview
 * and every export cannot drift apart.
 *
 * Geometry is expressed in units of the target rectangle (w × h), typically
 * 390 × 844 for a phone screen; callers scale it to whatever the frame is.
 * Per-frame layout (status bar metrics, dock sizing) comes from
 * `getChromeSpec(frame)` so every device gets chrome that matches its real
 * screen.
 */

export { chromeOpsToSvg, paintChromeOps };
export type { ChromeOp } from "@/lib/render/drawOps";

export {
  NOTIFICATION_APPS,
  DEFAULT_NOW_PLAYING_TITLE,
  DEFAULT_NOW_PLAYING_ARTIST,
  DEFAULT_NOW_PLAYING_ART_COLOR,
  LOCK_WIDGET_CONTENT,
  SCREEN_CHROME_FONT,
  SCREEN_CHROME_EMOJI_FONT,
  SCREEN_CHROME_DOCK_COLORS,
  ANDROID_GRID_APPS,
  GRID_ICON_PRESETS
} from "@/lib/render/chrome/constants";

export {
  lockClockFontFamily,
  lockClockWeight,
  lockClockLayout,
  lockNotificationStyle,
  lockGlassAlpha,
  lockSurfaceBg,
  lockStackCardBg,
  lockDimAlpha,
  lockBatteryLevel,
  lockShortcutsVisible,
  lockShortcutKind,
  lockHintLabel,
  lockNowPlaying,
  lockActivityTemplate,
  lockActivityArt,
  lockActivityProgress,
  lockActivityMeta,
  lockWidgetList,
  showsLockWidgets,
  showsNowPlaying
} from "@/lib/render/chrome/resolvers";

export { androidGridGeom, type AndroidGridGeom } from "@/lib/render/chrome/grid";
export { lockClockAnchor } from "@/lib/render/chrome/clock";
export { buildChromeScene } from "@/lib/render/chrome/scene";

/* ── Public SVG API (preview + vector exports) ────────────────────────── */

/** SVG inner markup (elements only, no <svg> wrapper) for the screen chrome.
 *  `uid` disambiguates gradient ids when the chrome appears multiple times.
 *  `frame` drives the per-device geometry (island, status bar metrics, dock). */
export function screenChromeElements(chrome: ScreenChrome, w: number, h: number, uid = "sc", frame?: MockupFrame): string {
  const { under, over } = buildChromeScene(chrome, w, h, uid, frame);
  return chromeOpsToSvg(under) + chromeOpsToSvg(over);
}

/** Under-subject lock layer for the depth effect: wallpaper dim, top scrim,
 *  lock clock/date and widgets. Painted below the subject cutout. */
export function screenClockElements(chrome: ScreenChrome, w: number, h: number, uid = "sc", frame?: MockupFrame): string {
  return chromeOpsToSvg(buildChromeScene(chrome, w, h, uid, frame).under);
}

/** Over-subject lock layer for the depth effect: shortcuts, docks, status
 *  bar, lock icon, notifications, player, hint and indicator. Painted above
 *  the subject cutout. */
export function screenOverlayElements(chrome: ScreenChrome, w: number, h: number, uid = "sc", frame?: MockupFrame): string {
  return chromeOpsToSvg(buildChromeScene(chrome, w, h, uid, frame).over);
}

/** Full standalone SVG document for the chrome, sized to a w×h viewBox. Used by
 *  the CSS preview and the HTML export. `par` defaults to "meet" (overlay
 *  frames, whose cutout defines a screen aspect matching the box); pass "none"
 *  when the target box has a different aspect (CSS-only frames) so the chrome
 *  stretches onto the screen the same way the canvas export draws it.
 *  `frame` drives the per-device geometry. */
export function screenChromeSvg(chrome: ScreenChrome, w: number, h: number, uid = "sc", par = "xMidYMid meet", frame?: MockupFrame): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(w)} ${n(h)}" width="100%" height="100%" preserveAspectRatio="${par}">${screenChromeElements(chrome, w, h, uid, frame)}</svg>`;
}

/** Standalone SVG of the under-subject clock layer for the depth effect.
 *  Same box and params as `screenChromeSvg`. */
export function screenClockSvg(chrome: ScreenChrome, w: number, h: number, uid = "sc", par = "xMidYMid meet", frame?: MockupFrame): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(w)} ${n(h)}" width="100%" height="100%" preserveAspectRatio="${par}">${screenClockElements(chrome, w, h, uid, frame)}</svg>`;
}

/** Standalone SVG of the over-subject chrome for the depth effect.
 *  Same box and params as `screenChromeSvg`. */
export function screenOverlaySvg(chrome: ScreenChrome, w: number, h: number, uid = "sc", par = "xMidYMid meet", frame?: MockupFrame): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(w)} ${n(h)}" width="100%" height="100%" preserveAspectRatio="${par}">${screenOverlayElements(chrome, w, h, uid, frame)}</svg>`;
}

/* ── Public canvas API (raster + video exports) ───────────────────────── */

/** Paints the under-subject lock layer (dim, top scrim, clock, widgets)
 *  into the rectangle (x, y, w, h). Replays the scene's `under` group. */
export function drawScreenClock(
  ctx: CanvasRenderingContext2D,
  chrome: ScreenChrome,
  x: number,
  y: number,
  w: number,
  h: number,
  frame?: MockupFrame
): void {
  ctx.save();
  ctx.translate(x, y);
  paintChromeOps(ctx, buildChromeScene(chrome, w, h, "sc", frame).under);
  ctx.restore();
}

/** Paints the over-subject lock layer (shortcuts, docks, status bar, lock
 *  icon, notifications, player, hint, indicator) into (x, y, w, h). Replays
 *  the scene's `over` group. */
export function drawScreenOverlay(
  ctx: CanvasRenderingContext2D,
  chrome: ScreenChrome,
  x: number,
  y: number,
  w: number,
  h: number,
  frame?: MockupFrame
): void {
  ctx.save();
  ctx.translate(x, y);
  paintChromeOps(ctx, buildChromeScene(chrome, w, h, "sc", frame).over);
  ctx.restore();
}

/** Paints the full chrome (clock layer + overlay layer). Preserved for
 *  raster exports that don't sandwich a depth subject. */
export function drawScreenChrome(
  ctx: CanvasRenderingContext2D,
  chrome: ScreenChrome,
  x: number,
  y: number,
  w: number,
  h: number,
  frame?: MockupFrame
): void {
  drawScreenClock(ctx, chrome, x, y, w, h, frame);
  drawScreenOverlay(ctx, chrome, x, y, w, h, frame);
}
