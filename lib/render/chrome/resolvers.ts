import type { LockShortcutKind, LockWidgetKind, NowPlayingTemplate, ScreenChrome } from "@/lib/types/editor";
import type { ChromeOp } from "@/lib/render/drawOps";
import type { ChromeSpec } from "@/lib/render/deviceChrome";
import {
  DEFAULT_NOW_PLAYING_ARTIST,
  DEFAULT_NOW_PLAYING_ART_COLOR,
  DEFAULT_NOW_PLAYING_TITLE,
  SCREEN_CHROME_FONT
} from "@/lib/render/chrome/constants";

/* ── Modern lock-screen resolvers ────────────────────────────────────────
 * Every renderer (SVG + canvas) goes through these so the preview and the
 * exports stay pixel-identical. Unset fields fall back to the legacy look,
 * so scenes saved before this feature render exactly as before. */

/** Lock-clock typeface family for the clock/date text. */
export function lockClockFontFamily(font: ScreenChrome["clockFont"]): string {
  switch (font) {
    // Single quotes only: the family is embedded verbatim into a
    // double-quoted SVG font-family attribute.
    case "rounded":
      return `ui-rounded, 'SF Pro Rounded', ${SCREEN_CHROME_FONT}`;
    case "serif":
      return `Georgia, 'Times New Roman', serif`;
    case "mono":
      return `ui-monospace, 'SF Mono', Menlo, monospace`;
    default:
      return SCREEN_CHROME_FONT;
  }
}

/** Effective lock-clock weight (thin 200 like iOS when unset). */
export function lockClockWeight(chrome: ScreenChrome): number {
  const w = chrome.clockWeight;
  if (typeof w !== "number" || !Number.isFinite(w)) return 200;
  return Math.min(900, Math.max(100, Math.round(w)));
}

/** Effective lock-clock arrangement ("large" classic when unset). */
export function lockClockLayout(chrome: ScreenChrome): "large" | "compact" {
  return chrome.clockLayout === "compact" ? "compact" : "large";
}

/** Effective lock notification arrangement ("cards" when unset). */
export function lockNotificationStyle(chrome: ScreenChrome): "cards" | "stack" | "icons" | "count" {
  return chrome.notificationStyle === "stack" ||
    chrome.notificationStyle === "icons" ||
    chrome.notificationStyle === "count"
    ? chrome.notificationStyle
    : "cards";
}

/** Liquid-glass alpha for lock surfaces (theme default when unset:
 *  0.62 dark / 0.72 light, matching the legacy card fills). */
export function lockGlassAlpha(chrome: ScreenChrome): number {
  const g = chrome.glassOpacity;
  if (typeof g === "number" && Number.isFinite(g)) return Math.min(1, Math.max(0, g));
  return chrome.theme === "dark" ? 0.62 : 0.72;
}

/** Translucent surface fill for lock cards, widget pills and the Now Playing
 *  card, driven by the glass slider. Identical to the legacy fills when the
 *  slider is unset. */
export function lockSurfaceBg(chrome: ScreenChrome): string {
  const a = Math.round(lockGlassAlpha(chrome) * 100) / 100;
  return chrome.theme === "dark" ? `rgba(60,60,67,${a})` : `rgba(255,255,255,${a})`;
}

/** Card fill for the k-th card behind the front of the iOS-style stack (k=0
 *  is the front, identical to the glass surface). Deeper cards go opaque so
 *  their content can't bleed through the translucent front card. */
export function lockStackCardBg(chrome: ScreenChrome, depth: number): string {
  if (depth <= 0) return lockSurfaceBg(chrome);
  const a = Math.min(0.95, Math.round((lockGlassAlpha(chrome) + 0.25 * depth) * 100) / 100);
  return chrome.theme === "dark" ? `rgba(60,60,67,${a})` : `rgba(255,255,255,${a})`;
}

/** Wallpaper dim alpha (0 when unset — no dim rect is painted). */
export function lockDimAlpha(chrome: ScreenChrome): number {
  const d = chrome.lockDim;
  if (typeof d !== "number" || !Number.isFinite(d)) return 0;
  return Math.min(0.7, Math.max(0, d));
}

/** Battery charge level 0–100 (legacy 55% fill when unset). */
export function lockBatteryLevel(chrome: ScreenChrome): number {
  const v = chrome.batteryLevel;
  if (typeof v !== "number" || !Number.isFinite(v)) return 55;
  return Math.min(100, Math.max(0, Math.round(v)));
}

/** Corner shortcut visibility. Modern Android shows shortcuts too, and an
 *  explicitly customized shortcut renders even on frames whose spec hides
 *  the legacy pair — otherwise the per-frame spec decides (legacy). */
export function lockShortcutsVisible(chrome: ScreenChrome, os: string, spec: ChromeSpec): boolean {
  if (chrome.style !== "lock" || !chrome.showLockShortcuts || os === "desktop") return false;
  return spec.lockShortcuts || os === "android" || chrome.lockShortcutLeft != null || chrome.lockShortcutRight != null;
}

/** Resolved corner action (flashlight left / camera right by default). */
export function lockShortcutKind(side: "left" | "right", chrome: ScreenChrome): LockShortcutKind {
  const raw = side === "left" ? chrome.lockShortcutLeft : chrome.lockShortcutRight;
  if (raw === "flashlight" || raw === "camera" || raw === "wallet" || raw === "dnd" || raw === "none") return raw;
  return side === "left" ? "flashlight" : "camera";
}

/** Bottom hint label (custom text or the OS default). */
export function lockHintLabel(chrome: ScreenChrome, os: string): string {
  if (chrome.lockHintText && chrome.lockHintText.length > 0) return chrome.lockHintText;
  return os === "android" ? "Swipe to unlock" : "Swipe up to open";
}

/** Now Playing card content with defaults. */
export function lockNowPlaying(chrome: ScreenChrome): { title: string; artist: string; artColor: string } {
  return {
    title:
      chrome.nowPlayingTitle && chrome.nowPlayingTitle.length > 0
        ? chrome.nowPlayingTitle
        : DEFAULT_NOW_PLAYING_TITLE,
    artist:
      chrome.nowPlayingArtist && chrome.nowPlayingArtist.length > 0
        ? chrome.nowPlayingArtist
        : DEFAULT_NOW_PLAYING_ARTIST,
    artColor: chrome.nowPlayingArtColor ?? DEFAULT_NOW_PLAYING_ART_COLOR
  };
}

/** Effective Now Playing template (classic media player when unset). */
export function lockActivityTemplate(chrome: ScreenChrome): NowPlayingTemplate {
  return chrome.nowPlayingTemplate === "sports" ||
    chrome.nowPlayingTemplate === "delivery" ||
    chrome.nowPlayingTemplate === "flight"
    ? chrome.nowPlayingTemplate
    : "music";
}

/** Artwork glyph per template (music keeps the legacy note). */
export function lockActivityArt(template: NowPlayingTemplate): string {
  switch (template) {
    case "sports":
      return "⚽";
    case "delivery":
      return "📦";
    case "flight":
      return "✈️";
    default:
      return "♪";
  }
}

/** Progress fill 0..1 for the card's progress bar (legacy 0.38 when unset). */
export function lockActivityProgress(chrome: ScreenChrome): number {
  const p = chrome.nowPlayingProgress;
  if (typeof p !== "number" || !Number.isFinite(p)) return 0.38;
  return Math.min(1, Math.max(0, p));
}

/** Trailing details line for Live Activity templates (null when absent). */
export function lockActivityMeta(chrome: ScreenChrome): string | null {
  return chrome.nowPlayingMeta && chrome.nowPlayingMeta.length > 0 ? chrome.nowPlayingMeta : null;
}

/** Lock widgets to render (at most 3, in order). */
export function lockWidgetList(chrome: ScreenChrome): Array<{ type: LockWidgetKind }> {
  return (chrome.lockWidgets ?? []).slice(0, 3);
}

/** True when the lock screen paints at least one widget pill. */
export function showsLockWidgets(chrome: ScreenChrome, os: string): boolean {
  return chrome.style === "lock" && os !== "desktop" && lockWidgetList(chrome).length > 0;
}

/** True when the lock screen paints the Now Playing card. */
export function showsNowPlaying(chrome: ScreenChrome, os: string): boolean {
  return chrome.style === "lock" && os !== "desktop" && chrome.showNowPlaying === true;
}

/* ── Shared scene helpers ─────────────────────────────────────────────── */

/** Rounds to 1 decimal — shared by the SVG serializer and the clip-id hashes
 *  so ids stay deterministic and compact. */
export function n(v: number): string {
  return String(Math.round(v * 10) / 10);
}

/** Palette derived from the chrome theme. */
export function chromePalette(chrome: ScreenChrome) {
  const dark = chrome.theme === "dark";
  return {
    dark,
    fg: dark ? "#ffffff" : "#0a0a0a",
    fgDim: dark ? "rgba(255,255,255,0.75)" : "rgba(0,0,0,0.6)",
    topFrom: dark ? "rgba(0,0,0,0.38)" : "rgba(255,255,255,0.42)",
    dockBg: dark ? "rgba(255,255,255,0.16)" : "rgba(0,0,0,0.12)",
    indicator: dark ? "rgba(255,255,255,0.92)" : "rgba(0,0,0,0.88)",
    circleBg: dark ? "rgba(255,255,255,0.14)" : "rgba(0,0,0,0.07)",
    circleRing: dark ? "rgba(255,255,255,0.5)" : "rgba(0,0,0,0.2)",
    notifBg: dark ? "rgba(60,60,67,0.62)" : "rgba(255,255,255,0.72)"
  };
}

export type ChromePalette = ReturnType<typeof chromePalette>;

/** Clip-path id for a card rect. Derived from the rect geometry (deterministic
 *  across SSR/client, unique per distinct rect) so same-frame multi-device
 *  scenes never share one clip region. */
export function cardClipId(uid: string, x: number, y: number, w: number, h: number): string {
  return `${uid}-clip-${n(x)}-${n(y)}-${n(w)}-${n(h)}`;
}

/** True when any element rendered in the top 30% of the screen (status bar,
 *  lock clock/date/icon) is visible and needs the legibility scrim above the media. */
export function showsTopContent(chrome: ScreenChrome): boolean {
  return (
    chrome.showStatusBar ||
    (chrome.style === "lock" && (chrome.showClock || chrome.showDate || chrome.showLockIcon === true))
  );
}

/** Scene-local text helper: fills in the default font and start anchor. */
export type TextOp = Extract<ChromeOp, { k: "text" }>;

export function textOp(op: Omit<TextOp, "k" | "family" | "anchor"> & { family?: string; anchor?: TextOp["anchor"] }): TextOp {
  return { k: "text", family: SCREEN_CHROME_FONT, anchor: "start", ...op };
}
