import type { LockShortcutKind, LockWidgetKind, MockupFrame, NowPlayingTemplate, ScreenChrome } from "@/lib/types/editor";
import { escapeMarkup } from "@/lib/export/markupUtils";
import { frameOs } from "@/lib/render/frames";
import { frameHasDynamicIsland, getChromeSpec, type ChromeSpec } from "@/lib/render/deviceChrome";

/**
 * Screen decoration (status bar, lock-screen clock/date, notification cards,
 * home dock, home indicator) is rendered on top of the media. One module feeds
 * every renderer: `screenChromeElements` emits SVG markup (CSS preview, SVG/HTML
 * export) and `drawScreenChrome` paints the same geometry on a 2D canvas
 * (PNG/video export), so the preview matches every export exactly.
 *
 * Geometry is expressed in units of the target rectangle (w × h), typically
 * 390 × 844 for a phone screen; callers scale it to whatever the frame is.
 * Per-frame layout (status bar metrics, dock sizing) comes from
 * `getChromeSpec(frame)` so every device gets chrome that matches its real
 * screen.
 */

/** Exponent of the superellipse used for iOS-style squircle icons
 *  (|x/a|ⁿ + |y/b|ⁿ = 1 with n = 5 approximates Apple's continuous corners). */
const SUPERELLIPSE_EXPONENT = 5;
const SUPERELLIPSE_SAMPLES = 32;

/** Lock-screen notification cards (app icon + title + subtitle), rendered when
 *  chrome.showNotifications is enabled. Colors mirror the real app icons. */
/** Lock-screen notification cards (app icon + title + subtitle), rendered when
 *  chrome.showNotifications is enabled. Colors mirror the real app icons. Also
 *  the default value surfaced to the state layer (editorScene) so both the
 *  editor defaults and the renderers share a single source of truth. */
export const NOTIFICATION_APPS: Array<{ app: string; subtitle: string; color: string }> = [
  { app: "Messages", subtitle: "John: The new mockup looks great", color: "#30d158" },
  { app: "Calendar", subtitle: "9:30 AM Team design review", color: "#0a84ff" }
];

/** Default Now Playing card content (iOS Now Playing / Android media card). */
export const DEFAULT_NOW_PLAYING_TITLE = "Midnight City";
export const DEFAULT_NOW_PLAYING_ARTIST = "M83";
export const DEFAULT_NOW_PLAYING_ART_COLOR = "#fa2d48";

/** Lock-screen widget pill content (emoji + short label). */
export const LOCK_WIDGET_CONTENT: Record<LockWidgetKind, { emoji: string; label: string }> = {
  weather: { emoji: "⛅", label: "72°" },
  battery: { emoji: "🔋", label: "82%" },
  activity: { emoji: "🏃", label: "5.2k" },
  calendar: { emoji: "📅", label: "9:30" }
};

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

function n(v: number): string {
  return String(Math.round(v * 10) / 10);
}

function esc(s: string): string {
  return escapeMarkup(s);
}

/** Palette derived from the chrome theme. */
function chromePalette(chrome: ScreenChrome) {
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

export const SCREEN_CHROME_FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";
/** Font stack for emoji glyphs: color emoji where available, with a readable
 *  white monochrome fallback (instead of inherited black) elsewhere. */
export const SCREEN_CHROME_EMOJI_FONT = `'Apple Color Emoji','Segoe UI Emoji','Noto Color Emoji',${SCREEN_CHROME_FONT}`;
export const SCREEN_CHROME_DOCK_COLORS = ["#30d158", "#0a84ff", "#ff9f0a", "#ff375f"];

/** Default Android home-screen app grid: 20 labeled app icons + 4 dock icons.
 *  Colors approximate Material app icon tiles. Shared as the editor default. */
export const ANDROID_GRID_APPS: Array<{ label: string; color: string; emoji?: string }> = [
  { label: "Phone", color: "#1a73e8", emoji: "📞" },
  { label: "Messages", color: "#0f9d58", emoji: "💬" },
  { label: "Photos", color: "#f4b400", emoji: "🖼️" },
  { label: "Camera", color: "#ea4335", emoji: "📷" },
  { label: "Play Store", color: "#fbbc04", emoji: "▶️" },
  { label: "YouTube", color: "#e91e63", emoji: "▶️" },
  { label: "Gmail", color: "#00bcd4", emoji: "✉️" },
  { label: "Maps", color: "#8e24aa", emoji: "🗺️" },
  { label: "Calendar", color: "#3949ab", emoji: "📅" },
  { label: "Drive", color: "#f4511e", emoji: "🗂️" },
  { label: "Notes", color: "#00897b", emoji: "🗒️" },
  { label: "Clock", color: "#c0ca33", emoji: "⏰" },
  { label: "Weather", color: "#7cb342", emoji: "⛅" },
  { label: "Calculator", color: "#fb8c00", emoji: "🧮" },
  { label: "Settings", color: "#d81b60", emoji: "⚙️" },
  { label: "Browser", color: "#039be5", emoji: "🌐" },
  { label: "Music", color: "#6d4c41", emoji: "🎵" },
  { label: "Files", color: "#5e35b1", emoji: "📁" },
  { label: "Contacts", color: "#43a047", emoji: "👤" },
  { label: "Web Store", color: "#ef6c00", emoji: "🛒" }
];
const ANDROID_DOCK_COLORS = ["#1a73e8", "#0f9d58", "#f4b400", "#ea4335"];

/** Named one-click Android home-grid icon sets. Each is a full 20-icon grid so
 *  the editor can swap to a curated look in a single click; "google" matches the
 *  default ANDROID_GRID_APPS used when the chrome has no custom icons. */
export const GRID_ICON_PRESETS: Array<{
  id: string;
  label: string;
  icons: Array<{ label: string; color: string; emoji?: string }>;
}> = [
  { id: "google", label: "Google", icons: ANDROID_GRID_APPS },
  {
    id: "classic",
    label: "Classic",
    icons: [
      { label: "Phone", color: "#e53935", emoji: "📞" },
      { label: "Mail", color: "#1e88e5", emoji: "✉️" },
      { label: "Music", color: "#fb8c00", emoji: "🎵" },
      { label: "Gallery", color: "#43a047", emoji: "🖼️" },
      { label: "Camera", color: "#8e24aa", emoji: "📷" },
      { label: "Browser", color: "#00838f", emoji: "🌐" },
      { label: "Maps", color: "#00acc1", emoji: "🗺️" },
      { label: "Clock", color: "#283593", emoji: "⏰" },
      { label: "Calendar", color: "#c62828", emoji: "📅" },
      { label: "Notes", color: "#f9a825", emoji: "🗒️" },
      { label: "Weather", color: "#0277bd", emoji: "⛅" },
      { label: "Calculator", color: "#6d4c41", emoji: "🧮" },
      { label: "Settings", color: "#37474f", emoji: "⚙️" },
      { label: "Contacts", color: "#00a152", emoji: "👤" },
      { label: "Tasks", color: "#d81b60", emoji: "✅" },
      { label: "Files", color: "#00695c", emoji: "📁" },
      { label: "Videos", color: "#e53935", emoji: "🎬" },
      { label: "News", color: "#3949ab", emoji: "📰" },
      { label: "Store", color: "#f4511e", emoji: "🛒" },
      { label: "Wallet", color: "#0091ea", emoji: "💳" }
    ]
  },
  {
    id: "minimal",
    label: "Minimal",
    icons: [
      { label: "Phone", color: "#2f3e46", emoji: "📞" },
      { label: "Mail", color: "#3a4a5a", emoji: "✉️" },
      { label: "Music", color: "#4a5a66", emoji: "🎵" },
      { label: "Photos", color: "#5a6a74", emoji: "🖼️" },
      { label: "Camera", color: "#6a7a84", emoji: "📷" },
      { label: "Browser", color: "#2f3e46", emoji: "🌐" },
      { label: "Maps", color: "#3a4a5a", emoji: "🗺️" },
      { label: "Clock", color: "#4a5a66", emoji: "⏰" },
      { label: "Calendar", color: "#5a6a74", emoji: "📅" },
      { label: "Notes", color: "#6a7a84", emoji: "🗒️" },
      { label: "Weather", color: "#2f3e46", emoji: "⛅" },
      { label: "Settings", color: "#3a4a5a", emoji: "⚙️" },
      { label: "Contacts", color: "#4a5a66", emoji: "👤" },
      { label: "Files", color: "#5a6a74", emoji: "📁" },
      { label: "News", color: "#6a7a84", emoji: "📰" },
      { label: "Store", color: "#2f3e46", emoji: "🛒" },
      { label: "Videos", color: "#3a4a5a", emoji: "🎬" },
      { label: "Tasks", color: "#4a5a66", emoji: "✅" },
      { label: "Wallet", color: "#5a6a74", emoji: "💳" },
      { label: "Books", color: "#6a7a84", emoji: "📚" }
    ]
  },
  {
    id: "none",
    label: "None",
    icons: [
      { label: "Phone", color: "#e0e0e0" },
      { label: "Mail", color: "#e0e0e0" },
      { label: "Music", color: "#e0e0e0" },
      { label: "Photos", color: "#e0e0e0" },
      { label: "Camera", color: "#e0e0e0" },
      { label: "Browser", color: "#e0e0e0" },
      { label: "Maps", color: "#e0e0e0" },
      { label: "Clock", color: "#e0e0e0" },
      { label: "Calendar", color: "#e0e0e0" },
      { label: "Notes", color: "#e0e0e0" },
      { label: "Weather", color: "#e0e0e0" },
      { label: "Settings", color: "#e0e0e0" },
      { label: "Contacts", color: "#e0e0e0" },
      { label: "Files", color: "#e0e0e0" },
      { label: "News", color: "#e0e0e0" },
      { label: "Store", color: "#e0e0e0" },
      { label: "Videos", color: "#e0e0e0" },
      { label: "Tasks", color: "#e0e0e0" },
      { label: "Wallet", color: "#e0e0e0" },
      { label: "Books", color: "#e0e0e0" }
    ]
  }
];

/** True when the chrome draws the Android home screen (os "android" + "home"):
 *  a Google search bar, a 4×5 app grid and a dock over the media wallpaper. */
function isAndroidHome(chrome: ScreenChrome): boolean {
  return chrome.os === "android" && chrome.style === "home";
}

/** Android home-grid app icons to render: the chrome's custom list when present
 *  (first 20), otherwise the default labeled grid. */
function androidGridApps(chrome: ScreenChrome): Array<{ label: string; color: string; emoji?: string }> {
  return chrome.androidGridIcons?.length ? chrome.androidGridIcons.slice(0, 20) : ANDROID_GRID_APPS;
}

export interface AndroidGridGeom {
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  gridTop: number;
  /** Vertical screen-space reserved per widget row above the app grid. */
  widgetRowHeight: number;
  iconSize: number;
  labelSize: number;
  /** Row/column center for a 0-based icon index. */
  center(i: number): { cx: number; cy: number };
  /** Y just under an icon for its text label. */
  labelY(cy: number): number;
  /** False when the screen is too short to host the grid. */
  fits: boolean;
}

export function androidGridGeom(
  w: number,
  h: number,
  barY: number,
  barH: number,
  dockHeightFactor: number,
  dockBottomOffset: number,
  cols = 4,
  rows = 5,
  widgetRows = 0
): AndroidGridGeom {
  const dockReserve = h * dockHeightFactor + h * dockBottomOffset + h * 0.03;
  const cellW = w / cols;
  const widgetRowHeight = h * 0.09;
  const gridTop = barY + barH + h * 0.03 + widgetRows * widgetRowHeight;
  const gridBottom = h - dockReserve;
  const cellH = (gridBottom - gridTop) / rows;
  const iconSize = Math.max(0, Math.min(cellW * 0.52, cellH * 0.56));
  const labelSize = h * 0.017;
  return {
    cols,
    rows,
    cellW,
    cellH,
    gridTop,
    widgetRowHeight,
    iconSize,
    labelSize,
    center: (i: number) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      return { cx: cellW * col + cellW / 2, cy: gridTop + cellH * row + cellH / 2 };
    },
    labelY: (cy: number) => cy + iconSize / 2 + labelSize * 0.55,
    fits: iconSize > 0 && cellH > 0
  };
}

/** Notification cards to render: the chrome's custom list when present,
 *  otherwise the default Messages/Calendar pair. */
function notificationApps(chrome: ScreenChrome): Array<{ name: string; subtitle: string; color: string }> {
  if (chrome.notifications?.length) {
    return chrome.notifications.slice(0, 4).map((n) => ({ name: n.app, subtitle: n.subtitle, color: n.color }));
  }
  return NOTIFICATION_APPS.map((n) => ({ name: n.app, subtitle: n.subtitle, color: n.color }));
}

/** Clip-path id for a card rect. Derived from the rect geometry (deterministic
 *  across SSR/client, unique per distinct rect) so same-frame multi-device
 *  scenes never share one clip region. */
function cardClipId(uid: string, x: number, y: number, w: number, h: number): string {
  return `${uid}-clip-${n(x)}-${n(y)}-${n(w)}-${n(h)}`;
}

/** One lock-screen notification card (shared by the cards/stack layouts so
 *  both render byte-identical cards). With `compact`, only the header strip
 *  is drawn (mini icon + title, no subtitle) for the cards peeking from
 *  behind the front of the iOS-style stack. Texts are clipped to the card
 *  bounds so long custom strings can't spill over the wallpaper (real OS
 *  truncates instead). */
function notificationCardSvg(
  app: { name: string; subtitle: string; color: string },
  cardX: number,
  cardY: number,
  cardW: number,
  cardH: number,
  cardR: number,
  bg: string,
  fg: string,
  fgDim: string,
  compact = false,
  clipId = "sc-clip"
): string {
  const clipDef =
    `<clipPath id="${clipId}"><rect x="${n(cardX)}" y="${n(cardY)}" width="${n(cardW)}" height="${n(cardH)}" rx="${n(cardR)}"/></clipPath>`;
  if (compact) {
    const icon = cardH * 0.26;
    const ix = cardX + cardH * 0.18;
    const iy = cardY + cardH * 0.08;
    const titleX = ix + icon + cardH * 0.14;
    const titleSize = cardH * 0.2;
    return [
      clipDef,
      `<rect x="${n(cardX)}" y="${n(cardY)}" width="${n(cardW)}" height="${n(cardH)}" rx="${n(cardR)}" fill="${bg}"/>`,
      `<path d="${superellipseSvg(ix, iy, icon, icon)}" fill="${app.color}"/>`,
      `<g clip-path="url(#${clipId})">`,
      `<text x="${n(titleX)}" y="${n(cardY + cardH * 0.12)}" font-size="${n(titleSize)}" font-weight="600" fill="${fg}" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">${esc(app.name)}</text>`,
      `</g>`
    ].join("");
  }
  const icon = cardH * 0.6;
  const ix = cardX + cardH * 0.18;
  const iy = cardY + (cardH - icon) / 2;
  const titleX = ix + icon + cardH * 0.18;
  const titleSize = cardH * 0.24;
  const subSize = cardH * 0.2;
  return [
    clipDef,
    `<rect x="${n(cardX)}" y="${n(cardY)}" width="${n(cardW)}" height="${n(cardH)}" rx="${n(cardR)}" fill="${bg}"/>`,
    `<path d="${superellipseSvg(ix, iy, icon, icon)}" fill="${app.color}"/>`,
    `<g clip-path="url(#${clipId})">`,
    `<text x="${n(titleX)}" y="${n(cardY + cardH * 0.34)}" font-size="${n(titleSize)}" font-weight="600" fill="${fg}" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">${esc(app.name)}</text>`,
    `<text x="${n(titleX)}" y="${n(cardY + cardH * 0.72)}" font-size="${n(subSize)}" font-weight="400" fill="${fgDim}" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">${esc(app.subtitle)}</text>`,
    `</g>`
  ].join("");
}

/** Slim header bar peeking below the front of the bottom-anchored iOS stack:
 *  app icon + name, bottom-aligned so the visible strip shows complete
 *  content (never sliced text). */
function notificationBarSvg(
  app: { name: string; subtitle: string; color: string },
  barX: number,
  barY: number,
  barW: number,
  barH: number,
  barR: number,
  bg: string,
  fg: string,
  clipId = "sc-clip"
): string {
  const pad = barH * 0.08;
  const ch = barH * 0.5;
  const top = barY + barH - pad - ch;
  const icon = ch;
  const ix = barX + barH * 0.3;
  const titleX = ix + icon + barH * 0.24;
  const titleSize = ch * 0.62;
  return [
    `<clipPath id="${clipId}"><rect x="${n(barX)}" y="${n(barY)}" width="${n(barW)}" height="${n(barH)}" rx="${n(barR)}"/></clipPath>`,
    `<rect x="${n(barX)}" y="${n(barY)}" width="${n(barW)}" height="${n(barH)}" rx="${n(barR)}" fill="${bg}"/>`,
    `<path d="${superellipseSvg(ix, top, icon, icon)}" fill="${app.color}"/>`,
    `<g clip-path="url(#${clipId})">`,
    `<text x="${n(titleX)}" y="${n(top + (ch - titleSize * 0.72) / 2)}" font-size="${n(titleSize)}" font-weight="600" fill="${fg}" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">${esc(app.name)}</text>`,
    `</g>`
  ].join("");
}

/** Media controls row (prev / play / next) for the Now Playing card,
 *  centered at (cx, cy) with overall glyph size s. Vector shapes keep the
 *  SVG and canvas renderers pixel-identical (no emoji-font dependency). */
function mediaControlsSvg(cx: number, cy: number, s: number, fg: string): string {
  const gap = s * 1.7;
  const h = s * 0.42;
  const prev = [
    `<rect x="${n(cx - gap - s * 0.55)}" y="${n(cy - h)}" width="${n(s * 0.16)}" height="${n(s * 0.84)}" rx="${n(s * 0.05)}" fill="${fg}"/>`,
    `<path d="M ${n(cx - gap + s * 0.42)} ${n(cy - h)} L ${n(cx - gap + s * 0.42)} ${n(cy + h)} L ${n(cx - gap - s * 0.28)} ${n(cy)} Z" fill="${fg}"/>`
  ].join("");
  const play =
    `<path d="M ${n(cx - s * 0.32)} ${n(cy - h)} L ${n(cx - s * 0.32)} ${n(cy + h)} L ${n(cx + s * 0.38)} ${n(cy)} Z" fill="${fg}"/>`;
  const next = [
    `<path d="M ${n(cx + gap - s * 0.42)} ${n(cy - h)} L ${n(cx + gap - s * 0.42)} ${n(cy + h)} L ${n(cx + gap + s * 0.28)} ${n(cy)} Z" fill="${fg}"/>`,
    `<rect x="${n(cx + gap + s * 0.39)}" y="${n(cy - h)}" width="${n(s * 0.16)}" height="${n(s * 0.84)}" rx="${n(s * 0.05)}" fill="${fg}"/>`
  ].join("");
  return prev + play + next;
}

/** Android home-screen folder tile: a rounded square with offset mini-app dots
 *  (a recognizable folder stub) plus the folder's label underneath. */
function androidFolderSvg(cx: number, cy: number, iconSize: number, color: string, label: string, labelSize: number, fg: string): string {
  const s = iconSize * 0.7;
  const r = s * 0.24;
  const x = cx - s / 2;
  const y = cy - s / 2;
  const dot = s * 0.16;
  const dx = s * 0.42;
  const parts: string[] = [];
  parts.push(`<rect x="${n(x)}" y="${n(y)}" width="${n(s)}" height="${n(s)}" rx="${n(r)}" fill="${escapeMarkup(color)}" opacity="0.92"/>`);
  // Three mini-app dots (two top, one bottom-left) suggesting a nested stack.
  parts.push(`<circle cx="${n(cx - dx)}" cy="${n(cy - dx)}" r="${n(dot)}" fill="${fg}" opacity="0.28"/>`);
  parts.push(`<circle cx="${n(cx + dx)}" cy="${n(cy - dx)}" r="${n(dot)}" fill="${fg}" opacity="0.28"/>`);
  parts.push(`<circle cx="${n(cx - dx)}" cy="${n(cy + dx)}" r="${n(dot)}" fill="${fg}" opacity="0.28"/>`);
  const labelY = cy + iconSize / 2 + labelSize * 0.55;
  parts.push(
    `<text x="${n(cx)}" y="${n(labelY)}" font-size="${n(labelSize)}" font-weight="500" fill="${fg}" font-family="${SCREEN_CHROME_FONT}" text-anchor="middle" dominant-baseline="hanging">${esc(label || "Folder")}</text>`
  );
  return parts.join("");
}

/** Canvas twin of androidFolderSvg: rounded folder tile with mini-app dots. */
function drawAndroidFolder(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  iconSize: number,
  color: string,
  label: string,
  labelSize: number,
  fg: string,
  font: string
): void {
  const s = iconSize * 0.7;
  const r = s * 0.24;
  const dot = s * 0.16;
  const dx = s * 0.42;
  roundRect(ctx, cx - s / 2, cy - s / 2, s, s, r);
  ctx.globalAlpha = 0.92;
  ctx.fillStyle = color;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = fg;
  ctx.globalAlpha = 0.28;
  ctx.beginPath();
  ctx.arc(cx - dx, cy - dx, dot, 0, Math.PI * 2);
  ctx.arc(cx + dx, cy - dx, dot, 0, Math.PI * 2);
  ctx.arc(cx - dx, cy + dx, dot, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.textAlign = "center";
  ctx.textBaseline = "hanging";
  ctx.font = `500 ${labelSize}px ${font}`;
  ctx.fillText(label || "Folder", cx, cy + iconSize / 2 + labelSize * 0.55);
}

/** Android home widget cards rendered in the reserved band above the app grid.
 *  Each widget occupies one full-width row. Clock: large time + date. Weather:
 *  city, large temperature and a condition icon. */
function androidWidgetsSvg(widgets: Array<{ type: "clock" | "weather" }>, w: number, top: number, rowH: number, h: number, fg: string): string {
  const parts: string[] = [];
  widgets.forEach((widget, i) => {
    const y = top + i * rowH;
    const pad = w * 0.02;
    const cardX = pad;
    const cardY = y + rowH * 0.08;
    const cardW = w - pad * 2;
    const cardH = rowH * 0.84;
    parts.push(`<rect x="${n(cardX)}" y="${n(cardY)}" width="${n(cardW)}" height="${n(cardH)}" rx="${n(cardH * 0.22)}" fill="rgba(255,255,255,0.92)"/>`);
    if (widget.type === "clock") {
      const timeSize = cardH * 0.5;
      const dateSize = h * 0.018;
      parts.push(
        `<text x="${n(cardX + cardH * 0.55)}" y="${n(cardY + cardH * 0.16)}" font-size="${n(timeSize)}" font-weight="600" fill="#0a0a0a" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">${esc("9:41")}</text>`,
        `<text x="${n(cardX + cardH * 0.55)}" y="${n(cardY + cardH * 0.62)}" font-size="${n(dateSize)}" font-weight="500" fill="#6b7280" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">${esc("Tuesday, Sep 2")}</text>`
      );
    } else {
      const tempSize = cardH * 0.5;
      const citySize = h * 0.018;
      parts.push(
        `<text x="${n(cardX + cardH * 0.52)}" y="${n(cardY + cardH * 0.2)}" font-size="${n(citySize)}" font-weight="500" fill="#6b7280" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">${esc("San Francisco")}</text>`,
        `<text x="${n(cardX + cardH * 0.52)}" y="${n(cardY + cardH * 0.4)}" font-size="${n(tempSize)}" font-weight="600" fill="#0a0a0a" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">${esc("72°")}</text>`
      );
    }
  });
  return parts.join("");
}

/** Canvas twin of androidWidgetsSvg: draws the widget cards. */
function drawAndroidWidgets(
  ctx: CanvasRenderingContext2D,
  widgets: Array<{ type: "clock" | "weather" }>,
  w: number,
  top: number,
  rowH: number,
  h: number,
  fg: string,
  font: string
): void {
  widgets.forEach((widget, i) => {
    const y = top + i * rowH;
    const pad = w * 0.02;
    const cardX = pad;
    const cardY = y + rowH * 0.08;
    const cardW = w - pad * 2;
    const cardH = rowH * 0.84;
    roundRect(ctx, cardX, cardY, cardW, cardH, cardH * 0.22);
    ctx.fillStyle = "rgba(255,255,255,0.92)";
    ctx.fill();
    ctx.fillStyle = "#0a0a0a";
    ctx.textAlign = "start";
    ctx.textBaseline = "hanging";
    if (widget.type === "clock") {
      const timeSize = cardH * 0.5;
      ctx.font = `600 ${timeSize}px ${font}`;
      ctx.fillText("9:41", cardX + cardH * 0.55, cardY + cardH * 0.16);
      ctx.fillStyle = "#6b7280";
      ctx.font = `500 ${h * 0.018}px ${font}`;
      ctx.fillText("Tuesday, Sep 2", cardX + cardH * 0.55, cardY + cardH * 0.62);
    } else {
      ctx.fillStyle = "#6b7280";
      ctx.font = `500 ${h * 0.018}px ${font}`;
      ctx.fillText("San Francisco", cardX + cardH * 0.52, cardY + cardH * 0.2);
      ctx.fillStyle = "#0a0a0a";
      ctx.font = `600 ${cardH * 0.5}px ${font}`;
      ctx.fillText("72°", cardX + cardH * 0.52, cardY + cardH * 0.4);
    }
  });
}

/** True when any element rendered in the top 30% of the screen (status bar,
 *  lock clock/date/icon) is visible and needs the legibility scrim above the media. */
function showsTopContent(chrome: ScreenChrome): boolean {
  return (
    chrome.showStatusBar ||
    (chrome.style === "lock" && (chrome.showClock || chrome.showDate || chrome.showLockIcon === true))
  );
}

/** Smooth-corner squircle outline (superellipse) for iOS-style icons. */
function superellipseSvg(x: number, y: number, w: number, h: number): string {
  const a = w / 2;
  const b = h / 2;
  const cx = x + a;
  const cy = y + b;
  const pts: string[] = [];
  for (let i = 0; i < SUPERELLIPSE_SAMPLES; i++) {
    const t = (i / SUPERELLIPSE_SAMPLES) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const px = cx + Math.sign(c) * Math.pow(Math.abs(c), 2 / SUPERELLIPSE_EXPONENT) * a;
    const py = cy + Math.sign(s) * Math.pow(Math.abs(s), 2 / SUPERELLIPSE_EXPONENT) * b;
    pts.push(`${n(px)} ${n(py)}`);
  }
  return `M ${pts[0]} L ${pts.slice(1).join(" L ")} Z`;
}

/** Flashlight glyph inside the lock-screen shortcut circle, centered at (cx, cy):
 *  a broad trapezoidal head over a stubby handle (reads as a torch). */
function flashlightGlyphSvg(cx: number, cy: number, g: number, fg: string): string {
  return [
    `<path d="M ${n(cx - g * 0.42)} ${n(cy - g * 0.62)} L ${n(cx + g * 0.42)} ${n(cy - g * 0.62)} L ${n(cx + g * 0.2)} ${n(cy - g * 0.2)} L ${n(cx - g * 0.2)} ${n(cy - g * 0.2)} Z" fill="${fg}"/>`,
    `<rect x="${n(cx - g * 0.15)}" y="${n(cy - g * 0.2)}" width="${n(g * 0.3)}" height="${n(g * 0.62)}" rx="${n(g * 0.1)}" fill="${fg}"/>`
  ].join("");
}

/** Camera glyph inside the lock-screen shortcut circle, centered at (cx, cy). */
function cameraGlyphSvg(cx: number, cy: number, g: number, fg: string): string {
  return [
    `<rect x="${n(cx - g * 0.16)}" y="${n(cy - g * 0.44)}" width="${n(g * 0.32)}" height="${n(g * 0.14)}" rx="${n(g * 0.05)}" fill="${fg}"/>`,
    `<rect x="${n(cx - g * 0.5)}" y="${n(cy - g * 0.32)}" width="${n(g)}" height="${n(g * 0.68)}" rx="${n(g * 0.14)}" fill="${fg}"/>`,
    `<circle cx="${n(cx)}" cy="${n(cy + g * 0.02)}" r="${n(g * 0.19)}" fill="none" stroke="${fg}" stroke-width="${n(g * 0.09)}"/>`
  ].join("");
}

/** Wallet glyph inside the lock-screen shortcut circle: a card body with a
 *  pocket slit and a clasp dot in a contrasting detail tone (a translucent
 *  button-background cutout would vanish on the light body). */
function walletGlyphSvg(cx: number, cy: number, g: number, fg: string, detail: string): string {
  const x = cx - g * 0.44;
  const y = cy - g * 0.3;
  const w = g * 0.88;
  const h = g * 0.6;
  return [
    `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" rx="${n(g * 0.12)}" fill="${fg}"/>`,
    `<rect x="${n(x)}" y="${n(cy - g * 0.04)}" width="${n(w)}" height="${n(g * 0.08)}" fill="${detail}"/>`,
    `<circle cx="${n(cx + g * 0.26)}" cy="${n(cy + g * 0.14)}" r="${n(g * 0.06)}" fill="${detail}"/>`
  ].join("");
}

/** Do-not-disturb crescent: a solid disc with an offset punch-out in the
 *  button background color, centered at (cx, cy). */
function dndGlyphSvg(cx: number, cy: number, g: number, fg: string, bg: string): string {
  return [
    `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(g * 0.3)}" fill="${fg}"/>`,
    `<circle cx="${n(cx + g * 0.13)}" cy="${n(cy - g * 0.08)}" r="${n(g * 0.25)}" fill="${bg}"/>`
  ].join("");
}

/** Padlock icon for the top of the lock screen. `top` is the shackle top;
 *  `hole` is the keyhole color (contrasting with the body). */
function padlockSvg(cx: number, top: number, s: number, fg: string, hole: string): string {
  const bodyW = s;
  const bodyH = s * 0.78;
  const bodyX = cx - bodyW / 2;
  const bodyY = top + s * 0.44;
  const r = s * 0.28;
  return [
    `<path d="M ${n(cx - r)} ${n(bodyY)} L ${n(cx - r)} ${n(bodyY - s * 0.08)} A ${n(r)} ${n(r)} 0 0 1 ${n(cx + r)} ${n(bodyY - s * 0.08)} L ${n(cx + r)} ${n(bodyY)}" fill="none" stroke="${fg}" stroke-width="${n(s * 0.15)}" stroke-linecap="round"/>`,
    `<rect x="${n(bodyX)}" y="${n(bodyY)}" width="${n(bodyW)}" height="${n(bodyH)}" rx="${n(s * 0.16)}" fill="${fg}"/>`,
    `<circle cx="${n(cx)}" cy="${n(bodyY + bodyH * 0.42)}" r="${n(s * 0.09)}" fill="${hole}"/>`
  ].join("");
}

/** Fingerprint hint for the Android lock screen (UDFPS sensor mark), centered
 *  at (cx, cy) with outer radius r: broken concentric rings + center dot. */
function fingerprintSvg(cx: number, cy: number, r: number, fg: string): string {
  const sw = r * 0.14;
  const ring = (frac: number, dash: number, rot: number): string => {
    const c = 2 * Math.PI * r * frac;
    const len = c * dash;
    return `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r * frac)}" fill="none" stroke="${fg}" stroke-width="${n(sw)}" stroke-linecap="round" stroke-dasharray="${n(len)} ${n(c - len)}" transform="rotate(${rot} ${n(cx)} ${n(cy)})"/>`;
  };
  return [
    ring(1, 0.72, -90),
    ring(0.68, 0.58, 50),
    ring(0.38, 0.45, 190),
    `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r * 0.12)}" fill="${fg}"/>`
  ].join("");
}

/** Multicolor Google "G" glyph centered at (cx, cy) with overall height g. */
function androidGoogleGlyphSvg(cx: number, cy: number, g: number): string {
  const r = g * 0.5;
  const sw = g * 0.18;
  // Blue outer ring.
  return (
    `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="none" stroke="#4285f4" stroke-width="${n(sw)}"/>` +
    // Green crossbar.
    `<path d="M ${n(cx - r * 0.5)} ${n(cy)} H ${n(cx + r * 0.36)}" stroke="#34a853" stroke-width="${n(sw * 0.9)}" stroke-linecap="round" fill="none"/>` +
    // Yellow positive hook (bottom-right).
    `<path d="M ${n(cx + r * 0.36)} ${n(cy)} A ${n(r * 0.62)} ${n(r * 0.62)} 0 0 1 ${n(cx)} ${n(cy + r * 0.62)}" stroke="#fbbc05" stroke-width="${n(sw * 0.9)}" stroke-linecap="round" fill="none"/>`
  );
}

/** One home-grid cell: app tile (Material circle or iOS squircle) with emoji
 *  and label, or a folder tile. Shared by the Android and iOS home grids. */
function homeGridCellSvg(
  app: { label: string; color: string; emoji?: string } | null,
  folder: { label: string; color: string } | null,
  cx: number,
  cy: number,
  geom: AndroidGridGeom,
  fg: string,
  squircle: boolean
): string {
  if (folder) {
    return androidFolderSvg(cx, cy, geom.iconSize, folder.color, folder.label, geom.labelSize, fg);
  }
  const a = app!;
  const tile = squircle
    ? `<path d="${superellipseSvg(cx - geom.iconSize / 2, cy - geom.iconSize / 2, geom.iconSize, geom.iconSize)}" fill="${escapeMarkup(a.color)}"/>`
    : `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(geom.iconSize / 2)}" fill="${escapeMarkup(a.color)}"/>`;
  const emoji = a.emoji
    ? `<text x="${n(cx)}" y="${n(cy - geom.iconSize * 0.12)}" font-size="${n(geom.iconSize * 0.78)}" fill="#ffffff" font-family="${SCREEN_CHROME_EMOJI_FONT}" text-anchor="middle" dominant-baseline="hanging">${escapeMarkup(a.emoji)}</text>`
    : "";
  const labelY = geom.labelY(cy);
  return (
    tile +
    emoji +
    `<text x="${n(cx)}" y="${n(labelY)}" font-size="${n(geom.labelSize)}" font-weight="500" fill="${fg}" font-family="${SCREEN_CHROME_FONT}" text-anchor="middle" dominant-baseline="hanging">${esc(a.label || "App")}</text>`
  );
}

/** Pixel-style At a Glance bar: transparent date/weather rows above the app
 *  grid (no cards, like the real launcher). One row per widget. */
function androidGlanceSvg(
  widgets: Array<{ type: "clock" | "weather" }>,
  w: number,
  top: number,
  rowH: number,
  h: number,
  fg: string,
  fgDim: string
): string {
  const parts: string[] = [];
  const x = w * 0.07;
  widgets.slice(0, 2).forEach((widget, i) => {
    const y = top + i * rowH;
    if (widget.type === "clock") {
      parts.push(
        `<text x="${n(x)}" y="${n(y + rowH * 0.08)}" font-size="${n(rowH * 0.42)}" font-weight="600" fill="${fg}" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">9:41</text>`,
        `<text x="${n(x)}" y="${n(y + rowH * 0.56)}" font-size="${n(h * 0.018)}" font-weight="500" fill="${fgDim}" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">Tuesday, Sep 2</text>`
      );
    } else {
      parts.push(
        `<text x="${n(x)}" y="${n(y + rowH * 0.08)}" font-size="${n(h * 0.018)}" font-weight="500" fill="${fgDim}" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">San Francisco</text>`,
        `<text x="${n(x)}" y="${n(y + rowH * 0.34)}" font-size="${n(rowH * 0.42)}" font-weight="600" fill="${fg}" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">72°</text>`
      );
    }
  });
  return parts.join("");
}

/** Microphone glyph at the right end of the Google search pill. */
function searchMicSvg(cx: number, cy: number, m: number): string {
  const c = "#5f6368";
  return [
    `<rect x="${n(cx - m * 0.09)}" y="${n(cy - m * 0.21)}" width="${n(m * 0.18)}" height="${n(m * 0.3)}" rx="${n(m * 0.09)}" fill="${c}"/>`,
    `<path d="M ${n(cx - m * 0.14)} ${n(cy - m * 0.02)} A ${n(m * 0.14)} ${n(m * 0.14)} 0 0 0 ${n(cx + m * 0.14)} ${n(cy - m * 0.02)}" fill="none" stroke="${c}" stroke-width="${n(m * 0.045)}" stroke-linecap="round"/>`,
    `<path d="M ${n(cx)} ${n(cy + m * 0.12)} L ${n(cx)} ${n(cy + m * 0.2)} M ${n(cx - m * 0.06)} ${n(cy + m * 0.2)} L ${n(cx + m * 0.06)} ${n(cy + m * 0.2)}" stroke="${c}" stroke-width="${n(m * 0.045)}" stroke-linecap="round" fill="none"/>`
  ].join("");
}

/** Lens glyph: ringed lens with a handle, right of the mic. */
function searchLensSvg(cx: number, cy: number, m: number): string {
  const c = "#5f6368";
  const r = m * 0.13;
  return [
    `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="none" stroke="${c}" stroke-width="${n(m * 0.05)}"/>`,
    `<path d="M ${n(cx + r * 0.7)} ${n(cy + r * 0.7)} L ${n(cx + r * 1.5)} ${n(cy + r * 1.5)}" stroke="${c}" stroke-width="${n(m * 0.05)}" stroke-linecap="round"/>`
  ].join("");
}

/** SVG inner markup (elements only, no <svg> wrapper) for the screen chrome.
 *  `uid` disambiguates gradient ids when the chrome appears multiple times.
 *  `frame` drives the per-device geometry (island, status bar metrics, dock). */
export function screenChromeElements(chrome: ScreenChrome, w: number, h: number, uid = "sc", frame?: MockupFrame): string {
  const { under, over } = screenChromeParts(chrome, w, h, uid, frame);
  return under.join("") + over.join("");
}

/** Under-subject lock layer for the depth effect: wallpaper dim, top scrim,
 *  lock clock/date and widgets. Painted below the subject cutout. */
export function screenClockElements(chrome: ScreenChrome, w: number, h: number, uid = "sc", frame?: MockupFrame): string {
  return screenChromeParts(chrome, w, h, uid, frame).under.join("");
}

/** Over-subject lock layer for the depth effect: shortcuts, docks, status
 *  bar, lock icon, notifications, player, hint and indicator. Painted above
 *  the subject cutout. */
export function screenOverlayElements(chrome: ScreenChrome, w: number, h: number, uid = "sc", frame?: MockupFrame): string {
  return screenChromeParts(chrome, w, h, uid, frame).over.join("");
}

/** Splits the chrome into the under/over subject layers (see above). The
 *  concatenation is byte-identical to the legacy single-blob output; only
 *  the grouping changed, and the groups never overlap. */
function screenChromeParts(
  chrome: ScreenChrome,
  w: number,
  h: number,
  uid = "sc",
  frame?: MockupFrame
): { under: string[]; over: string[] } {
  const { fg, fgDim, topFrom, dockBg, indicator, circleBg, circleRing } = chromePalette(chrome);
  const spec = getChromeSpec(frame);
  const os = chrome.os ?? "ios";
  // Effective overrides: a per-chrome color beats the theme-derived default.
  const clockColor = chrome.clockColor ?? fg;
  const clockDim = chrome.clockColor ?? fgDim;
  const dockBackground = chrome.dockBackground ?? dockBg;
  const dockColors = chrome.dockColors?.length ? chrome.dockColors : SCREEN_CHROME_DOCK_COLORS;
  // Lock clock geometry: per-chrome factors override the frame's defaults.
  const clockSizeFactor = chrome.clockSizeFactor ?? spec.clockSizeFactor;
  const clockYFactor = chrome.clockYFactor ?? spec.clockYFactor;
  // Modern lock-screen resolvers (all default to the legacy look when unset).
  const clockWeight = lockClockWeight(chrome);
  const clockFamily = lockClockFontFamily(chrome.clockFont);
  const clockLayout = lockClockLayout(chrome);
  const notifStyle = lockNotificationStyle(chrome);
  const widgets = lockWidgetList(chrome);
  const showWidgets = showsLockWidgets(chrome, os);
  const showNowPlaying = showsNowPlaying(chrome, os);
  const showLockIcon = chrome.style === "lock" && os !== "desktop" && chrome.showLockIcon === true;
  const showHint = chrome.style === "lock" && os !== "desktop" && chrome.showLockHint === true;
  const hole = chrome.theme === "dark" ? "rgba(0,0,0,0.6)" : "rgba(255,255,255,0.85)";
  // Translucent lock surfaces follow the Liquid Glass slider; identical to
  // the legacy fills when the slider is unset.
  const notifBg = lockSurfaceBg(chrome);
  // iOS anchors the lock bottom block (notifications, player) at the screen
  // bottom like the real lock screen; Android keeps the top-anchored flow.
  const bottomAnchored = chrome.style === "lock" && os === "ios";
  // Corner shortcut geometry (fixed bottom row); the bottom-anchored block
  // stacks above it.
  const shotD = w * 0.13;
  const shotCy = h - shotD / 2 - h * 0.055;
  const shotTop = shotCy - shotD / 2;
  const shortcutsOn = lockShortcutsVisible(chrome, os, spec);
  // Paint groups for the depth-effect sandwich (under/over the subject).
  const under: string[] = [];
  const over: string[] = [];

  // Wallpaper dim behind the lock chrome (modern-OS legibility scrim).
  const dim = chrome.style === "lock" && os !== "desktop" ? lockDimAlpha(chrome) : 0;
  if (dim > 0) {
    under.push(`<rect x="0" y="0" width="${n(w)}" height="${n(h)}" fill="#000000" opacity="${Math.round(dim * 100) / 100}"/>`);
  }

  if (showsTopContent(chrome)) {
    under.push(
      `<defs><linearGradient id="${uid}-top" x1="0" y1="0" x2="0" y2="1">` +
        `<stop offset="0" stop-color="${topFrom}"/><stop offset="1" stop-color="rgba(0,0,0,0)"/>` +
        `</linearGradient></defs>`,
      `<rect x="0" y="0" width="${n(w)}" height="${n(h * 0.3)}" fill="url(#${uid}-top)"/>`
    );
  }

  // Bottom legibility scrim for the bottom-anchored iOS lock block.
  const showsBottomContent = bottomAnchored && (chrome.showNotifications === true || showNowPlaying);
  if (showsBottomContent) {
    over.push(
      `<defs><linearGradient id="${uid}-bottom" x1="0" y1="0" x2="0" y2="1">` +
        `<stop offset="0" stop-color="rgba(0,0,0,0)"/><stop offset="1" stop-color="${topFrom}"/>` +
        `</linearGradient></defs>`,
      `<rect x="0" y="${n(h * 0.6)}" width="${n(w)}" height="${n(h * 0.4)}" fill="url(#${uid}-bottom)"/>`
    );
  }

  if (shortcutsOn) {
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
      over.push(
        `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(d / 2)}" fill="${circleBg}" stroke="${circleRing}" stroke-width="${n(h * 0.0012)}"/>`,
        kind === "flashlight"
          ? flashlightGlyphSvg(cx, cy, g, fg)
          : kind === "camera"
            ? cameraGlyphSvg(cx, cy, g, fg)
            : kind === "wallet"
              ? walletGlyphSvg(cx, cy, g, fg, walletDetail)
              : dndGlyphSvg(cx, cy, g, fg, circleBg)
      );
    }
  }

  if (chrome.style === "home" && chrome.showDock && isAndroidHome(chrome)) {
    // Android home screen: Google search bar + 4×5 app grid + dock over the
    // media wallpaper. Only the status-bar scrim is drawn above the search bar.
    const statusH = h * (spec.statusBarTimeY + spec.statusBarFontSize * 1.2);
    // Google search pill: a white rounded bar with the multicolor "G".
    const barW = w * 0.86;
    const barH = h * 0.05;
    const barX = (w - barW) / 2;
    const barY = statusH + h * 0.018;
    over.push(`<rect x="${n(barX)}" y="${n(barY)}" width="${n(barW)}" height="${n(barH)}" rx="${n(barH / 2)}" fill="rgba(255,255,255,0.94)"/>`);
    const gY = barY + barH / 2;
    const gScale = barH * 0.5;
    over.push(androidGoogleGlyphSvg((barX + barH * 0.8), gY, gScale));
    over.push(
      `<text x="${n(barX + barH * 1.7)}" y="${n(barY + barH * 0.36)}" font-size="${n(barH * 0.42)}" font-weight="400" fill="#9aa0a6" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">${esc("Search")}</text>`
    );
    // Microphone + Lens actions at the right end of the pill.
    over.push(searchMicSvg(barX + barW - barH * 1.18, gY, barH));
    over.push(searchLensSvg(barX + barW - barH * 0.62, gY, barH));

    // App grid: circular Material icons with labels (column/row counts are
    // user-configurable).
    const widgetRows = Math.min(chrome.widgets?.length ?? 0, 2);
    const grid = androidGridGeom(w, h, barY, barH, spec.dock.height, spec.dock.bottomOffset, chrome.gridCols ?? 4, chrome.gridRows ?? 5, widgetRows);
    // At a Glance bar above the app grid (transparent, like the launcher).
    if (widgetRows > 0) {
      const widgetTop = barY + barH + h * 0.03;
      const widgets = (chrome.widgets ?? []).slice(0, 2);
      over.push(androidGlanceSvg(widgets, w, widgetTop, grid.widgetRowHeight, h, fg, fgDim));
    }
    if (grid.fits) {
      const folders = chrome.folders ?? [];
      const cellCount = grid.cols * grid.rows;
      const folderCount = Math.min(folders.length, cellCount);
      const apps = androidGridApps(chrome).slice(0, cellCount - folderCount);
      const totalCells = apps.length + folderCount;
      for (let i = 0; i < totalCells; i++) {
        const { cx, cy } = grid.center(i);
        if (i < apps.length) {
          over.push(homeGridCellSvg(apps[i]!, null, cx, cy, grid, fg, false));
        } else {
          over.push(homeGridCellSvg(null, folders[i - apps.length]!, cx, cy, grid, fg, false));
        }
      }
    }

    // Android dock: a subtle translucent pill with 4 circular icons.
    const dockW = w * 0.9;
    const dockIcons = 4;
    const dockHPx = h * spec.dock.height;
    const dockX = (w - dockW) / 2;
    const dockY = h - dockHPx - h * spec.dock.bottomOffset;
    const dockBar = dockHPx * 0.9;
    const dockBarY = dockY + (dockHPx - dockBar) / 2;
    over.push(`<rect x="${n(dockX)}" y="${n(dockBarY)}" width="${n(dockW)}" height="${n(dockBar)}" rx="${n(dockBar / 2)}" fill="${dockBackground}"/>`);
    const dsize = dockHPx * 0.72;
    const dgap = (dockW - dsize * dockIcons) / (dockIcons + 1);
    const diconY = dockBarY + (dockBar - dsize) / 2;
    const aCustomIcons = chrome.dockIcons?.length ? chrome.dockIcons : null;
    ANDROID_DOCK_COLORS.forEach((color, i) => {
      const diconX = dockX + dgap + i * (dsize + dgap);
      const tile = aCustomIcons?.[i];
      over.push(
        tile
          ? `<circle cx="${n(diconX + dsize / 2)}" cy="${n(diconY + dsize / 2)}" r="${n(dsize / 2)}" fill="${escapeMarkup(tile.color)}"/>` +
            (tile.emoji
              ? `<text x="${n(diconX + dsize / 2)}" y="${n(diconY + dsize * 0.12)}" font-size="${n(dsize * 0.72)}" fill="#ffffff" font-family="${SCREEN_CHROME_EMOJI_FONT}" text-anchor="middle" dominant-baseline="hanging">${escapeMarkup(tile.emoji)}</text>`
              : "")
          : `<circle cx="${n(diconX + dsize / 2)}" cy="${n(diconY + dsize / 2)}" r="${n(dsize / 2)}" fill="${color}"/>`
      );
    });
  } else if (chrome.style === "home" && chrome.showDock && os !== "desktop" && !isAndroidHome(chrome)) {
    // iOS home screen: widget band + app grid with squircle tiles, page dots
    // and dock over the media wallpaper (no dock labels, like the real OS).
    const statusH = h * (spec.statusBarTimeY + spec.statusBarFontSize * 1.2);
    // Home widgets in the reserved band above the app grid.
    const widgetRows = Math.min(chrome.widgets?.length ?? 0, 2);
    const grid = androidGridGeom(w, h, statusH, 0, spec.dock.height, spec.dock.bottomOffset, chrome.gridCols ?? 4, chrome.gridRows ?? 5, widgetRows);
    if (widgetRows > 0) {
      const widgetTop = statusH + h * 0.03;
      const widgets = (chrome.widgets ?? []).slice(0, 2);
      over.push(androidWidgetsSvg(widgets, w, widgetTop, grid.widgetRowHeight, h, fg));
    }
    if (grid.fits) {
      const folders = chrome.folders ?? [];
      const cellCount = grid.cols * grid.rows;
      const folderCount = Math.min(folders.length, cellCount);
      const apps = androidGridApps(chrome).slice(0, cellCount - folderCount);
      const totalCells = apps.length + folderCount;
      for (let i = 0; i < totalCells; i++) {
        const { cx, cy } = grid.center(i);
        if (i < apps.length) {
          over.push(homeGridCellSvg(apps[i]!, null, cx, cy, grid, fg, true));
        } else {
          over.push(homeGridCellSvg(null, folders[i - apps.length]!, cx, cy, grid, fg, true));
        }
      }
    }

    // Page dots above the dock (always on the iOS home screen).
    const dockHPx = h * spec.dock.height;
    const dockTop = h - dockHPx - h * spec.dock.bottomOffset;
    const dotR = h * 0.0045;
    const dotPitch = dotR * 2 + w * 0.02;
    const dotsY = dockTop - h * 0.02;
    [-1, 0, 1].forEach((k, idx) => {
      over.push(`<circle cx="${n(w / 2 + k * dotPitch)}" cy="${n(dotsY)}" r="${n(dotR)}" fill="${fg}" opacity="${idx === 1 ? 1 : 0.4}"/>`);
    });

    // iOS dock: rounded rect with colored app icons (no labels, like the OS).
    const dockW = w * 0.94;
    const dockH = dockHPx;
    const dockX = (w - dockW) / 2;
    const dockY = dockTop;
    over.push(`<rect x="${n(dockX)}" y="${n(dockY)}" width="${n(dockW)}" height="${n(dockH)}" rx="${n(dockH * 0.4)}" fill="${dockBackground}"/>`);
    const size = w * spec.dock.iconSize;
    const gap = (dockW - size * 4) / 5;
    const iconY = dockY + (dockH - size) / 2;
    const customIcons = chrome.dockIcons?.length ? chrome.dockIcons : null;
    dockColors.forEach((color, i) => {
      const iconX = dockX + gap + i * (size + gap);
      const tile = customIcons?.[i];
      if (tile) {
        // Custom launcher tile: colored squircle + optional emoji glyph.
        over.push(`<path d="${superellipseSvg(iconX, iconY, size, size)}" fill="${escapeMarkup(tile.color)}"/>`);
        if (tile.emoji) {
          over.push(
            `<text x="${n(iconX + size / 2)}" y="${n(iconY + size * 0.15)}" font-size="${n(size * 0.72)}" fill="#ffffff" font-family="${SCREEN_CHROME_EMOJI_FONT}" text-anchor="middle" dominant-baseline="hanging">${escapeMarkup(tile.emoji)}</text>`
          );
        }
      } else {
        over.push(`<path d="${superellipseSvg(iconX, iconY, size, size)}" fill="${color}"/>`);
      }
    });
  }

  if (chrome.showStatusBar) {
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
      over.push(
        `<clipPath id="${timeClip}"><rect x="0" y="0" width="${n(w * 0.4)}" height="${n(h * 0.1)}"/></clipPath>`,
        `<g clip-path="url(#${timeClip})">`,
        `<text x="${n(textX)}" y="${n(textTop)}" font-size="${n(timeSize)}" font-weight="600" fill="${fg}" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">${esc(chrome.time)}</text>`,
        `</g>`
      );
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
    over.push(
      `<rect x="${n(bx)}" y="${n(by)}" width="${n(bw)}" height="${n(bh)}" rx="${n(bh / 2.5)}" fill="none" stroke="${batteryFg}" stroke-width="${n(1.3 * px)}"/>`,
      `<rect x="${n(bx + bw + 1.5 * px)}" y="${n(cy - h * 0.0036)}" width="${n(h * 0.002)}" height="${n(h * 0.0072)}" rx="${n(h * 0.001)}" fill="${batteryFg}"/>`,
      `<rect x="${n(bx + 2 * px)}" y="${n(by + 2 * px)}" width="${n((bw - 4 * px) * (batteryLevel / 100))}" height="${n(bh - 4 * px)}" rx="${n((bh - 4 * px) / 2.5)}" fill="${batteryFg}"/>`
    );
    if (chrome.showBatteryPercentage === true) {
      const pctSize = bh * 0.66;
      // The charging bolt occupies the left slot, so the number shifts right.
      const pctX = chrome.batteryCharging === true ? bx + bw * 0.64 : bx + bw / 2;
      over.push(
        `<text x="${n(pctX)}" y="${n(by + (bh - pctSize * 0.72) / 2)}" font-size="${n(pctSize)}" font-weight="700" fill="#ffffff" style="mix-blend-mode:difference" font-family="${SCREEN_CHROME_FONT}" text-anchor="middle" dominant-baseline="hanging">${batteryLevel}</text>`
      );
    }
    if (chrome.batteryCharging === true) {
      // Lightning bolt inside the battery body (charging glyph).
      const bs = bh;
      const bcx = bx + bw * 0.28;
      over.push(
        `<path d="M ${n(bcx + bs * 0.12)} ${n(cy - bs * 0.36)} L ${n(bcx - bs * 0.16)} ${n(cy + bs * 0.03)} L ${n(bcx - bs * 0.02)} ${n(cy + bs * 0.03)} L ${n(bcx - bs * 0.12)} ${n(cy + bs * 0.36)} L ${n(bcx + bs * 0.16)} ${n(cy - bs * 0.05)} L ${n(bcx + bs * 0.02)} ${n(cy - bs * 0.05)} Z" fill="#ffffff"/>`
      );
    }

    // Wi-Fi fan: three ~90° arcs opening upward from a vertex dot,
    // bottom-aligned with the battery like the real status bar row.
    const wx = bx - w * 0.046;
    const wy = by + bh;
    const radii = [w * 0.0272, w * 0.0187, w * 0.0103];
    const sw = Math.max(1.1, w * 0.0042);
    if (os === "android") {
      // Android (Material-style) Wi-Fi: solid 90° arcs (steady-state Pixel
      // fan — dotted would read as "connecting"), with a smaller vertex dot.
      const k = Math.SQRT1_2;
      for (const r of radii) {
        over.push(
          `<path d="M ${n(wx - r * k)} ${n(wy - r * k)} A ${n(r)} ${n(r)} 0 0 1 ${n(wx + r * k)} ${n(wy - r * k)}" fill="none" stroke="${fg}" stroke-width="${n(sw)}" stroke-linecap="round"/>`
        );
      }
      over.push(`<circle cx="${n(wx)}" cy="${n(wy - sw * 0.1)}" r="${n(sw * 0.6)}" fill="${fg}"/>`);
    } else {
      // iOS: solid arcs with a clear vertex dot.
      const k = Math.SQRT1_2;
      for (const r of radii) {
        over.push(
          `<path d="M ${n(wx - r * k)} ${n(wy - r * k)} A ${n(r)} ${n(r)} 0 0 1 ${n(wx + r * k)} ${n(wy - r * k)}" fill="none" stroke="${fg}" stroke-width="${n(sw)}" stroke-linecap="round"/>`
        );
      }
      over.push(`<circle cx="${n(wx)}" cy="${n(wy - sw * 0.2)}" r="${n(sw * 0.75)}" fill="${fg}"/>`);
    }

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
      over.push(
        `<path d="M ${n(sx)} ${n(glyphBottom)} L ${n(sx + triW)} ${n(glyphBottom)} L ${n(sx + triW)} ${n(glyphBottom - triH)} Z" fill="${fg}"/>`
      );
    } else {
      // iOS 4-bar signal, tallest bar kept below the battery height.
      const barScale = [0.22, 0.28, 0.38, 0.48];
      barScale.forEach((scale, i) => {
        const bhBar = glyphH * scale;
        const barX = sx + i * barGap;
        over.push(`<rect x="${n(barX)}" y="${n(glyphBottom - bhBar)}" width="${n(barW)}" height="${n(bhBar)}" rx="${n(barW / 2)}" fill="${fg}"/>`);
      });
    }
  }

  // Lock-screen clock/date geometry, computed for both the clock block and the
  // stack underneath it (widgets → notifications → Now Playing).
  let clockSize = 0;
  let clockY = 0;
  let dateY = 0;
  let dateSize = 0;
  let compactSize = 0;
  let compactY = 0;
  // Android expressive clock: substantially larger, with the date + weather
  // line below it (Pixel style). iOS keeps the date above the clock.
  const androidLock = chrome.style === "lock" && os === "android" && clockLayout === "large";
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

  if (chrome.style === "lock" && os !== "desktop" && (chrome.showClock || chrome.showDate)) {
    if (clockLayout === "compact") {
      const bits: string[] = [];
      if (chrome.showDate) bits.push(chrome.date);
      if (chrome.showClock) bits.push(chrome.time);
      if (bits.length > 0) {
        under.push(
          `<text x="${n(w / 2)}" y="${n(compactY)}" font-size="${n(compactSize)}" font-weight="${chrome.clockWeight ?? 600}" fill="${clockColor}" font-family="${clockFamily}" text-anchor="middle" dominant-baseline="hanging">${esc(bits.join("   "))}</text>`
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
        under.push(
          `<text x="${n(w / 2)}" y="${n(dateY)}" font-size="${n(dateSize)}" font-weight="600" fill="${clockDim}" font-family="${clockFamily}" text-anchor="middle" dominant-baseline="hanging">${esc(dateText)}</text>`
        );
      }
      if (chrome.showClock) {
        under.push(
          `<text x="${n(w / 2)}" y="${n(clockY)}" font-size="${n(clockSize)}" font-weight="${clockWeight}" fill="${clockColor}" font-family="${clockFamily}" text-anchor="middle" dominant-baseline="hanging">${esc(chrome.time)}</text>`
        );
      }
    }
  }

  // Bottom edge of the clock block; widgets/notifications/Now Playing stack below it.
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

  // Lock-state mark: padlock at the top on iOS, fingerprint sensor hint in
  // the bottom row on Android (like the Pixel UDFPS mark).
  if (showLockIcon) {
    if (os === "android") {
      over.push(fingerprintSvg(w / 2, shotCy, w * 0.055, fg));
    } else {
      const statusH = h * (spec.statusBarTimeY + spec.statusBarFontSize * 1.2);
      over.push(padlockSvg(w / 2, statusH + h * 0.008, h * 0.022, fg, hole));
    }
  }

  // Lock-screen widgets row under the clock: compact inline tiles on iOS,
  // At a Glance pills on Android.
  let widgetsBottom = 0;
  if (showWidgets) {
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
      under.push(`<rect x="${n(px)}" y="${n(widgetsTop)}" width="${n(pillW)}" height="${n(pillH)}" rx="${n(pillRx)}" fill="${notifBg}"/>`);
      under.push(
        `<text x="${n(px + pillW / 2)}" y="${n(widgetsTop + pillH * 0.24)}" font-size="${n(labelSize)}" font-weight="600" fill="${fg}" font-family="${SCREEN_CHROME_FONT}" text-anchor="middle" dominant-baseline="hanging">${esc(`${content.emoji} ${content.label}`)}</text>`
      );
      px += pillW + gapW;
    }
    widgetsBottom = widgetsTop + pillH;
  }

  // Notification block edges; on iOS the block is bottom-anchored (above the
  // shortcuts/indicator) like the real lock screen, and the Now Playing card
  // sits above it. Android keeps the top-anchored flow under the clock.
  let notifBottom = 0;
  let notifTop = 0;
  if (chrome.style === "lock" && os !== "desktop" && chrome.showNotifications === true) {
    const apps = notificationApps(chrome);
    // Bottom edge for the iOS-anchored block.
    let stackBottom = 0;
    if (bottomAnchored) {
      const lowEdge = shortcutsOn
        ? shotTop
        : spec.homeIndicator
          ? h - h * spec.homeIndicator.height - h * spec.homeIndicator.bottomOffset
          : h;
      stackBottom = lowEdge - h * 0.02;
    }
    if (notifStyle === "icons") {
      // Compact view: a row of app dots (bottom-anchored on iOS).
      const r = h * 0.016;
      const gapI = w * 0.03;
      const totalW = apps.length * r * 2 + (apps.length - 1) * gapI;
      let ix = (w - totalW) / 2 + r;
      let cyI: number;
      if (bottomAnchored) {
        cyI = stackBottom - r;
      } else {
        const anchor = widgetsBottom || clockBottom;
        const cardTop = anchor ? anchor + h * 0.02 : h * 0.32;
        cyI = cardTop + r + h * 0.008;
      }
      for (const app of apps) {
        over.push(`<circle cx="${n(ix)}" cy="${n(cyI)}" r="${n(r)}" fill="${app.color}"/>`);
        ix += r * 2 + gapI;
      }
      notifTop = cyI - r;
      notifBottom = bottomAnchored ? stackBottom : cyI + r;
    } else if (notifStyle === "count") {
      // iOS Display As → Count: an "N Notifications" capsule (bottom-anchored
      // on iOS, below the clock otherwise).
      const pillH = h * 0.045;
      const pillW = w * 0.4;
      const pillX = (w - pillW) / 2;
      let pillTop: number;
      if (bottomAnchored) {
        pillTop = stackBottom - pillH;
      } else {
        const anchor = widgetsBottom || clockBottom;
        pillTop = anchor ? anchor + h * 0.02 : h * 0.32;
      }
      const label = `${apps.length} Notification${apps.length === 1 ? "" : "s"}`;
      const labelSize = h * 0.018;
      over.push(`<rect x="${n(pillX)}" y="${n(pillTop)}" width="${n(pillW)}" height="${n(pillH)}" rx="${n(pillH / 2)}" fill="${notifBg}"/>`);
      over.push(
        `<text x="${n(w / 2)}" y="${n(pillTop + (pillH - labelSize * 0.72) / 2)}" font-size="${n(labelSize)}" font-weight="600" fill="${fg}" font-family="${SCREEN_CHROME_FONT}" text-anchor="middle" dominant-baseline="hanging">${esc(label)}</text>`
      );
      notifTop = pillTop;
      notifBottom = bottomAnchored ? stackBottom : pillTop + pillH;
    } else if (notifStyle === "stack" && bottomAnchored) {
      // Real iOS stack: front full card on top, slim header bars peeking
      // below it (newest on top, like Display As → Stack).
      const cardW = w * 0.9;
      const cardH = h * 0.09;
      const cardX = (w - cardW) / 2;
      const cardR = h * 0.015;
      if (apps.length === 1) {
          const top = stackBottom - cardH;
          over.push(notificationCardSvg(apps[0]!, cardX, top, cardW, cardH, cardR, notifBg, fg, fgDim, false, cardClipId(uid, cardX, top, cardW, cardH)));
          notifTop = top;
          notifBottom = stackBottom;
        } else {
          const barH = cardH * 0.55;
          const overlap = cardH * 0.2;
          const pitch = cardH * 0.32;
          const totalH = cardH - overlap + (apps.length - 2) * pitch + barH;
          const frontTop = stackBottom - totalH;
          for (let k = apps.length - 1; k >= 1; k--) {
            const barTop = frontTop + cardH - overlap + (k - 1) * pitch;
            over.push(notificationBarSvg(apps[k]!, cardX, barTop, cardW, barH, cardR, lockStackCardBg(chrome, k), fg, cardClipId(uid, cardX, barTop, cardW, barH)));
          }
          over.push(notificationCardSvg(apps[0]!, cardX, frontTop, cardW, cardH, cardR, notifBg, fg, fgDim, false, cardClipId(uid, cardX, frontTop, cardW, cardH)));
          notifTop = frontTop;
          notifBottom = stackBottom;
        }
    } else if (notifStyle === "stack") {
      // Android/top-flow stack: overlapped deck fanning upward.
      const anchor = widgetsBottom || clockBottom;
      const cardTop = anchor ? anchor + h * 0.02 : h * 0.32;
      const cardW = w * 0.9;
      const cardH = h * 0.09;
      const cardX = (w - cardW) / 2;
      const cardR = h * 0.015;
      const step = cardH * 0.3;
      const frontTop = cardTop + (apps.length - 1) * step;
      for (let k = apps.length - 1; k >= 0; k--) {
        const app = apps[k]!;
        const bg = k === 0 ? notifBg : lockStackCardBg(chrome, k);
        const cyTop = frontTop - k * step;
        over.push(notificationCardSvg(app, cardX, cyTop, cardW, cardH, cardR, bg, fg, fgDim, k !== 0, cardClipId(uid, cardX, cyTop, cardW, cardH)));
      }
      notifTop = cardTop;
      notifBottom = frontTop + cardH;
    } else {
      // Full notification cards: a bottom-anchored list on iOS, stacked
      // under the clock otherwise.
      const cardW = w * 0.9;
      const cardH = h * 0.09;
      const cardX = (w - cardW) / 2;
      const cardR = h * 0.015;
      const gap = h * 0.018;
      let top: number;
      if (bottomAnchored) {
        top = stackBottom - (apps.length * (cardH + gap) - gap);
      } else {
        const anchor = widgetsBottom || clockBottom;
        top = anchor ? anchor + h * 0.02 : h * 0.32;
      }
      apps.forEach((app, i) => {
        const cyTop = top + i * (cardH + gap);
        over.push(notificationCardSvg(app, cardX, cyTop, cardW, cardH, cardR, notifBg, fg, fgDim, false, cardClipId(uid, cardX, cyTop, cardW, cardH)));
      });
      notifTop = top;
      notifBottom = bottomAnchored ? stackBottom : top + apps.length * (cardH + gap) - gap;
    }
  }

  // Now Playing card: above the notifications on iOS (like the real player),
  // below them on Android.
  if (showNowPlaying) {
    const npH = h * 0.125;
    const npW = w * 0.9;
    const npX = (w - npW) / 2;
    const npR = h * 0.016;
    let npTop: number;
    if (bottomAnchored && notifBottom) {
      // Never overlap the clock/widgets above: in over-constrained scenes
      // (huge clock + full bottom block) the player yields downward instead.
      npTop = Math.max(notifTop - h * 0.015 - npH, (widgetsBottom || clockBottom) + h * 0.015);
    } else {
      const anchor = notifBottom || widgetsBottom || clockBottom;
      npTop = anchor ? anchor + h * 0.015 : h * 0.32;
    }
    const np = lockNowPlaying(chrome);
    const template = lockActivityTemplate(chrome);
    const isMusic = template === "music";
    const progress = lockActivityProgress(chrome);
    const meta = lockActivityMeta(chrome);
    const npClip = cardClipId(uid, npX, npTop, npW, npH);
    over.push(`<clipPath id="${npClip}"><rect x="${n(npX)}" y="${n(npTop)}" width="${n(npW)}" height="${n(npH)}" rx="${n(npR)}"/></clipPath>`);
    over.push(`<rect x="${n(npX)}" y="${n(npTop)}" width="${n(npW)}" height="${n(npH)}" rx="${n(npR)}" fill="${notifBg}"/>`);
    const artS = npH * 0.46;
    const artX = npX + npH * 0.15;
    const artY = npTop + (npH - artS) / 2;
    over.push(`<rect x="${n(artX)}" y="${n(artY)}" width="${n(artS)}" height="${n(artS)}" rx="${n(artS * 0.24)}" fill="${escapeMarkup(np.artColor)}"/>`);
    const glyphSize = artS * 0.52;
    over.push(
      `<text x="${n(artX + artS / 2)}" y="${n(artY + artS * 0.24)}" font-size="${n(glyphSize)}" font-weight="600" fill="#ffffff" font-family="${SCREEN_CHROME_FONT}" text-anchor="middle" dominant-baseline="hanging">${escapeMarkup(lockActivityArt(template))}</text>`
    );
    const titleX = artX + artS + npH * 0.13;
    const trackX = titleX;
    const trackW = npX + npW - titleX - npH * 0.15;
    const trackH = Math.max(2, h * 0.0045);
    over.push(`<g clip-path="url(#${npClip})">`);
    if (isMusic) {
      over.push(
        `<text x="${n(titleX)}" y="${n(npTop + npH * 0.09)}" font-size="${n(npH * 0.14)}" font-weight="600" fill="${fg}" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">${esc(np.title)}</text>`,
        `<text x="${n(titleX)}" y="${n(npTop + npH * 0.27)}" font-size="${n(npH * 0.11)}" font-weight="400" fill="${fgDim}" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">${esc(np.artist)}</text>`
      );
      const trackY = npTop + npH * 0.47;
      over.push(`<rect x="${n(trackX)}" y="${n(trackY)}" width="${n(trackW)}" height="${n(trackH)}" rx="${n(trackH / 2)}" fill="${fg}" opacity="0.25"/>`);
      over.push(`<rect x="${n(trackX)}" y="${n(trackY)}" width="${n(trackW * progress)}" height="${n(trackH)}" rx="${n(trackH / 2)}" fill="${fg}"/>`);
      const timeY = npTop + npH * 0.545;
      const timeSize = npH * 0.085;
      over.push(
        `<text x="${n(trackX)}" y="${n(timeY)}" font-size="${n(timeSize)}" font-weight="500" fill="${fgDim}" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">1:12</text>`,
        `<text x="${n(trackX + trackW)}" y="${n(timeY)}" font-size="${n(timeSize)}" font-weight="500" fill="${fgDim}" font-family="${SCREEN_CHROME_FONT}" text-anchor="end" dominant-baseline="hanging">-2:47</text>`,
        `</g>`
      );
      const cs = npH * 0.105;
      over.push(mediaControlsSvg(titleX + trackW / 2, npTop + npH * 0.8, cs, fg));
    } else {
      // Live Activity: title + trailing details, artist, progress bar.
      over.push(
        `<text x="${n(titleX)}" y="${n(npTop + npH * 0.16)}" font-size="${n(npH * 0.15)}" font-weight="600" fill="${fg}" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">${esc(np.title)}</text>`
      );
      if (meta) {
        over.push(
          `<text x="${n(trackX + trackW)}" y="${n(npTop + npH * 0.16)}" font-size="${n(npH * 0.13)}" font-weight="600" fill="${fg}" font-family="${SCREEN_CHROME_FONT}" text-anchor="end" dominant-baseline="hanging">${esc(meta)}</text>`
        );
      }
      over.push(
        `<text x="${n(titleX)}" y="${n(npTop + npH * 0.38)}" font-size="${n(npH * 0.12)}" font-weight="400" fill="${fgDim}" font-family="${SCREEN_CHROME_FONT}" text-anchor="start" dominant-baseline="hanging">${esc(np.artist)}</text>`
      );
      const trackY = npTop + npH * 0.66;
      over.push(`<rect x="${n(trackX)}" y="${n(trackY)}" width="${n(trackW)}" height="${n(trackH)}" rx="${n(trackH / 2)}" fill="${fg}" opacity="0.25"/>`);
      over.push(`<rect x="${n(trackX)}" y="${n(trackY)}" width="${n(trackW * progress)}" height="${n(trackH)}" rx="${n(trackH / 2)}" fill="${fg}"/>`);
      over.push(`</g>`);
    }
  }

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
    over.push(
      `<text x="${n(w / 2)}" y="${n(hintY)}" font-size="${n(hintSize)}" font-weight="500" fill="${fgDim}" font-family="${SCREEN_CHROME_FONT}" text-anchor="middle" dominant-baseline="hanging">${esc(lockHintLabel(chrome, os))}</text>`
    );
  }

  if (chrome.showHomeIndicator && os === "ios" && spec.homeIndicator) {
    const { bottomOffset, width, height } = spec.homeIndicator;
    const ih = h * height;
    const iw = w * width;
    over.push(
      `<rect x="${n(w / 2 - iw / 2)}" y="${n(h - ih - h * bottomOffset)}" width="${n(iw)}" height="${n(ih)}" rx="${n(ih / 2)}" fill="${indicator}"/>`
    );
  }

  // Android gesture pill (Pixel navigation handle).
  if (chrome.style === "home" && chrome.showHomeIndicator && os === "android") {
    const gh = Math.max(2, h * 0.005);
    const gw = w * 0.26;
    over.push(`<rect x="${n(w / 2 - gw / 2)}" y="${n(h - gh - h * 0.02)}" width="${n(gw)}" height="${n(gh)}" rx="${n(gh / 2)}" fill="${indicator}"/>`);
  }

  return { under, over };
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

/** Superellipse squircle path on the canvas, mirroring `superellipseSvg`. */
function traceSuperellipse(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const a = w / 2;
  const b = h / 2;
  const cx = x + a;
  const cy = y + b;
  ctx.beginPath();
  for (let i = 0; i < SUPERELLIPSE_SAMPLES; i++) {
    const t = (i / SUPERELLIPSE_SAMPLES) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const px = cx + Math.sign(c) * Math.pow(Math.abs(c), 2 / SUPERELLIPSE_EXPONENT) * a;
    const py = cy + Math.sign(s) * Math.pow(Math.abs(s), 2 / SUPERELLIPSE_EXPONENT) * b;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
}

/** Top-flow anchor numbers for the overlay renderer: bottom of the clock
 *  block and of the widgets row. Mirrors the SVG inline computation so the
 *  canvas overlay lands exactly where the preview puts it. */
export function lockClockAnchor(
  chrome: ScreenChrome,
  w: number,
  h: number,
  spec: ChromeSpec,
  os: string
): { clockBottom: number; widgetsBottom: number } {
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
  return { clockBottom, widgetsBottom };
}

/** Paints the under-subject lock layer (dim, top scrim, clock, widgets)
 *  into the rectangle (x, y, w, h). Mirrors `screenClockElements`. */
export function drawScreenClock(
  ctx: CanvasRenderingContext2D,
  chrome: ScreenChrome,
  x: number,
  y: number,
  w: number,
  h: number,
  frame?: MockupFrame
): void {
  const { fg, fgDim, topFrom } = chromePalette(chrome);
  const spec = getChromeSpec(frame);
  const os = chrome.os ?? "ios";
  const clockColor = chrome.clockColor ?? fg;
  const clockDim = chrome.clockColor ?? fgDim;
  const clockSizeFactor = chrome.clockSizeFactor ?? spec.clockSizeFactor;
  const clockYFactor = chrome.clockYFactor ?? spec.clockYFactor;
  const clockWeight = lockClockWeight(chrome);
  const clockFamily = lockClockFontFamily(chrome.clockFont);
  const clockLayout = lockClockLayout(chrome);
  const androidLock = chrome.style === "lock" && os === "android" && clockLayout === "large";
  const widgets = lockWidgetList(chrome);
  const showWidgets = showsLockWidgets(chrome, os);
  const showLockIcon = chrome.style === "lock" && os !== "desktop" && chrome.showLockIcon === true;
  const notifBg = lockSurfaceBg(chrome);
  const font = `${SCREEN_CHROME_FONT}`;
  const baseline = "hanging" as const;

  ctx.save();
  ctx.translate(x, y);
  // Wallpaper dim behind the lock chrome (modern-OS legibility scrim).
  const dim = chrome.style === "lock" && os !== "desktop" ? lockDimAlpha(chrome) : 0;
  if (dim > 0) {
    ctx.fillStyle = `rgba(0,0,0,${Math.round(dim * 100) / 100})`;
    ctx.fillRect(0, 0, w, h);
  }

  // Top scrim so clock/status bar stay legible over any media.
  if (showsTopContent(chrome)) {
    const grad = ctx.createLinearGradient(0, 0, 0, h * 0.3);
    grad.addColorStop(0, topFrom);
    grad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h * 0.3);
  }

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
      const statusH = h * (spec.statusBarTimeY + spec.statusBarFontSize * 1.2);
      compactSize = h * 0.024;
      compactY = statusH + h * 0.012 + (showLockIcon ? h * 0.03 : 0);
    }
  }

  if (chrome.style === "lock" && os !== "desktop" && (chrome.showClock || chrome.showDate)) {
    ctx.textAlign = "center";
    ctx.textBaseline = baseline;
    if (clockLayout === "compact") {
      const bits: string[] = [];
      if (chrome.showDate) bits.push(chrome.date);
      if (chrome.showClock) bits.push(chrome.time);
      if (bits.length > 0) {
        ctx.fillStyle = clockColor;
        ctx.font = `${chrome.clockWeight ?? 600} ${compactSize}px ${clockFamily}`;
        ctx.fillText(bits.join("   "), w / 2, compactY);
      }
    } else {
      if (chrome.showDate) {
        const glance = LOCK_WIDGET_CONTENT.weather;
        const dateText =
          androidLock && chrome.showGlanceWeather === true
            ? `${chrome.date} · ${glance.emoji} ${glance.label}`
            : chrome.date;
        ctx.fillStyle = clockDim;
        ctx.font = `600 ${dateSize}px ${clockFamily}`;
        ctx.fillText(dateText, w / 2, dateY);
      }
      if (chrome.showClock) {
        ctx.fillStyle = clockColor;
        ctx.font = `${clockWeight} ${clockSize}px ${clockFamily}`;
        ctx.fillText(chrome.time, w / 2, clockY);
      }
    }
  }

  // Bottom edge of the clock block; widgets/notifications/Now Playing stack below it.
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

  // Lock-screen widgets row under the clock: compact inline tiles on iOS,
  // At a Glance pills on Android (mirrors the SVG branch).
  let widgetsBottom = 0;
  if (showWidgets) {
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
    ctx.textAlign = "center";
    ctx.textBaseline = baseline;
    for (const widget of widgets) {
      const content = LOCK_WIDGET_CONTENT[widget.type] ?? LOCK_WIDGET_CONTENT.weather;
      roundRect(ctx, px, widgetsTop, pillW, pillH, pillRx);
      ctx.fillStyle = notifBg;
      ctx.fill();
      ctx.fillStyle = fg;
      ctx.font = `600 ${labelSize}px ${font}`;
      ctx.fillText(`${content.emoji} ${content.label}`, px + pillW / 2, widgetsTop + pillH * 0.24);
      px += pillW + gapW;
    }
    widgetsBottom = widgetsTop + pillH;
  }
  ctx.restore();
}
/** Paints the over-subject lock layer (shortcuts, docks, status bar, lock
 *  icon, notifications, player, hint, indicator) into (x, y, w, h). Mirrors
 *  `screenOverlayElements`. */
export function drawScreenOverlay(
  ctx: CanvasRenderingContext2D,
  chrome: ScreenChrome,
  x: number,
  y: number,
  w: number,
  h: number,
  frame?: MockupFrame
): void {
  const { fg, fgDim, topFrom, dockBg, indicator, circleBg, circleRing } = chromePalette(chrome);
  const spec = getChromeSpec(frame);
  const os = chrome.os ?? "ios";
  const dockBackground = chrome.dockBackground ?? dockBg;
  const dockColors = chrome.dockColors?.length ? chrome.dockColors : SCREEN_CHROME_DOCK_COLORS;
  const notifStyle = lockNotificationStyle(chrome);
  const showNowPlaying = showsNowPlaying(chrome, os);
  const showLockIcon = chrome.style === "lock" && os !== "desktop" && chrome.showLockIcon === true;
  const showHint = chrome.style === "lock" && os !== "desktop" && chrome.showLockHint === true;
  const hole = chrome.theme === "dark" ? "rgba(0,0,0,0.6)" : "rgba(255,255,255,0.85)";
  const notifBg = lockSurfaceBg(chrome);
  const bottomAnchored = chrome.style === "lock" && os === "ios";
  const shotD = w * 0.13;
  const shotCy = h - shotD / 2 - h * 0.055;
  const shotTop = shotCy - shotD / 2;
  const shortcutsOn = lockShortcutsVisible(chrome, os, spec);
  const { clockBottom, widgetsBottom } = lockClockAnchor(chrome, w, h, spec, os);
  const font = `${SCREEN_CHROME_FONT}`;
  const baseline = "hanging" as const;

  ctx.save();
  ctx.translate(x, y);
  // Bottom legibility scrim for the bottom-anchored iOS lock block.
  const showsBottomContent = bottomAnchored && (chrome.showNotifications === true || showNowPlaying);
  if (showsBottomContent) {
    const gradB = ctx.createLinearGradient(0, h * 0.6, 0, h);
    gradB.addColorStop(0, "rgba(0,0,0,0)");
    gradB.addColorStop(1, topFrom);
    ctx.fillStyle = gradB;
    ctx.fillRect(0, h * 0.6, w, h * 0.4);
  }

  if (shortcutsOn) {
    // Corner shortcuts near the bottom edges (customizable on modern OS).
    const d = shotD;
    const cy = shotCy;
    const g = d * 0.44;
    const sides: Array<{ dir: number; kind: LockShortcutKind }> = [
      { dir: -1, kind: lockShortcutKind("left", chrome) },
      { dir: 1, kind: lockShortcutKind("right", chrome) }
    ];
    const walletDetail = chrome.theme === "dark" ? "rgba(0,0,0,0.45)" : "rgba(255,255,255,0.8)";
    for (const { dir, kind } of sides) {
      if (kind === "none") continue;
      const cx = w / 2 + dir * w * 0.346;
      ctx.beginPath();
      ctx.arc(cx, cy, d / 2, 0, Math.PI * 2);
      ctx.fillStyle = circleBg;
      ctx.fill();
      ctx.lineWidth = h * 0.0012;
      ctx.strokeStyle = circleRing;
      ctx.stroke();
      if (kind === "flashlight") {
        drawFlashlightGlyph(ctx, cx, cy, g, fg);
      } else if (kind === "camera") {
        drawCameraGlyph(ctx, cx, cy, g, fg);
      } else if (kind === "wallet") {
        drawWalletGlyph(ctx, cx, cy, g, fg, walletDetail);
      } else {
        drawDndGlyph(ctx, cx, cy, g, fg, circleBg);
      }
    }
  }

  if (chrome.style === "home" && chrome.showDock && isAndroidHome(chrome)) {
    // Android home screen: Google search bar + 4×5 app grid + dock over the
    // media wallpaper. Mirrors the SVG branch exactly.
    const statusH = h * (spec.statusBarTimeY + spec.statusBarFontSize * 1.2);
    const barW = w * 0.86;
    const barH = h * 0.05;
    const barX = (w - barW) / 2;
    const barY = statusH + h * 0.018;
    roundRect(ctx, barX, barY, barW, barH, barH / 2);
    ctx.fillStyle = "rgba(255,255,255,0.94)";
    ctx.fill();
    drawAndroidGoogleGlyph(ctx, barX + barH * 0.8, barY + barH / 2, barH * 0.5);
    ctx.fillStyle = "#9aa0a6";
    ctx.font = `400 ${barH * 0.42}px ${font}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "hanging";
    ctx.fillText("Search", barX + barH * 1.7, barY + barH * 0.36);
    drawSearchMic(ctx, barX + barW - barH * 1.18, barY + barH / 2, barH);
    drawSearchLens(ctx, barX + barW - barH * 0.62, barY + barH / 2, barH);

    const widgetRows = Math.min(chrome.widgets?.length ?? 0, 2);
    const grid = androidGridGeom(w, h, barY, barH, spec.dock.height, spec.dock.bottomOffset, chrome.gridCols ?? 4, chrome.gridRows ?? 5, widgetRows);
    // At a Glance bar above the app grid (transparent, like the launcher).
    if (widgetRows > 0) {
      const widgetTop = barY + barH + h * 0.03;
      const widgets = (chrome.widgets ?? []).slice(0, 2);
      drawAndroidGlance(ctx, widgets, w, widgetTop, grid.widgetRowHeight, h, fg, fgDim, font);
    }
    ctx.textAlign = "center";
    ctx.fillStyle = fg;
    // Skip the grid if the screen is too short (negative radius would throw).
    if (grid.fits) {
      const folders = chrome.folders ?? [];
      const cellCount = grid.cols * grid.rows;
      const folderCount = Math.min(folders.length, cellCount);
      const apps = androidGridApps(chrome).slice(0, cellCount - folderCount);
      const totalCells = apps.length + folderCount;
      for (let i = 0; i < totalCells; i++) {
        const { cx, cy } = grid.center(i);
        if (i < apps.length) {
          drawHomeGridCell(ctx, apps[i]!, null, cx, cy, grid, fg, font, false);
        } else {
          drawHomeGridCell(ctx, null, folders[i - apps.length]!, cx, cy, grid, fg, font, false);
        }
      }
    }

    const dockW = w * 0.9;
    const dockIcons = 4;
    const dockHPx = h * spec.dock.height;
    const dockX = (w - dockW) / 2;
    const dockY = h - dockHPx - h * spec.dock.bottomOffset;
    const dockBar = dockHPx * 0.9;
    const dockBarY = dockY + (dockHPx - dockBar) / 2;
    roundRect(ctx, dockX, dockBarY, dockW, dockBar, dockBar / 2);
    ctx.fillStyle = dockBackground;
    ctx.fill();
    const dsize = dockHPx * 0.72;
    const dgap = (dockW - dsize * dockIcons) / (dockIcons + 1);
    const diconY = dockBarY + (dockBar - dsize) / 2;
    const aCustomIcons = chrome.dockIcons?.length ? chrome.dockIcons : null;
    ANDROID_DOCK_COLORS.forEach((color, i) => {
      const diconX = dockX + dgap + i * (dsize + dgap) + dsize / 2;
      const tile = aCustomIcons?.[i];
      const cx = diconX;
      const cy = diconY + dsize / 2;
      ctx.beginPath();
      ctx.arc(cx, cy, dsize / 2, 0, Math.PI * 2);
      ctx.fillStyle = tile ? tile.color : color;
      ctx.fill();
      if (tile?.emoji) {
        ctx.textAlign = "center";
        ctx.textBaseline = "hanging";
        ctx.fillStyle = "#ffffff";
        ctx.font = `${dsize * 0.72}px ${SCREEN_CHROME_EMOJI_FONT}`;
        ctx.fillText(tile.emoji, cx, diconY + dsize * 0.12);
      }
    });
  } else if (chrome.style === "home" && chrome.showDock && os !== "desktop" && !isAndroidHome(chrome)) {
    // iOS home screen: widget band + app grid with squircle tiles, page dots
    // and dock (no dock labels, like the real OS). Mirrors the SVG branch.
    const statusH = h * (spec.statusBarTimeY + spec.statusBarFontSize * 1.2);
    const widgetRows = Math.min(chrome.widgets?.length ?? 0, 2);
    const grid = androidGridGeom(w, h, statusH, 0, spec.dock.height, spec.dock.bottomOffset, chrome.gridCols ?? 4, chrome.gridRows ?? 5, widgetRows);
    if (widgetRows > 0) {
      const widgetTop = statusH + h * 0.03;
      const widgets = (chrome.widgets ?? []).slice(0, 2);
      drawAndroidWidgets(ctx, widgets, w, widgetTop, grid.widgetRowHeight, h, fg, font);
    }
    ctx.textAlign = "center";
    ctx.fillStyle = fg;
    if (grid.fits) {
      const folders = chrome.folders ?? [];
      const cellCount = grid.cols * grid.rows;
      const folderCount = Math.min(folders.length, cellCount);
      const apps = androidGridApps(chrome).slice(0, cellCount - folderCount);
      const totalCells = apps.length + folderCount;
      for (let i = 0; i < totalCells; i++) {
        const { cx, cy } = grid.center(i);
        if (i < apps.length) {
          drawHomeGridCell(ctx, apps[i]!, null, cx, cy, grid, fg, font, true);
        } else {
          drawHomeGridCell(ctx, null, folders[i - apps.length]!, cx, cy, grid, fg, font, true);
        }
      }
    }

    // Page dots above the dock.
    const dockHPx = h * spec.dock.height;
    const dockTop = h - dockHPx - h * spec.dock.bottomOffset;
    const dotR = h * 0.0045;
    const dotPitch = dotR * 2 + w * 0.02;
    const dotsY = dockTop - h * 0.02;
    for (let k = -1; k <= 1; k++) {
      ctx.globalAlpha = k === 0 ? 1 : 0.4;
      ctx.beginPath();
      ctx.arc(w / 2 + k * dotPitch, dotsY, dotR, 0, Math.PI * 2);
      ctx.fillStyle = fg;
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // iOS dock: rounded rect with colored app icons (no labels, like the OS).
    const dockW = w * 0.94;
    const dockH = dockHPx;
    const dockX = (w - dockW) / 2;
    const dockY = dockTop;
    roundRect(ctx, dockX, dockY, dockW, dockH, dockH * 0.4);
    ctx.fillStyle = dockBackground;
    ctx.fill();
    const size = w * spec.dock.iconSize;
    const gap = (dockW - size * 4) / 5;
    const iconY = dockY + (dockH - size) / 2;
    const customIcons = chrome.dockIcons?.length ? chrome.dockIcons : null;
    dockColors.forEach((color, i) => {
      const iconX = dockX + gap + i * (size + gap);
      const tile = customIcons?.[i];
      traceSuperellipse(ctx, iconX, iconY, size, size);
      ctx.fillStyle = tile ? tile.color : color;
      ctx.fill();
      if (tile?.emoji) {
        ctx.textAlign = "center";
        ctx.textBaseline = "hanging";
        ctx.fillStyle = "#ffffff";
        ctx.font = `${size * 0.72}px ${SCREEN_CHROME_EMOJI_FONT}`;
        ctx.fillText(tile.emoji, iconX + size / 2, iconY + size * 0.15);
      }
    });
  }

  if (chrome.showStatusBar) {
    const timeSize = h * spec.statusBarFontSize;
    const textTop = h * spec.statusBarTimeY;
    const textX = w * spec.statusBarTimeX;
    const rowCenter = textTop + timeSize * 0.36;
    const glyphH = h * spec.statusBarFontSize * (0.026 / 0.021);
    const px = w / 390;
    ctx.textAlign = "left";
    ctx.textBaseline = baseline;
    ctx.fillStyle = fg;
    ctx.font = `600 ${timeSize}px ${font}`;
    // Dynamic Island lock screens omit the status clock (mirrors SVG).
    if (!(chrome.style === "lock" && os === "ios" && frameHasDynamicIsland(frame))) {
      // Clip long custom strings to the left strip (mirrors the SVG clipPath).
      ctx.save();
      roundRect(ctx, 0, 0, w * 0.4, h * 0.1, 2);
      ctx.clip();
      ctx.fillText(chrome.time, textX, textTop);
      ctx.restore();
    }

    const batteryLevel = lockBatteryLevel(chrome);
    const batteryFg = chrome.batteryCharging === true ? "#34c759" : batteryLevel <= 20 ? "#ff453a" : fg;
    const bw = w * 0.062;
    const bh = h * 0.015;
    const bx = w * (1 - spec.statusBarRightInset) - bw;
    const by = rowCenter - bh / 2;
    const cy = rowCenter;

    roundRect(ctx, bx, by, bw, bh, bh / 2.5);
    ctx.strokeStyle = batteryFg;
    ctx.lineWidth = 1.3 * px;
    ctx.stroke();
    ctx.fillStyle = batteryFg;
    ctx.fillRect(bx + 2 * px, by + 2 * px, (bw - 4 * px) * (batteryLevel / 100), bh - 4 * px);
    ctx.fillRect(bx + bw + 1.5 * px, cy - h * 0.0036, h * 0.002, h * 0.0072);
    if (chrome.showBatteryPercentage === true) {
      const pctSize = bh * 0.66;
      const pctX = chrome.batteryCharging === true ? bx + bw * 0.64 : bx + bw / 2;
      ctx.save();
      ctx.globalCompositeOperation = "difference";
      ctx.fillStyle = "#ffffff";
      ctx.font = `700 ${pctSize}px ${font}`;
      ctx.textAlign = "center";
      ctx.textBaseline = baseline;
      ctx.fillText(String(batteryLevel), pctX, by + (bh - pctSize * 0.72) / 2);
      ctx.restore();
    }
    if (chrome.batteryCharging === true) {
      // Canvas twin of the charging bolt above.
      const bs = bh;
      const bcx = bx + bw * 0.28;
      ctx.fillStyle = "#ffffff";
      ctx.beginPath();
      ctx.moveTo(bcx + bs * 0.12, cy - bs * 0.36);
      ctx.lineTo(bcx - bs * 0.16, cy + bs * 0.03);
      ctx.lineTo(bcx - bs * 0.02, cy + bs * 0.03);
      ctx.lineTo(bcx - bs * 0.12, cy + bs * 0.36);
      ctx.lineTo(bcx + bs * 0.16, cy - bs * 0.05);
      ctx.lineTo(bcx + bs * 0.02, cy - bs * 0.05);
      ctx.closePath();
      ctx.fill();
    }

    // Wi-Fi fan: three ~90° arcs opening upward from a vertex dot,
    // bottom-aligned with the battery like the real status bar row.
    const wx = bx - w * 0.046;
    const wy = by + bh;
    const radii = [w * 0.0272, w * 0.0187, w * 0.0103];
    const sw = Math.max(1.1, w * 0.0042);
    ctx.strokeStyle = fg;
    ctx.lineWidth = sw;
    ctx.lineCap = "round";
    if (os === "android") {
      // Android (Material-style) Wi-Fi: solid arcs with a smaller vertex dot
      // (mirrors the SVG branch).
      for (const r of radii) {
        ctx.beginPath();
        ctx.arc(wx, wy, r, (-3 * Math.PI) / 4, -Math.PI / 4);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(wx, wy - sw * 0.1, sw * 0.6, 0, Math.PI * 2);
      ctx.fillStyle = fg;
      ctx.fill();
    } else {
      // iOS: solid arcs with a clear vertex dot.
      for (const r of radii) {
        ctx.beginPath();
        ctx.arc(wx, wy, r, (-3 * Math.PI) / 4, -Math.PI / 4);
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(wx, wy - sw * 0.2, sw * 0.75, 0, Math.PI * 2);
      ctx.fillStyle = fg;
      ctx.fill();
    }

    const glyphBottom = cy + bh / 2;
    const barW = w * 0.0075;
    const barGap = barW + w * 0.0049;
    const sx = wx - w * 0.042 - (barW * 4 + barGap * 3);
    ctx.fillStyle = fg;
    if (os === "android") {
      // Android-style cellular signal: a filled right triangle.
      const triW = w * 0.028;
      const triH = glyphH * 0.48;
      ctx.beginPath();
      ctx.moveTo(sx, glyphBottom);
      ctx.lineTo(sx + triW, glyphBottom);
      ctx.lineTo(sx + triW, glyphBottom - triH);
      ctx.closePath();
      ctx.fill();
    } else {
      // iOS 4-bar signal, tallest bar kept below the battery height.
      const barScale = [0.22, 0.28, 0.38, 0.48];
      barScale.forEach((scale, i) => {
        const bhBar = glyphH * scale;
        ctx.fillRect(sx + i * barGap, glyphBottom - bhBar, barW, bhBar);
      });
    }
  }

  // Lock-state mark: padlock at the top on iOS, fingerprint sensor hint in
  // the bottom row on Android (mirrors the SVG branch).
  if (showLockIcon) {
    if (os === "android") {
      drawFingerprint(ctx, w / 2, shotCy, w * 0.055, fg);
    } else {
      const statusH = h * (spec.statusBarTimeY + spec.statusBarFontSize * 1.2);
      drawPadlock(ctx, w / 2, statusH + h * 0.008, h * 0.022, fg, hole);
    }
  }



  // Notification block edges (mirrors the SVG branch): bottom-anchored on
  // iOS with the player above, top-anchored flow otherwise.
  let notifBottom = 0;
  let notifTop = 0;
  if (chrome.style === "lock" && os !== "desktop" && chrome.showNotifications === true) {
    const apps = notificationApps(chrome);
    let stackBottom = 0;
    if (bottomAnchored) {
      const lowEdge = shortcutsOn
        ? shotTop
        : spec.homeIndicator
          ? h - h * spec.homeIndicator.height - h * spec.homeIndicator.bottomOffset
          : h;
      stackBottom = lowEdge - h * 0.02;
    }
    if (notifStyle === "icons") {
      // Compact view: a row of app dots (bottom-anchored on iOS).
      const r = h * 0.016;
      const gapI = w * 0.03;
      const totalW = apps.length * r * 2 + (apps.length - 1) * gapI;
      let ix = (w - totalW) / 2 + r;
      let cyI: number;
      if (bottomAnchored) {
        cyI = stackBottom - r;
      } else {
        const anchor = widgetsBottom || clockBottom;
        const cardTop = anchor ? anchor + h * 0.02 : h * 0.32;
        cyI = cardTop + r + h * 0.008;
      }
      for (const app of apps) {
        ctx.beginPath();
        ctx.arc(ix, cyI, r, 0, Math.PI * 2);
        ctx.fillStyle = app.color;
        ctx.fill();
        ix += r * 2 + gapI;
      }
      notifTop = cyI - r;
      notifBottom = bottomAnchored ? stackBottom : cyI + r;
    } else if (notifStyle === "count") {
      // iOS Display As → Count capsule (mirrors the SVG branch).
      const pillH = h * 0.045;
      const pillW = w * 0.4;
      const pillX = (w - pillW) / 2;
      let pillTop: number;
      if (bottomAnchored) {
        pillTop = stackBottom - pillH;
      } else {
        const anchor = widgetsBottom || clockBottom;
        pillTop = anchor ? anchor + h * 0.02 : h * 0.32;
      }
      const label = `${apps.length} Notification${apps.length === 1 ? "" : "s"}`;
      const labelSize = h * 0.018;
      roundRect(ctx, pillX, pillTop, pillW, pillH, pillH / 2);
      ctx.fillStyle = notifBg;
      ctx.fill();
      ctx.textAlign = "center";
      ctx.textBaseline = baseline;
      ctx.fillStyle = fg;
      ctx.font = `600 ${labelSize}px ${font}`;
      ctx.fillText(label, w / 2, pillTop + (pillH - labelSize * 0.72) / 2);
      notifTop = pillTop;
      notifBottom = bottomAnchored ? stackBottom : pillTop + pillH;
    } else if (notifStyle === "stack" && bottomAnchored) {
      // Real iOS stack: front full card on top, header bars peeking below.
      const cardW = w * 0.9;
      const cardH = h * 0.09;
      const cardX = (w - cardW) / 2;
      const cardR = h * 0.015;
      if (apps.length === 1) {
        const top = stackBottom - cardH;
        drawNotificationCard(ctx, apps[0]!, cardX, top, cardW, cardH, cardR, notifBg, fg, fgDim, font, baseline);
        notifTop = top;
        notifBottom = stackBottom;
      } else {
        const barH = cardH * 0.55;
        const overlap = cardH * 0.2;
        const pitch = cardH * 0.32;
        const totalH = cardH - overlap + (apps.length - 2) * pitch + barH;
        const frontTop = stackBottom - totalH;
        for (let k = apps.length - 1; k >= 1; k--) {
          const barTop = frontTop + cardH - overlap + (k - 1) * pitch;
          drawNotificationBar(ctx, apps[k]!, cardX, barTop, cardW, barH, cardR, lockStackCardBg(chrome, k), fg, font, baseline);
        }
        drawNotificationCard(ctx, apps[0]!, cardX, frontTop, cardW, cardH, cardR, notifBg, fg, fgDim, font, baseline);
        notifTop = frontTop;
        notifBottom = stackBottom;
      }
    } else if (notifStyle === "stack") {
      // Android/top-flow stack: overlapped deck fanning upward.
      const anchor = widgetsBottom || clockBottom;
      const cardTop = anchor ? anchor + h * 0.02 : h * 0.32;
      const cardW = w * 0.9;
      const cardH = h * 0.09;
      const cardX = (w - cardW) / 2;
      const cardR = h * 0.015;
      const step = cardH * 0.3;
      const frontTop = cardTop + (apps.length - 1) * step;
      for (let k = apps.length - 1; k >= 0; k--) {
        const bg = k === 0 ? notifBg : lockStackCardBg(chrome, k);
        drawNotificationCard(ctx, apps[k]!, cardX, frontTop - k * step, cardW, cardH, cardR, bg, fg, fgDim, font, baseline, k !== 0);
      }
      notifTop = cardTop;
      notifBottom = frontTop + cardH;
    } else {
      // Full notification cards: a bottom-anchored list on iOS, stacked
      // under the clock otherwise.
      const cardW = w * 0.9;
      const cardH = h * 0.09;
      const cardX = (w - cardW) / 2;
      const cardR = h * 0.015;
      const gap = h * 0.018;
      let top: number;
      if (bottomAnchored) {
        top = stackBottom - (apps.length * (cardH + gap) - gap);
      } else {
        const anchor = widgetsBottom || clockBottom;
        top = anchor ? anchor + h * 0.02 : h * 0.32;
      }
      apps.forEach((app, i) => {
        drawNotificationCard(ctx, app, cardX, top + i * (cardH + gap), cardW, cardH, cardR, notifBg, fg, fgDim, font, baseline);
      });
      notifTop = top;
      notifBottom = bottomAnchored ? stackBottom : top + apps.length * (cardH + gap) - gap;
    }
  }

  // Now Playing card: above the notifications on iOS (like the real player),
  // below them on Android.
  if (showNowPlaying) {
    const npH = h * 0.125;
    const npW = w * 0.9;
    const npX = (w - npW) / 2;
    const npR = h * 0.016;
    let npTop: number;
    if (bottomAnchored && notifBottom) {
      // Never overlap the clock/widgets above (mirrors the SVG branch).
      npTop = Math.max(notifTop - h * 0.015 - npH, (widgetsBottom || clockBottom) + h * 0.015);
    } else {
      const anchor = notifBottom || widgetsBottom || clockBottom;
      npTop = anchor ? anchor + h * 0.015 : h * 0.32;
    }
    const np = lockNowPlaying(chrome);
    roundRect(ctx, npX, npTop, npW, npH, npR);
    ctx.fillStyle = notifBg;
    ctx.fill();
    // Clip the card contents to the card bounds (mirrors the SVG clipPath).
    ctx.save();
    roundRect(ctx, npX, npTop, npW, npH, npR);
    ctx.clip();
    const template = lockActivityTemplate(chrome);
    const isMusic = template === "music";
    const progress = lockActivityProgress(chrome);
    const meta = lockActivityMeta(chrome);
    const artS = npH * 0.46;
    const artX = npX + npH * 0.15;
    const artY = npTop + (npH - artS) / 2;
    roundRect(ctx, artX, artY, artS, artS, artS * 0.24);
    ctx.fillStyle = np.artColor;
    ctx.fill();
    ctx.textAlign = "center";
    ctx.textBaseline = baseline;
    ctx.fillStyle = "#ffffff";
    ctx.font = `600 ${artS * 0.52}px ${SCREEN_CHROME_EMOJI_FONT}`;
    ctx.fillText(lockActivityArt(template), artX + artS / 2, artY + artS * 0.24);
    const titleX = artX + artS + npH * 0.13;
    const trackX = titleX;
    const trackW = npX + npW - titleX - npH * 0.15;
    const trackH = Math.max(2, h * 0.0045);
    if (isMusic) {
      ctx.textAlign = "left";
      ctx.fillStyle = fg;
      ctx.font = `600 ${npH * 0.14}px ${font}`;
      ctx.fillText(np.title, titleX, npTop + npH * 0.09);
      ctx.fillStyle = fgDim;
      ctx.font = `400 ${npH * 0.11}px ${font}`;
      ctx.fillText(np.artist, titleX, npTop + npH * 0.27);
      ctx.restore();
      const trackY = npTop + npH * 0.47;
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = fg;
      ctx.fillRect(trackX, trackY, trackW, trackH);
      ctx.globalAlpha = 1;
      ctx.fillStyle = fg;
      ctx.fillRect(trackX, trackY, trackW * progress, trackH);
      const timeSize = npH * 0.085;
      const timeY = npTop + npH * 0.545;
      ctx.fillStyle = fgDim;
      ctx.font = `500 ${timeSize}px ${font}`;
      ctx.textAlign = "left";
      ctx.fillText("1:12", trackX, timeY);
      ctx.textAlign = "right";
      ctx.fillText("-2:47", trackX + trackW, timeY);
      drawMediaControls(ctx, titleX + trackW / 2, npTop + npH * 0.8, npH * 0.105, fg);
    } else {
      // Live Activity: title + trailing details, artist, progress bar.
      ctx.textAlign = "left";
      ctx.fillStyle = fg;
      ctx.font = `600 ${npH * 0.15}px ${font}`;
      ctx.fillText(np.title, titleX, npTop + npH * 0.16);
      if (meta) {
        ctx.textAlign = "right";
        ctx.font = `600 ${npH * 0.13}px ${font}`;
        ctx.fillText(meta, trackX + trackW, npTop + npH * 0.16);
      }
      ctx.textAlign = "left";
      ctx.fillStyle = fgDim;
      ctx.font = `400 ${npH * 0.12}px ${font}`;
      ctx.fillText(np.artist, titleX, npTop + npH * 0.38);
      ctx.restore();
      const trackY = npTop + npH * 0.66;
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = fg;
      ctx.fillRect(trackX, trackY, trackW, trackH);
      ctx.globalAlpha = 1;
      ctx.fillStyle = fg;
      ctx.fillRect(trackX, trackY, trackW * progress, trackH);
    }
  }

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
    ctx.textAlign = "center";
    ctx.textBaseline = baseline;
    ctx.fillStyle = fgDim;
    ctx.font = `500 ${hintSize}px ${font}`;
    ctx.fillText(lockHintLabel(chrome, os), w / 2, hintY);
  }

  if (chrome.showHomeIndicator && os === "ios" && spec.homeIndicator) {
    const { bottomOffset, width, height } = spec.homeIndicator;
    const ih = h * height;
    const iw = w * width;
    roundRect(ctx, w / 2 - iw / 2, h - ih - h * bottomOffset, iw, ih, ih / 2);
    ctx.fillStyle = indicator;
    ctx.fill();
  }

  // Android gesture pill (Pixel navigation handle).
  if (chrome.style === "home" && chrome.showHomeIndicator && os === "android") {
    const gh = Math.max(2, h * 0.005);
    const gw = w * 0.26;
    roundRect(ctx, w / 2 - gw / 2, h - gh - h * 0.02, gw, gh, gh / 2);
    ctx.fillStyle = indicator;
    ctx.fill();
  }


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


/** Canvas twin of flashlightGlyphSvg: broad head over a stubby handle. */
function drawFlashlightGlyph(ctx: CanvasRenderingContext2D, cx: number, cy: number, g: number, fg: string): void {
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.moveTo(cx - g * 0.42, cy - g * 0.62);
  ctx.lineTo(cx + g * 0.42, cy - g * 0.62);
  ctx.lineTo(cx + g * 0.2, cy - g * 0.2);
  ctx.lineTo(cx - g * 0.2, cy - g * 0.2);
  ctx.closePath();
  ctx.fill();
  roundRect(ctx, cx - g * 0.15, cy - g * 0.2, g * 0.3, g * 0.62, g * 0.1);
  ctx.fill();
}

/** Camera glyph inside the lock-screen shortcut circle, centered at (cx, cy). */
function drawCameraGlyph(ctx: CanvasRenderingContext2D, cx: number, cy: number, g: number, fg: string): void {
  ctx.fillStyle = fg;
  roundRect(ctx, cx - g * 0.16, cy - g * 0.44, g * 0.32, g * 0.14, g * 0.05);
  ctx.fill();
  roundRect(ctx, cx - g * 0.5, cy - g * 0.32, g, g * 0.68, g * 0.14);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(cx, cy + g * 0.02, g * 0.19, 0, Math.PI * 2);
  ctx.strokeStyle = fg;
  ctx.lineWidth = g * 0.09;
  ctx.stroke();
}

/** Canvas twin of notificationBarSvg: slim header bar with icon + name. */
function drawNotificationBar(
  ctx: CanvasRenderingContext2D,
  app: { name: string; subtitle: string; color: string },
  barX: number,
  barY: number,
  barW: number,
  barH: number,
  barR: number,
  bg: string,
  fg: string,
  font: string,
  baseline: CanvasTextBaseline
): void {
  roundRect(ctx, barX, barY, barW, barH, barR);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.save();
  roundRect(ctx, barX, barY, barW, barH, barR);
  ctx.clip();
  const pad = barH * 0.08;
  const ch = barH * 0.5;
  const top = barY + barH - pad - ch;
  const icon = ch;
  const ix = barX + barH * 0.3;
  traceSuperellipse(ctx, ix, top, icon, icon);
  ctx.fillStyle = app.color;
  ctx.fill();
  const titleSize = ch * 0.62;
  ctx.textAlign = "left";
  ctx.textBaseline = baseline;
  ctx.fillStyle = fg;
  ctx.font = `600 ${titleSize}px ${font}`;
  ctx.fillText(app.name, ix + icon + barH * 0.24, top + (ch - titleSize * 0.72) / 2);
  ctx.restore();
}

/** Canvas twin of mediaControlsSvg: prev / play / next vector glyphs. */
function drawMediaControls(ctx: CanvasRenderingContext2D, cx: number, cy: number, s: number, fg: string): void {
  const gap = s * 1.7;
  const h = s * 0.42;
  ctx.fillStyle = fg;
  // Prev: bar + left-pointing triangle.
  roundRect(ctx, cx - gap - s * 0.55, cy - h, s * 0.16, s * 0.84, s * 0.05);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - gap + s * 0.42, cy - h);
  ctx.lineTo(cx - gap + s * 0.42, cy + h);
  ctx.lineTo(cx - gap - s * 0.28, cy);
  ctx.closePath();
  ctx.fill();
  // Play triangle.
  ctx.beginPath();
  ctx.moveTo(cx - s * 0.32, cy - h);
  ctx.lineTo(cx - s * 0.32, cy + h);
  ctx.lineTo(cx + s * 0.38, cy);
  ctx.closePath();
  ctx.fill();
  // Next: right-pointing triangle + bar.
  ctx.beginPath();
  ctx.moveTo(cx + gap - s * 0.42, cy - h);
  ctx.lineTo(cx + gap - s * 0.42, cy + h);
  ctx.lineTo(cx + gap + s * 0.28, cy);
  ctx.closePath();
  ctx.fill();
  roundRect(ctx, cx + gap + s * 0.39, cy - h, s * 0.16, s * 0.84, s * 0.05);
  ctx.fill();
}

/** Canvas twin of walletGlyphSvg: a card body with pocket slit + clasp. */
function drawWalletGlyph(ctx: CanvasRenderingContext2D, cx: number, cy: number, g: number, fg: string, detail: string): void {
  const x = cx - g * 0.44;
  const y = cy - g * 0.3;
  const w = g * 0.88;
  const h = g * 0.6;
  ctx.fillStyle = fg;
  roundRect(ctx, x, y, w, h, g * 0.12);
  ctx.fill();
  ctx.fillStyle = detail;
  ctx.fillRect(x, cy - g * 0.04, w, g * 0.08);
  ctx.beginPath();
  ctx.arc(cx + g * 0.26, cy + g * 0.14, g * 0.06, 0, Math.PI * 2);
  ctx.fill();
}

/** Canvas twin of dndGlyphSvg: a solid disc with an offset punch-out. */
function drawDndGlyph(ctx: CanvasRenderingContext2D, cx: number, cy: number, g: number, fg: string, bg: string): void {
  ctx.fillStyle = fg;
  ctx.beginPath();
  ctx.arc(cx, cy, g * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = bg;
  ctx.beginPath();
  ctx.arc(cx + g * 0.13, cy - g * 0.08, g * 0.25, 0, Math.PI * 2);
  ctx.fill();
}

/** Canvas twin of padlockSvg: shackle arc + body + keyhole. */
function drawPadlock(ctx: CanvasRenderingContext2D, cx: number, top: number, s: number, fg: string, hole: string): void {
  const bodyW = s;
  const bodyH = s * 0.78;
  const bodyX = cx - bodyW / 2;
  const bodyY = top + s * 0.44;
  const r = s * 0.28;
  ctx.strokeStyle = fg;
  ctx.lineWidth = s * 0.15;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(cx, bodyY - s * 0.08, r, Math.PI, 0);
  ctx.stroke();
  ctx.fillStyle = fg;
  roundRect(ctx, bodyX, bodyY, bodyW, bodyH, s * 0.16);
  ctx.fill();
  ctx.fillStyle = hole;
  ctx.beginPath();
  ctx.arc(cx, bodyY + bodyH * 0.42, s * 0.09, 0, Math.PI * 2);
  ctx.fill();
}

/** Canvas twin of notificationCardSvg: one notification card (or its
 *  header-only mini form peeking from behind the stack front). */
function drawNotificationCard(
  ctx: CanvasRenderingContext2D,
  app: { name: string; subtitle: string; color: string },
  cardX: number,
  cardY: number,
  cardW: number,
  cardH: number,
  cardR: number,
  bg: string,
  fg: string,
  fgDim: string,
  font: string,
  baseline: CanvasTextBaseline,
  compact = false
): void {
  roundRect(ctx, cardX, cardY, cardW, cardH, cardR);
  ctx.fillStyle = bg;
  ctx.fill();
  // Clip texts to the card bounds (mirrors the SVG clipPath twin).
  ctx.save();
  roundRect(ctx, cardX, cardY, cardW, cardH, cardR);
  ctx.clip();
  if (compact) {
    const icon = cardH * 0.26;
    const ix = cardX + cardH * 0.18;
    const iy = cardY + cardH * 0.08;
    traceSuperellipse(ctx, ix, iy, icon, icon);
    ctx.fillStyle = app.color;
    ctx.fill();
    ctx.textAlign = "left";
    ctx.textBaseline = baseline;
    ctx.fillStyle = fg;
    ctx.font = `600 ${cardH * 0.2}px ${font}`;
    ctx.fillText(app.name, ix + icon + cardH * 0.14, cardY + cardH * 0.12);
    ctx.restore();
    return;
  }
  const icon = cardH * 0.6;
  const ix = cardX + cardH * 0.18;
  const iy = cardY + (cardH - icon) / 2;
  traceSuperellipse(ctx, ix, iy, icon, icon);
  ctx.fillStyle = app.color;
  ctx.fill();
  const titleX = ix + icon + cardH * 0.18;
  ctx.textAlign = "left";
  ctx.textBaseline = baseline;
  ctx.fillStyle = fg;
  ctx.font = `600 ${cardH * 0.24}px ${font}`;
  ctx.fillText(app.name, titleX, cardY + cardH * 0.34);
  ctx.fillStyle = fgDim;
  ctx.font = `400 ${cardH * 0.2}px ${font}`;
  ctx.fillText(app.subtitle, titleX, cardY + cardH * 0.72);
  ctx.restore();
}

/** Canvas twin of fingerprintSvg: broken rings via line dashes + center dot. */
function drawFingerprint(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, fg: string): void {
  const sw = r * 0.14;
  const ring = (frac: number, dash: number, rot: number): void => {
    const c = 2 * Math.PI * r * frac;
    const len = c * dash;
    ctx.beginPath();
    ctx.arc(cx, cy, r * frac, 0, Math.PI * 2);
    ctx.strokeStyle = fg;
    ctx.lineWidth = sw;
    ctx.lineCap = "round";
    ctx.setLineDash([len, c - len]);
    ctx.lineDashOffset = -c * (rot / 360);
    ctx.stroke();
  };
  ring(1, 0.72, -90);
  ring(0.68, 0.58, 50);
  ring(0.38, 0.45, 190);
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.12, 0, Math.PI * 2);
  ctx.fillStyle = fg;
  ctx.fill();
}

/** Multicolor Google "G" glyph on the canvas, mirroring `androidGoogleGlyphSvg`. */
function drawAndroidGoogleGlyph(ctx: CanvasRenderingContext2D, cx: number, cy: number, g: number): void {
  const r = g * 0.5;
  const sw = g * 0.18;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = "#4285f4";
  ctx.lineWidth = sw;
  ctx.stroke();
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.5, cy);
  ctx.lineTo(cx + r * 0.36, cy);
  ctx.strokeStyle = "#34a853";
  ctx.lineWidth = sw * 0.9;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.62, 0, Math.PI / 2);
  ctx.strokeStyle = "#fbbc05";
  ctx.stroke();
}

/** Canvas twin of homeGridCellSvg: app tile (circle or squircle) + emoji. */
function drawHomeGridCell(
  ctx: CanvasRenderingContext2D,
  app: { label: string; color: string; emoji?: string } | null,
  folder: { label: string; color: string } | null,
  cx: number,
  cy: number,
  geom: AndroidGridGeom,
  fg: string,
  font: string,
  squircle: boolean
): void {
  if (folder) {
    drawAndroidFolder(ctx, cx, cy, geom.iconSize, folder.color, folder.label, geom.labelSize, fg, font);
    return;
  }
  const a = app!;
  if (squircle) {
    traceSuperellipse(ctx, cx - geom.iconSize / 2, cy - geom.iconSize / 2, geom.iconSize, geom.iconSize);
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, geom.iconSize / 2, 0, Math.PI * 2);
  }
  ctx.fillStyle = a.color;
  ctx.fill();
  if (a.emoji) {
    ctx.textAlign = "center";
    ctx.textBaseline = "hanging";
    ctx.fillStyle = "#ffffff";
    ctx.font = `${geom.iconSize * 0.78}px ${SCREEN_CHROME_EMOJI_FONT}`;
    ctx.fillText(a.emoji, cx, cy - geom.iconSize * 0.12);
  }
  ctx.fillStyle = fg;
  ctx.font = `500 ${geom.labelSize}px ${font}`;
  ctx.fillText(a.label || "App", cx, geom.labelY(cy));
}

/** Canvas twin of androidGlanceSvg: transparent date/weather rows. */
function drawAndroidGlance(
  ctx: CanvasRenderingContext2D,
  widgets: Array<{ type: "clock" | "weather" }>,
  w: number,
  top: number,
  rowH: number,
  h: number,
  fg: string,
  fgDim: string,
  font: string
): void {
  const x = w * 0.07;
  ctx.textAlign = "start";
  ctx.textBaseline = "hanging";
  widgets.slice(0, 2).forEach((widget, i) => {
    const y = top + i * rowH;
    if (widget.type === "clock") {
      ctx.fillStyle = fg;
      ctx.font = `600 ${rowH * 0.42}px ${font}`;
      ctx.fillText("9:41", x, y + rowH * 0.08);
      ctx.fillStyle = fgDim;
      ctx.font = `500 ${h * 0.018}px ${font}`;
      ctx.fillText("Tuesday, Sep 2", x, y + rowH * 0.56);
    } else {
      ctx.fillStyle = fgDim;
      ctx.font = `500 ${h * 0.018}px ${font}`;
      ctx.fillText("San Francisco", x, y + rowH * 0.08);
      ctx.fillStyle = fg;
      ctx.font = `600 ${rowH * 0.42}px ${font}`;
      ctx.fillText("72°", x, y + rowH * 0.34);
    }
  });
}

/** Canvas twin of searchMicSvg: capsule + cradle arc + stem + base. */
function drawSearchMic(ctx: CanvasRenderingContext2D, cx: number, cy: number, m: number): void {
  const c = "#5f6368";
  ctx.fillStyle = c;
  roundRect(ctx, cx - m * 0.09, cy - m * 0.21, m * 0.18, m * 0.3, m * 0.09);
  ctx.fill();
  ctx.strokeStyle = c;
  ctx.lineWidth = m * 0.045;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.arc(cx, cy - m * 0.02, m * 0.14, Math.PI * 0.15, Math.PI * 0.85);
  ctx.stroke();
  ctx.fillRect(cx - m * 0.0225, cy + m * 0.12, m * 0.045, m * 0.08);
  ctx.fillRect(cx - m * 0.06, cy + m * 0.2 - m * 0.0225, m * 0.12, m * 0.045);
}

/** Canvas twin of searchLensSvg: ringed lens with a handle. */
function drawSearchLens(ctx: CanvasRenderingContext2D, cx: number, cy: number, m: number): void {
  const c = "#5f6368";
  const r = m * 0.13;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = c;
  ctx.lineWidth = m * 0.05;
  ctx.stroke();
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(cx + r * 0.7, cy + r * 0.7);
  ctx.lineTo(cx + r * 1.5, cy + r * 1.5);
  ctx.stroke();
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