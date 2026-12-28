import type { LockWidgetKind } from "@/lib/types/editor";

/** Exponent of the superellipse used for iOS-style squircle icons
 *  (|x/a|ⁿ + |y/b|ⁿ = 1 with n = 5 approximates Apple's continuous corners). */
export const SUPERELLIPSE_EXPONENT = 5;
export const SUPERELLIPSE_SAMPLES = 32;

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
export const ANDROID_DOCK_COLORS = ["#1a73e8", "#0f9d58", "#f4b400", "#ea4335"];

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
