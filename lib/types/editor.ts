export type BackgroundMode = "transparent" | "solid" | "gradient" | "image" | "pattern";

export type GradientType = "linear" | "radial";

export type PatternId = "dots" | "grid" | "diagonal" | "noise" | "plus" | "cross" | "triangle";

export type AnnotationType = "text" | "arrow" | "rect" | "circle" | "blur";

export type FontWeight = "normal" | "bold";
export type FontStyle = "normal" | "italic";
export type TextAlign = "left" | "center" | "right";

/** A non-media overlay drawn on top of the mockup (text, arrow, rectangle,
 *  blur region).
 *  Position and size are fractions (0..1) of the canvas so they scale with the
 *  preview and the exported PNG/video at any pixel ratio. For arrows, (x, y) is
 *  the start point and (x + w, y + h) the end, so negative w/h flip direction.
 *  For "blur", `strokeWidth` is the blur radius in px and the region is a
 *  rounded rect that pixel-blurs whatever is drawn beneath it. */
export interface Annotation {
  id: string;
  type: AnnotationType;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: string;
  strokeWidth: number;
  fontSize: number;
  /** Font family for text annotations. Falls back to "Inter, system-ui, sans-serif" when absent. */
  fontFamily?: string;
  /** Font weight for text annotations (default "bold"). */
  fontWeight?: FontWeight;
  /** Italic flag for text annotations (default "normal"). */
  fontStyle?: FontStyle;
  /** Horizontal alignment for text annotations (default "left"). */
  textAlign?: TextAlign;
  /** Background color behind text (optional, e.g. "rgba(0,0,0,0.5)"). */
  bgColor?: string | null;
  /** Padding around text inside background box, in px (default 0). */
  bgPadding?: number;
  /** Border-radius of background box, in px (default 0). */
  bgRadius?: number;
  /** When true, the annotation plays an entrance animation (draw-on for
   *  shapes/arrows, typewriter for text) in the live preview. Export renders
   *  the final state regardless. */
  animated?: boolean;
  /** Gradient start color (hex). When both gradientFrom and gradientTo are set,
   *  the annotation uses a gradient instead of the flat `color` value. */
  gradientFrom?: string;
  /** Gradient end color (hex). */
  gradientTo?: string;
  /** Optional mid-point color for a three-stop gradient. */
  gradientVia?: string;
  /** Gradient type (default "linear"). Ignored when gradientFrom/gradientTo are absent. */
  gradientType?: "linear" | "radial";
  /** Gradient angle in degrees for linear gradients (default 135). */
  gradientAngle?: number;
}
export type MockupFrame = "none" | "iphone" | "iphone15" | "iphone16pro" | "pixel8pro" | "galaxy24" | "iphoneSE" | "ipad" | "galaxyTab" | "desktop" | "tablet" | "macbook" | "imac" | "notebook" | "browser" | "tv" | "watchUltra" | "watch" | "custom";

/** Device body material / finish. Drives which SVG skin variant is rendered. */
export type FrameMaterial = "graphite" | "silver" | "white";
export type StylePreset = "default" | "glassLight" | "glassDark" | "outline";
export type AnimationPreset = "none" | "zoomIn" | "zoomOut" | "parallax" | "panLeft" | "panRight" | "breathe" | "float" | "sway";
/** Easing curve applied between animation keyframes. */
export type AnimationEasing = "linear" | "easeInOut" | "easeOut" | "bounce" | "spring";
/** One-shot entrance animation played when a layer becomes visible. */
export type EntranceAnimation = "none" | "fadeIn" | "slideUp" | "slideDown" | "slideLeft" | "slideRight" | "scaleUp";
/** CSS mix-blend-mode for layer compositing. */
export type BlendMode = "normal" | "multiply" | "screen" | "overlay" | "soft-light" | "hard-light" | "color-dodge" | "color-burn" | "difference" | "exclusion" | "hue" | "saturation" | "color" | "luminosity";
/** Screen decoration style rendered over the media (lock screen, home screen). */
export type ScreenChromeStyle = "lock" | "home" | "statusBar";
/** Accent theme of the screen decoration (text, status bar, dock). */
export type ScreenChromeTheme = "dark" | "light";
/** Lock-screen clock typeface (iOS Font & Color panel). Null = system default. */
export type LockClockFont = "system" | "rounded" | "serif" | "mono";
/** Lock-screen clock arrangement: large centered classic or iOS 27-style
 *  compact top row that leaves the wallpaper uncovered. */
export type LockClockLayout = "large" | "compact";
/** Lock-screen notification arrangement: full cards, iOS-style overlapped
 *  stack, Android compact icon row, or the iOS Display As → Count pill. */
export type LockNotificationStyle = "cards" | "stack" | "icons" | "count";
/** Corner shortcut action on the modern lock screen (iOS customizable
 *  buttons / Android 17 quick shortcuts). */
export type LockShortcutKind = "flashlight" | "camera" | "wallet" | "dnd" | "none";
/** Lock-screen widget kind (iOS widgets below the clock / Android At a Glance). */
export type LockWidgetKind = "weather" | "battery" | "activity" | "calendar";
/** Now Playing card template: classic media player or a Live Activity style
 *  (sports score, delivery tracking, flight progress). */
export type NowPlayingTemplate = "music" | "sports" | "delivery" | "flight";

/** On-screen UI decoration drawn above the media: status bar, lock-screen
 *  clock/date, home dock, home indicator. All flags live in one object so the
 *  renderers (CSS preview, canvas, SVG, HTML) share a single source of truth. */
export interface ScreenChrome {
  /** Master switch; when false no decoration is drawn. */
  enabled: boolean;
  style: ScreenChromeStyle;
  theme: ScreenChromeTheme;
  /** Top status bar (time + signal/wifi/battery glyphs). */
  showStatusBar: boolean;
  /** Battery charge level, 0–100. Absent/null renders the legacy 55% fill. */
  batteryLevel?: number | null;
  /** Battery percentage number inside the battery glyph (iOS 16+ style). */
  showBatteryPercentage?: boolean;
  /** Charging state: green fill with a lightning bolt in the glyph. */
  batteryCharging?: boolean;
  /** At a Glance weather suffix in the Android lock date line
   *  ("Tuesday, August 4 · ⛅ 72°", Pixel style). */
  showGlanceWeather?: boolean;
  /** Large centered clock (lock style). */
  showClock: boolean;
  /** Date line under the clock (lock style). */
  showDate: boolean;
  /** Lock-screen notification cards (lock style). */
  showNotifications: boolean;
  /** Flashlight/camera shortcut circles on the lock screen (iOS only). */
  showLockShortcuts: boolean;
  /** Home dock with app icons (home style). */
  showDock: boolean;
  /** Home indicator pill at the bottom of the screen. */
  showHomeIndicator: boolean;
  /** Clock text, e.g. "9:41". */
  time: string;
  /** Date text under the clock, e.g. "Tuesday, August 4". */
  date: string;
  /** OS family the chrome belongs to; gates iOS-only decoration (home
   *  indicator, dock) and the mobile status bar so Android/desktop frames
   *  don't get iOS UI. Defaults to "ios" when not specified. */
  os?: "ios" | "android" | "desktop";
  /** Lock-screen large clock size as a fraction of the screen height.
   *  Absent/null means the default 0.105. Range [0.04, 0.25]. */
  clockSizeFactor?: number | null;
  /** Lock-screen clock/date vertical position as a fraction of the screen
   *  height (the clock's top edge). Absent/null means the default 0.175.
   *  Range [0.08, 0.5]. */
  clockYFactor?: number | null;
  /** Optional hex color override for the lock-screen clock/date text. Absent or
   *  null derives the color from the chrome theme (dark → white, light → black). */
  clockColor?: string | null;
  /** Optional hex color override for the home-dock background. Absent or null
   *  derives the translucent white/black dock from the chrome theme. */
  dockBackground?: string | null;
  /** Optional per-icon colors for the home dock (4 entries). Absent or null
   *  uses the default SCREEN_CHROME_DOCK_COLORS palette. */
  dockColors?: string[] | null;
  /** Optional custom dock icons (label + tile color + optional emoji glyph).
   *  Absent/null renders the plain colored tiles; when set each entry becomes
   *  a labeled launcher tile with an optional emoji. */
  dockIcons?: Array<{ label: string; color: string; emoji?: string }> | null;
  /** Optional custom Android home-grid app icons (label + tile color + optional
   *  emoji glyph). Absent/null renders the default 4×5 grid; when set the first
   *  up-to-20 entries drive the grid cells. */
  androidGridIcons?: Array<{ label: string; color: string; emoji?: string }> | null;
  /** Optional Android home app-grid column count (default 4, range [3,5]).
   *  Absent/null uses this default. */
  gridCols?: number | null;
  /** Optional Android home app-grid row count (default 5, range [4,6]).
   *  Absent/null uses this default. */
  gridRows?: number | null;
  /** Optional Android home app folders (label + tile color). Each occupies the
   *  last grid cells; the app icons fill the remaining leading cells. Absent/null
   *  draws only app icons. */
  folders?: Array<{ label: string; color: string }> | null;
  /** Optional Android home widgets (clock / weather). The first rows of the app
   *  grid are reserved for them and the app icons shift down below. Absent/null
   *  draws only the app grid without widgets. */
  widgets?: Array<{ type: "clock" | "weather" }> | null;
  /** Notification cards stacked under the lock clock. Absent/null uses the
   *  default Messages/Calendar pair; when set, each entry drives a card's app
   *  name, subtitle and icon color. */
  notifications?: Array<{ app: string; subtitle: string; color: string }> | null;
  /** Lock-clock font weight, 100–900. Absent/null uses the platform default
   *  (thin 200 on iOS). Mirrors the iOS Font & Color weight slider. */
  clockWeight?: number | null;
  /** Lock-clock typeface. Absent/null uses the system font. */
  clockFont?: LockClockFont | null;
  /** Lock-clock arrangement. Absent/null renders the large centered clock;
   *  "compact" renders the iOS 27-style small clock row at the top. */
  clockLayout?: LockClockLayout | null;
  /** Liquid-glass translucency (0..1) for lock cards, widgets and the Now
   *  Playing card (iOS 27 Appearance → Liquid Glass slider). Absent/null uses
   *  the theme default (0.62 dark / 0.72 light). */
  glassOpacity?: number | null;
  /** Wallpaper dim (0..0.7) painted behind the lock chrome for legibility.
   *  Absent/null (or 0) paints no dim so the wallpaper stays untouched. */
  lockDim?: number | null;
  /** Lock notification arrangement. Absent/null renders full cards. */
  notificationStyle?: LockNotificationStyle | null;
  /** iOS Now Playing / Android media card on the lock screen. */
  showNowPlaying?: boolean;
  /** Track title shown in the Now Playing card. */
  nowPlayingTitle?: string | null;
  /** Artist line shown in the Now Playing card. */
  nowPlayingArtist?: string | null;
  /** Artwork tile color for the Now Playing card. */
  nowPlayingArtColor?: string | null;
  /** Now Playing card template. Absent/null renders the classic media player. */
  nowPlayingTemplate?: NowPlayingTemplate | null;
  /** Trailing details line for Live Activity templates (e.g. "Q3 · 4:32",
   *  "12 min away", "UA 214"), right-aligned on the title row. Ignored by
   *  the music template. */
  nowPlayingMeta?: string | null;
  /** Progress fill 0..1 for the card's progress bar. Absent/null uses the
   *  legacy 0.38 fill. */
  nowPlayingProgress?: number | null;
  /** Bottom "swipe to open" hint above the home indicator. */
  showLockHint?: boolean;
  /** Custom hint text. Absent/null uses the OS default ("Swipe up to open"
   *  on iOS, "Swipe to unlock" on Android). */
  lockHintText?: string | null;
  /** Padlock icon at the top of the lock screen. */
  showLockIcon?: boolean;
  /** Left corner shortcut action. Absent/null means flashlight. */
  lockShortcutLeft?: LockShortcutKind | null;
  /** Right corner shortcut action. Absent/null means camera. */
  lockShortcutRight?: LockShortcutKind | null;
  /** Lock-screen widgets row under the clock (iOS widgets / At a Glance).
   *  At most 3 are rendered; absent/null renders none. */
  lockWidgets?: Array<{ type: LockWidgetKind }> | null;
}
export type MediaType = "none" | "image" | "video";
export type VideoQuality = "low" | "medium" | "high";
export type WatermarkPosition = "bottom-right" | "bottom-left" | "top-right" | "top-left";
export type LayoutPreset = "grid" | "fan" | "cascade" | "masonry" | "stack";

/** Formats offered by the export dialog (raster, vector, video, batch zip). */
export type ExportFormat = "png" | "jpeg" | "webp" | "avif" | "svg" | "html" | "mp4" | "webm" | "gif" | "webpAnim" | "pdf" | "zip" | "zipVideo";

/** A named snapshot of export-dialog settings (format + scale/size), stored
 *  outside the scene in localStorage so it survives reloads and projects. */
export interface ExportPreset {
  id: string;
  label: string;
  format: ExportFormat;
  scale: 1 | 2 | 4;
  /** Absolute pixel size; null when the preset uses the scale control. */
  customSize: ExportSize | null;
}

/** Absolute pixel dimensions for a custom-size export. When set, it overrides
 *  the 1×/2×/4× scale control for raster formats (PNG, WebP, MP4, WebM). */
export interface ExportSize {
  width: number;
  height: number;
}

/** Orientation of a device frame instance. "landscape" rotates a portrait
 *  skin (phone lying sideways) 90° clockwise; the frame box swaps its
 *  aspect ratio while the skin and media inside rotate together. */
export type FrameOrientation = "portrait" | "landscape";

/** One device frame instance in a multi-frame scene. When frameInstances exists,
 *  it takes precedence over scene.frame (which becomes legacy/single-frame mode). */
export interface FrameInstance {
  id: string;
  /** Device frame type. */
  frame: MockupFrame;
  /** Position as fraction of canvas (0..1). For a grid: x = (i / (n-1)) for n items. */
  x: number;
  y: number;
  /** Size multiplier relative to the base frame (0.5 = half size, 1 = default, 2 = double). */
  scale: number;
  /** Optional layer to render inside this frame; if omitted, uses active layer. */
  layerId: string | null;
  /** Portrait (default) or rotated 90° landscape. Absent = portrait. */
  orientation?: FrameOrientation;
  /** Body material / finish; absent = graphite (the default skin). */
  material?: FrameMaterial;
  /** Per-device on-screen chrome override (status bar, lock clock, dock). When
   *  omitted the instance inherits the scene-level `screen` default. Stored
   *  separately from the scene so each device can have its own decoration. */
  screen?: ScreenChrome;
  /** Per-device floor reflection under the device. When omitted the instance
   *  inherits the scene-level `floorReflection` default. */
  floorReflection?: boolean;
}

/** A user-uploaded SVG device skin. Rendered as an overlay frame whose
 *  transparent screen area is expressed as a cutout in viewBox units. */
export interface CustomFrame {
  /** Stable id for this custom frame. */
  id: string;
  /** data: URL of the uploaded SVG skin. */
  asset: string;
  /** Display name (source filename). */
  name: string;
  /** The SVG's viewBox size, used to map cutout coordinates to frame
   *  percentages at any rendered size. */
  viewBox: { w: number; h: number };
  /** Transparent screen cutout in viewBox units. */
  cutout: { x: number; y: number; w: number; h: number; rx: number };
}

/** A pre-built scene layout combining frame type, background, style, and
 *  optional multi-device arrangement. Applied with one click; media is never
 *  stored in the template. */
export interface SceneTemplate {
  id: string;
  /** Translation key for the template name. */
  nameKey: string;
  /** Scene-appearance fields merged on top of the current scene. */
  scenePatch: Partial<EditorScene>;
  /** Recommended frame type for single-frame templates. */
  frame: MockupFrame;
  /** Optional pre-configured frame instances for multi-device layouts.
   *  The `id` field is regenerated on apply. */
  frameInstances?: Array<Omit<FrameInstance, "id">>;
}

/** Subset of MediaLayer fields that can be transformed together across a
 *  multi-selection (group transform). */
export type LayerTransformPatch = Partial<
  Pick<MediaLayer, "zoom" | "mediaOffsetX" | "mediaOffsetY" | "rotation" | "opacity" | "brightness" | "contrast" | "saturate" | "blur" | "grayscale">
>;

/** Content kind of a layer: "media" (default) renders the uploaded image/video,
 *  "text" renders styled text filling the frame's screen. Absent = "media" so
 *  scenes saved before text layers stay valid without migration. */
export type LayerKind = "media" | "text";

/** A single media item stacked inside the mockup frame. Each layer owns its
 *  own transform, animation and (for video) playback/trim settings. */
export interface MediaLayer {
  id: string;
  /** Content kind; absent means "media". */
  kind?: LayerKind;
  /** Group id shared among grouped layers. `null` or absent = ungrouped. */
  groupId?: string | null;
  mediaUrl: string | null;
  mediaType: MediaType;
  mediaName: string | null;
  /** Text content for kind === "text"; newlines split lines. */
  textContent?: string;
  /** Text fill color, any CSS color. */
  textColor?: string;
  /** Font size as a fraction of the screen height, [0.01, 0.6]. */
  textSize?: number;
  /** Horizontal alignment of the text block inside the screen. */
  textAlign?: TextAlign;
  /** Text font weight (default "bold", matching annotations). */
  fontWeight?: FontWeight;
  /** Font family for text layers. Falls back to "Inter, system-ui, sans-serif". */
  fontFamily?: string;
  /** When true the layer is omitted from the preview and export. */
  hidden: boolean;
  /** Base scale of this layer (frame-wide zoom is applied on top in preview). */
  zoom: number;
  /** Media pan inside the frame, as a fraction of half the frame size. Range [-1, 1]. */
  mediaOffsetX: number;
  mediaOffsetY: number;
  /** How the media fills the frame: cover (fill/crop) or contain (fit/letterbox). */
  mediaFit: "cover" | "contain";
  /** Rotation of the media inside the frame, in degrees (clockwise). */
  rotation?: number;
  /** Brightness of the media in percent, 0–200 (100 = unchanged). Absent
   *  means unchanged, matching `buildLayerFilterCss` neutral defaults. */
  brightness?: number;
  /** Contrast of the media in percent, 0–200 (100 = unchanged). */
  contrast?: number;
  /** Saturation of the media in percent, 0–200 (100 = unchanged). */
  saturate?: number;
  /** Gaussian blur applied to the media, in px, 0–20 (0 = sharp). */
  blur?: number;
  /** Grayscale amount in percent, 0–100 (0 = full color). */
  grayscale?: number;
  /** Opacity of the media inside the frame, percent 0–100 (100 = opaque).
   *  Applies to the media only — bezel, chrome and glare stay unaffected. */
  opacity?: number;
  /** When true the layer rejects edits (media swap, transforms, filters,
   *  removal). Visibility toggle and duplication stay available. */
  locked?: boolean;
  /** Foreground subject cutout (transparent PNG data URL) for the iOS-style
   *  depth effect: painted over the lock clock but under notifications.
   *  Absent/null means no cached cutout (regenerated on demand). */
  depthCutoutUrl?: string | null;
  /** Depth effect enabled for this layer. Only renders when a cutout is
   *  cached in `depthCutoutUrl`. */
  depthEnabled?: boolean;
  animationPreset: AnimationPreset;
  /** Easing curve between animation keyframes (default "easeInOut"). */
  animationEasing?: AnimationEasing;
  /** One-shot entrance animation played when the layer becomes visible. */
  entranceAnimation?: EntranceAnimation;
  /** Duration of the entrance animation in ms, [200, 2000] (default 600). */
  entranceDuration?: number;
  /** CSS mix-blend-mode for compositing this layer over layers below. */
  blendMode?: BlendMode;
  videoMuted: boolean;
  videoLoop: boolean;
  videoAutoplay: boolean;
  videoPosterTime: number;
  videoDuration: number;
  videoTrimStart: number;
  videoTrimEnd: number;
  videoQuality: VideoQuality;
  /** Playback speed of the layer's video, 0.5–2 (1 = native). Affects the
   *  live preview, the recorded export length and the HTML embed. */
  playbackSpeed?: number;
}

export interface EditorScene {
  layers: MediaLayer[];
  /** The layer targeted by scene-level zoom/position/video controls. */
  activeLayerId: string | null;
  frame: MockupFrame;
  /** Material / finish for the single-frame mode device (instance frames carry their own). */
  frameMaterial?: FrameMaterial;
  /** Multiple device frames in a grid. When present, overrides scene.frame (single-frame mode). */
  frameInstances: FrameInstance[];
  /** User-uploaded SVG device skin used when frame === "custom". */
  customFrame: CustomFrame | null;
  stylePreset: StylePreset;
  shadowOpacity: number;
  borderRadius: number;
  /** 3D tilt of the mockup around the vertical axis (left/right), degrees in [-25, 25]. */
  tiltX: number;
  /** 3D tilt of the mockup around the horizontal axis (up/down), degrees in [-25, 25]. */
  tiltY: number;
  backgroundMode: BackgroundMode;
  backgroundColor: string;
  gradientFrom: string;
  gradientTo: string;
  /** Middle stop for 3-stop gradients; optional. */
  gradientVia: string | null;
  /** Gradient type: linear (angle-driven) or radial (center-driven). */
  gradientType: GradientType;
  gradientAngle: number;
  /** Pattern preset id when backgroundMode is "pattern". */
  patternId: PatternId | null;
  /** data: URL of an uploaded background image, or null when none. */
  backgroundImageUrl: string | null;
  /** Blur radius (px) applied to the background image. Range [0, 40]. */
  backgroundBlur: number;
  /** data: URL of an uploaded background audio track, or null when none. */
  backgroundAudioUrl: string | null;
  /** Original filename of the background audio, for display. */
  backgroundAudioName: string | null;
  /** Linear fade-in applied to the background audio at export start, seconds 0–10. */
  audioFadeIn: number;
  /** Linear fade-out applied to the background audio at export end, seconds 0–10. */
  audioFadeOut: number;
  watermarkText: string;
  watermarkEnabled: boolean;
  watermarkPosition: WatermarkPosition;
  watermarkSize: number;
  /** data: URL of an uploaded logo watermark, or null. When set, renderers
   *  draw the image instead of the text watermark (height = watermarkSize). */
  watermarkImageUrl: string | null;
  aspectRatio: string;
  /** Length of one animation loop (preview, video, HTML), in ms. */
  animationDurationMs: number;
  /** Screen decoration (status bar, lock/home chrome) drawn over the media. */
  screen: ScreenChrome;
  /** Subtle diagonal light sweep over the screen media (shots.so-style). */
  screenGlare: boolean;
  /** Mirrored, fading copy of the device below its bottom edge. */
  floorReflection: boolean;
  /** URL shown in the browser frame's address bar (frame "browser"). */
  browserUrl: string;
  /** Toolbar theme for the browser frame's address bar. */
  browserChromeTheme: "light" | "dark";
  /** Non-media overlays (text, arrows, rectangles) drawn above the mockup. */
  annotations: Annotation[];
}

/** A named set of scene-appearance settings (frame, frame style, background,
 *  shadow, watermark). Intentionally excludes media layers so applying a
 *  preset restyles the mockup without discarding the user's uploaded media. */
export interface SceneStylePreset {
  id: string;
  frame: MockupFrame;
  stylePreset: StylePreset;
  backgroundMode: BackgroundMode;
  backgroundColor: string;
  gradientFrom: string;
  gradientTo: string;
  /** Middle stop for 3-stop gradients. */
  gradientVia: string | null;
  /** Gradient type: linear (angle-driven) or radial (center-driven). */
  gradientType: GradientType;
  shadowOpacity: number;
  borderRadius: number;
  watermarkEnabled: boolean;
  watermarkText: string;
  watermarkPosition: WatermarkPosition;
  watermarkSize: number;
}

/** A self-contained editor project: a named scene plus bookkeeping. Projects
 *  live in localStorage and can be exported/imported as JSON files. */
export interface Project {
  id: string;
  name: string;
  scene: EditorScene;
  /** Epoch ms of the last edit, used for the "updated" label and sorting. */
  updatedAt: number;
  /** When set, the project is in the trash (soft-deleted). */
  deletedAt?: number;
}

/** A searchable command shown in the command palette. */
export interface Command {
  id: string;
  label: string;
  description?: string;
  shortcut?: string;
  keywords: string[];
  category: string;
  action: () => void;
  disabled?: boolean;
}

