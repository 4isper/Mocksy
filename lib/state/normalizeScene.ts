import type {
  Annotation,
  AnnotationType,
  AnimationEasing,
  BackgroundMode,
  CustomFrame,
  EditorScene,
  EntranceAnimation,
  BlendMode,
  FrameInstance,
  GradientType,
  NowPlayingTemplate,
  LockClockFont,
  LockClockLayout,
  LockNotificationStyle,
  LockShortcutKind,
  LockWidgetKind,
  MediaLayer,
  MediaType,
  MockupFrame,
  PatternId,
  ScreenChrome,
  ScreenChromeStyle,
  ScreenChromeTheme,
  StylePreset
} from "@/lib/types/editor";
import { ALL_FRAMES, ANIMATION_PRESETS, FRAME_SCALE_MAX, FRAME_SCALE_MIN, frameOs } from "@/lib/render/frames";
import { LAYER_FILTER_DEFAULTS, LAYER_ZOOM } from "@/lib/render/layerFilters";
import { OVERLAY_POS_MAX, OVERLAY_POS_MIN, OVERLAY_SIZE_MAX, OVERLAY_SIZE_MIN } from "@/lib/render/overlayBounds";
// Import from the defining module, not the editorStore barrel: initialScene is
// mutated after its first assignment (activeLayerId is set a line later), and
// a re-exported snapshot can drop fields in Turbopack's server bundles.
import { initialScene } from "@/lib/state/editorScene";
import { nextAnnotationId, nextFrameInstanceId, nextLayerId } from "@/lib/state/ids";

const FRAMES = ALL_FRAMES;
const STYLE_PRESETS: StylePreset[] = ["default", "glassLight", "glassDark", "outline"];
const BACKGROUND_MODES: BackgroundMode[] = ["transparent", "solid", "gradient", "image", "pattern"];
const GRADIENT_TYPES: GradientType[] = ["linear", "radial"];
const PATTERN_IDS: PatternId[] = ["dots", "grid", "diagonal", "noise", "plus", "cross", "triangle"];
const MEDIA_TYPES: MediaType[] = ["none", "image", "video"];
const MEDIA_FITS = ["cover", "contain"] as const;
const ANIMATIONS = ANIMATION_PRESETS;
const ANIMATION_EASINGS: AnimationEasing[] = ["linear", "easeInOut", "easeOut", "bounce", "spring"];
const ENTRANCE_ANIMATIONS: EntranceAnimation[] = ["none", "fadeIn", "slideUp", "slideDown", "slideLeft", "slideRight", "scaleUp"];
const BLEND_MODES: BlendMode[] = ["normal", "multiply", "screen", "overlay", "soft-light", "hard-light", "color-dodge", "color-burn", "difference", "exclusion", "hue", "saturation", "color", "luminosity"];
const ANNOTATION_TYPES: AnnotationType[] = ["text", "arrow", "rect", "circle", "blur"];
const SCREEN_CHROME_STYLES: ScreenChromeStyle[] = ["lock", "home", "statusBar"];
const SCREEN_CHROME_THEMES: ScreenChromeTheme[] = ["dark", "light"];
const LOCK_CLOCK_FONTS: LockClockFont[] = ["system", "rounded", "serif", "mono"];
const LOCK_CLOCK_LAYOUTS: LockClockLayout[] = ["large", "compact"];
const LOCK_NOTIFICATION_STYLES: LockNotificationStyle[] = ["cards", "stack", "icons", "count"];
const LOCK_SHORTCUT_KINDS: LockShortcutKind[] = ["flashlight", "camera", "wallet", "dnd", "none"];
const LOCK_WIDGET_KINDS: LockWidgetKind[] = ["weather", "battery", "activity", "calendar"];
const NOW_PLAYING_TEMPLATES: NowPlayingTemplate[] = ["music", "sports", "delivery", "flight"];

// Caps on attacker-controlled collection sizes. A crafted share URL could
// otherwise carry a million-item `layers`/`annotations` array and freeze the
// tab during normalization — these bound that without affecting real scenes.
const MAX_LAYERS = 200;
const MAX_ANNOTATIONS = 500;
const MAX_FRAME_INSTANCES = 100;

/** Normalizes the on-screen decoration, falling back to defaults per flag. */
export function normalizeScreenChrome(raw: unknown, fallback: ScreenChrome = initialScene.screen, frame: MockupFrame = initialScene.frame): ScreenChrome {
  if (!raw || typeof raw !== "object") return { ...fallback, os: frameOs(frame) };
  const r = raw as Record<string, unknown>;
  return {
    enabled: r.enabled === true,
    style: pick(r.style, SCREEN_CHROME_STYLES, fallback.style),
    theme: pick(r.theme, SCREEN_CHROME_THEMES, fallback.theme),
    showStatusBar: r.showStatusBar !== false,
    batteryLevel: numOrNull(r.batteryLevel, 0, 100, true),
    showBatteryPercentage: r.showBatteryPercentage === true,
    batteryCharging: r.batteryCharging === true,
    showGlanceWeather: r.showGlanceWeather === true,
    showClock: r.showClock !== false,
    showDate: r.showDate !== false,
    showNotifications: r.showNotifications === true,
    showLockShortcuts: r.showLockShortcuts !== false,
    showDock: r.showDock !== false,
    showHomeIndicator: r.showHomeIndicator !== false,
    time: str(r.time, fallback.time) ?? fallback.time,
    date: str(r.date, fallback.date) ?? fallback.date,
    os: pick(r.os, ["ios", "android", "desktop"] as const, frameOs(frame)),
    clockSizeFactor: num(r.clockSizeFactor, fallback.clockSizeFactor ?? 0.105, 0.04, 0.25),
    clockYFactor: num(r.clockYFactor, fallback.clockYFactor ?? 0.175, 0.08, 0.5),
    clockColor: colorStr(r.clockColor, null),
    dockBackground: colorStr(r.dockBackground, null),
    dockColors: Array.isArray(r.dockColors)
      ? r.dockColors.slice(0, 4).map((c) => colorStr(c, null) ?? "#30d158")
      : null,
    dockIcons: Array.isArray(r.dockIcons)
      ? r.dockIcons.slice(0, 4).map((item) => {
          const d = item as Record<string, unknown>;
          return {
            label: str(d.label, "") ?? "",
            color: colorStr(d.color, null) ?? "#0a84ff",
            emoji: typeof d.emoji === "string" ? d.emoji.slice(0, 4) : undefined
          };
        })
      : null,
    androidGridIcons: Array.isArray(r.androidGridIcons)
      ? r.androidGridIcons.slice(0, 20).map((item) => {
          const g = item as Record<string, unknown>;
          return {
            label: str(g.label, "") ?? "",
            color: colorStr(g.color, null) ?? "#1a73e8",
            emoji: typeof g.emoji === "string" ? g.emoji.slice(0, 4) : undefined
          };
        })
      : null,
    gridCols: typeof r.gridCols === "number" ? clampInt(r.gridCols, 3, 5) : null,
    gridRows: typeof r.gridRows === "number" ? clampInt(r.gridRows, 4, 6) : null,
    folders: Array.isArray(r.folders)
      ? r.folders.slice(0, 8).map((item) => {
          const f = item as Record<string, unknown>;
          return {
            label: str(f.label, "") ?? "",
            color: colorStr(f.color, null) ?? "#3a4a5a"
          };
        })
      : null,
    widgets: Array.isArray(r.widgets)
      ? r.widgets
          .slice(0, 2)
          .map((item) => {
            const w = item as Record<string, unknown>;
            return { type: w.type === "weather" ? ("weather" as const) : ("clock" as const) };
          })
      : null,
    notifications: Array.isArray(r.notifications)
      ? r.notifications.slice(0, 4).map((item) => {
          const n = item as Record<string, unknown>;
          return {
            app: str(n.app, "") ?? "",
            subtitle: str(n.subtitle, "") ?? "",
            color: colorStr(n.color, null) ?? "#0a84ff"
          };
        })
      : null,
    clockWeight: numOrNull(r.clockWeight, 100, 900, true),
    clockFont: pickOrNull(r.clockFont, LOCK_CLOCK_FONTS),
    clockLayout: pickOrNull(r.clockLayout, LOCK_CLOCK_LAYOUTS),
    glassOpacity: numOrNull(r.glassOpacity, 0, 1),
    lockDim: numOrNull(r.lockDim, 0, 0.7),
    notificationStyle: pickOrNull(r.notificationStyle, LOCK_NOTIFICATION_STYLES),
    showNowPlaying: r.showNowPlaying === true,
    nowPlayingTitle: cappedStr(r.nowPlayingTitle, 60),
    nowPlayingArtist: cappedStr(r.nowPlayingArtist, 60),
    nowPlayingArtColor: colorStr(r.nowPlayingArtColor, null),
    nowPlayingTemplate: pickOrNull(r.nowPlayingTemplate, NOW_PLAYING_TEMPLATES),
    nowPlayingMeta: cappedStr(r.nowPlayingMeta, 40),
    nowPlayingProgress: numOrNull(r.nowPlayingProgress, 0, 1),
    showLockHint: r.showLockHint === true,
    lockHintText: cappedStr(r.lockHintText, 80),
    showLockIcon: r.showLockIcon === true,
    lockShortcutLeft: pickOrNull(r.lockShortcutLeft, LOCK_SHORTCUT_KINDS),
    lockShortcutRight: pickOrNull(r.lockShortcutRight, LOCK_SHORTCUT_KINDS),
    lockWidgets: Array.isArray(r.lockWidgets)
      ? (() => {
          const list = r.lockWidgets
            .slice(0, 3)
            .map((item) => {
              const w = (item ?? {}) as Record<string, unknown>;
              return LOCK_WIDGET_KINDS.includes(w.type as LockWidgetKind)
                ? { type: w.type as LockWidgetKind }
                : null;
            })
            .filter((w): w is { type: LockWidgetKind } => w !== null);
          return list.length > 0 ? list : null;
        })()
      : null
  };
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** Nullable variant of pick: unknown values yield null instead of a fallback. */
function pickOrNull<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return allowed.includes(value as T) ? (value as T) : null;
}

/** Nullable numeric field: a finite number is clamped (and optionally
 *  rounded) to [min, max]; anything else yields null (field absent). */
function numOrNull(value: unknown, min: number, max: number, round = false): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const clamped = Math.min(max, Math.max(min, value));
  return round ? Math.round(clamped) : clamped;
}

/** Nullable short-text field (track titles, hint labels): a non-empty string
 *  capped at `max` chars; anything else yields null. */
function cappedStr(value: unknown, max: number): string | null {
  return typeof value === "string" && value.length > 0 ? value.slice(0, max) : null;
}

function num(value: unknown, fallback: number, min: number, max: number): number {
  // null/false/"" coerce to 0 via Number() — finite, so the fallback would
  // never apply. They are "missing field" signals for untrusted payloads
  // (e.g. "opacity": null must stay 100, not become an invisible layer), so
  // short-circuit before the coercion.
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return fallback;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/** Normalizes an optional integer field (e.g. grid dimensions): a valid number
 *  is rounded and clamped to [min, max]; anything else yields null. */
function clampInt(value: unknown, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.round(Math.min(max, Math.max(min, value)));
}

function str(value: unknown, fallback: string | null): string | null {
  return typeof value === "string" && value.length > 0 ? value : fallback;
}

// Color fields are embedded verbatim into inline styles and generated SVG/HTML
// attributes (e.g. fill="…" in the text-layer SVG), so an arbitrary string from
// a share URL could break out of the attribute and inject markup. Only strict
// CSS color notations — hex and rgb()/rgba() with plain numeric components —
// pass through; anything else falls back like a missing field.
const CSS_COLOR_RE = /^(?:#[0-9a-f]{3}|#[0-9a-f]{4}|#[0-9a-f]{6}|#[0-9a-f]{8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0?\.\d+|1)\s*)?\))$/i;

function colorStr(value: unknown, fallback: string | null): string | null {
  return typeof value === "string" && CSS_COLOR_RE.test(value) ? value : fallback;
}

/** Normalizes one raw annotation-shaped object into a valid Annotation. */
function normalizeAnnotation(raw: unknown, fallback: Annotation): Annotation {
  if (!raw || typeof raw !== "object") return fallback;
  const r = raw as Record<string, unknown>;
  return {
    id: typeof r.id === "string" && r.id.length > 0 ? r.id : nextAnnotationId(),
    // Clamp coordinates to a forgiving range so an out-of-bounds or NaN
    // payload can't push an overlay far off-canvas and break layout.
    type: pick(r.type, ANNOTATION_TYPES, fallback.type),
    x: num(r.x, fallback.x, OVERLAY_POS_MIN, OVERLAY_POS_MAX),
    y: num(r.y, fallback.y, OVERLAY_POS_MIN, OVERLAY_POS_MAX),
    w: num(r.w, fallback.w, OVERLAY_SIZE_MIN, OVERLAY_SIZE_MAX),
    h: num(r.h, fallback.h, OVERLAY_SIZE_MIN, OVERLAY_SIZE_MAX),
    text: str(r.text, fallback.text) ?? "",
    color: colorStr(r.color, fallback.color) ?? fallback.color,
    strokeWidth: num(r.strokeWidth, fallback.strokeWidth, 0, 40),
    fontSize: num(r.fontSize, fallback.fontSize, 8, 200),
    fontFamily: str(r.fontFamily, null) ?? fallback.fontFamily,
    fontWeight: pick(r.fontWeight, ["normal", "bold"] as const, fallback.fontWeight ?? "bold"),
    fontStyle: pick(r.fontStyle, ["normal", "italic"] as const, fallback.fontStyle ?? "normal"),
    textAlign: pick(r.textAlign, ["left", "center", "right"] as const, fallback.textAlign ?? "left"),
    bgColor: colorStr(r.bgColor, null),
    bgPadding: num(r.bgPadding, fallback.bgPadding ?? 0, 0, 100),
    bgRadius: num(r.bgRadius, fallback.bgRadius ?? 0, 0, 200),
    animated: r.animated === true,
    gradientFrom: colorStr(r.gradientFrom, null) ?? undefined,
    gradientTo: colorStr(r.gradientTo, null) ?? undefined,
    gradientVia: colorStr(r.gradientVia, null) ?? undefined,
    gradientType: r.gradientType === "linear" || r.gradientType === "radial" ? r.gradientType : undefined,
    gradientAngle: typeof r.gradientAngle === "number" ? num(r.gradientAngle, 135, 0, 360) : undefined
  };
}

/** Normalizes one raw layer-shaped object (or a legacy single-media payload). */
function normalizeLayer(raw: unknown, fallback: MediaLayer): MediaLayer {
  if (!raw || typeof raw !== "object") return fallback;
  const r = raw as Record<string, unknown>;
  return {
    id: typeof r.id === "string" && r.id.length > 0 ? r.id : nextLayerId(),
    // A layer with no media (the user cleared it, or a stripped demo that the
    // share/project loader chose not to restore) must stay empty. Falling back
    // to the demo data URL here would resurrect the demo phone on every
    // normalize (load, share import, undo) — see shareState for where the demo
    // is restored deliberately.
    kind: pick(r.kind, ["media", "text"] as const, fallback.kind ?? "media"),
    groupId: typeof r.groupId === "string" && r.groupId.length > 0 ? r.groupId : (r.groupId === null ? null : fallback.groupId ?? null),
    // A layer with no media (the user cleared it, or a stripped demo that the
    // share/project loader chose not to restore) must stay empty. Falling back
    // to the demo data URL here would resurrect the demo phone on every
    // normalize (load, share import, undo) — see shareState for where the demo
    // is restored deliberately.
    mediaUrl: str(r.mediaUrl, null),
    mediaType: pick(r.mediaType, MEDIA_TYPES, fallback.mediaType),
    mediaName: str(r.mediaName, fallback.mediaName),
    textContent: str(r.textContent, "") ?? "",
    textColor: colorStr(r.textColor, null) ?? "#ffffff",
    textSize: num(r.textSize, fallback.textSize ?? 0.12, 0.01, 0.6),
    textAlign: pick(r.textAlign, ["left", "center", "right"] as const, fallback.textAlign ?? "center"),
    fontWeight: pick(r.fontWeight, ["normal", "bold"] as const, fallback.fontWeight ?? "bold"),
    fontFamily: str(r.fontFamily, null) ?? undefined,
    hidden: r.hidden === true,
    zoom: num(r.zoom, fallback.zoom, LAYER_ZOOM.min, LAYER_ZOOM.max),
    mediaOffsetX: num(r.mediaOffsetX, fallback.mediaOffsetX, -1, 1),
    mediaOffsetY: num(r.mediaOffsetY, fallback.mediaOffsetY, -1, 1),
    mediaFit: pick(r.mediaFit, MEDIA_FITS, fallback.mediaFit),
    rotation: num(r.rotation, fallback.rotation ?? 0, -180, 180),
    brightness: num(r.brightness, fallback.brightness ?? LAYER_FILTER_DEFAULTS.brightness, 0, 200),
    contrast: num(r.contrast, fallback.contrast ?? LAYER_FILTER_DEFAULTS.contrast, 0, 200),
    saturate: num(r.saturate, fallback.saturate ?? LAYER_FILTER_DEFAULTS.saturate, 0, 200),
    blur: num(r.blur, fallback.blur ?? LAYER_FILTER_DEFAULTS.blur, 0, 20),
    grayscale: num(r.grayscale, fallback.grayscale ?? LAYER_FILTER_DEFAULTS.grayscale, 0, 100),
    opacity: num(r.opacity, fallback.opacity ?? LAYER_FILTER_DEFAULTS.opacity, 0, 100),
    locked: r.locked === true,
    depthCutoutUrl: str(r.depthCutoutUrl, null),
    depthEnabled: r.depthEnabled === true,
    animationPreset: pick(r.animationPreset, ANIMATIONS, fallback.animationPreset),
    animationEasing: pick(r.animationEasing, ANIMATION_EASINGS, fallback.animationEasing ?? "easeInOut"),
    entranceAnimation: pick(r.entranceAnimation, ENTRANCE_ANIMATIONS, fallback.entranceAnimation ?? "none"),
    entranceDuration: num(r.entranceDuration, fallback.entranceDuration ?? 600, 200, 2000),
    blendMode: pick(r.blendMode, BLEND_MODES, fallback.blendMode ?? "normal"),
    videoMuted: r.videoMuted !== false,
    videoLoop: r.videoLoop !== false,
    videoAutoplay: r.videoAutoplay !== false,
    videoPosterTime: num(r.videoPosterTime, fallback.videoPosterTime, 0, 1e6),
    videoDuration: num(r.videoDuration, fallback.videoDuration, 0, 1e6),
    videoTrimStart: num(r.videoTrimStart, fallback.videoTrimStart, 0, 1e6),
    videoTrimEnd: num(r.videoTrimEnd, fallback.videoTrimEnd, 0, 1e6),
    videoQuality: pick(r.videoQuality, ["low", "medium", "high"], fallback.videoQuality),
    playbackSpeed: num(r.playbackSpeed, fallback.playbackSpeed ?? 1, 0.5, 2)
  };
}

/** Normalizes one raw custom frame payload into a valid CustomFrame, or null
 *  when the payload is missing or unusable (no data: asset / invalid viewBox). */
function normalizeCustomFrame(raw: unknown): CustomFrame | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const asset = str(r.asset, null);
  const vb = (r.viewBox ?? {}) as Record<string, unknown>;
  const vbW = num(vb.w, 0, 1, 100000);
  const vbH = num(vb.h, 0, 1, 100000);
  if (!asset || vbW <= 0 || vbH <= 0) return null;
  const cutout = (r.cutout ?? {}) as Record<string, unknown>;
  return {
    id: str(r.id, null) ?? `custom-${Date.now()}`,
    asset,
    name: str(r.name, null) ?? "Custom frame",
    viewBox: { w: vbW, h: vbH },
    cutout: {
      x: num(cutout.x, 0, 0, vbW),
      y: num(cutout.y, 0, 0, vbH),
      w: num(cutout.w, vbW, 1, vbW),
      h: num(cutout.h, vbH, 1, vbH),
      rx: num(cutout.rx, 0, 0, Math.max(vbW, vbH))
    }
  };
}

/** Normalizes one raw frame instance into a valid FrameInstance. */
function normalizeFrameInstance(raw: unknown, fallback: FrameInstance, sceneScreen: ScreenChrome): FrameInstance {
  if (!raw || typeof raw !== "object") return fallback;
  const r = raw as Record<string, unknown>;
  return {
    id: typeof r.id === "string" && r.id.length > 0 ? r.id : nextFrameInstanceId(),
    frame: pick(r.frame, FRAMES, fallback.frame),
    x: num(r.x, fallback.x, OVERLAY_POS_MIN, OVERLAY_POS_MAX),
    y: num(r.y, fallback.y, OVERLAY_POS_MIN, OVERLAY_POS_MAX),
    scale: num(r.scale, fallback.scale, FRAME_SCALE_MIN, FRAME_SCALE_MAX),
    layerId: typeof r.layerId === "string" ? r.layerId : null,
    orientation: r.orientation === "landscape" ? "landscape" : r.orientation === "portrait" ? "portrait" : undefined,
    material: r.material === "silver" || r.material === "white" ? r.material : undefined,
    screen: r.screen != null && typeof r.screen === "object" ? normalizeScreenChrome(r.screen, sceneScreen, r.frame as MockupFrame | undefined) : undefined,
    floorReflection: typeof r.floorReflection === "boolean" ? r.floorReflection : undefined
  };
}

/**
 * Coerces arbitrary parsed input (localStorage / share URL) into a valid
 * EditorScene. Unknown or malformed fields fall back to the initial scene so a
 * corrupted or outdated payload can never crash the editor. Legacy payloads
 * that still carry a top-level `mediaUrl` are migrated into a single layer.
 */
export function normalizeScene(raw: unknown): EditorScene {
  if (!raw || typeof raw !== "object") return { ...initialScene };
  const r = raw as Record<string, unknown>;

  // Migrate a legacy single-media scene into the layers model.
  const fallbackLayer = initialScene.layers[0];
  if (!fallbackLayer) return { ...initialScene };
  const legacyMedia = r.mediaUrl != null ? r : null;
  const rawLayers = Array.isArray(r.layers) ? r.layers.slice(0, MAX_LAYERS) : legacyMedia ? [r] : [];
  const layers = rawLayers.length > 0 ? rawLayers.map((l) => normalizeLayer(l, fallbackLayer)) : [{ ...fallbackLayer }];

  const fallbackFrame: FrameInstance = {
    id: "frame-single",
    frame: initialScene.frame,
    x: 0.5,
    y: 0.5,
    scale: 1,
    layerId: null
  };

  // Validate the uploaded frame before trusting a payload that points at it.
  const customFrame = normalizeCustomFrame(r.customFrame);
  // frame "custom" only makes sense when the custom frame payload survived.
  const frame = customFrame === null && r.frame === "custom"
    ? initialScene.frame
    : pick(r.frame, FRAMES, initialScene.frame);

  // Normalized top-level screen — the default every instance without its own
  // override inherits (and the seed used when an instance override is created).
  const sceneScreen = normalizeScreenChrome(r.screen, initialScene.screen, frame);

  // Trusted active layer: only keep an id that actually names a normalized
  // layer, otherwise fall back to the first layer (never persist a dangling id).
  const activeLayerId = typeof r.activeLayerId === "string" && layers.some((l) => l.id === r.activeLayerId)
    ? r.activeLayerId
    : layers[0]?.id ?? null;

  return {
    layers,
    activeLayerId,
    frame,
    frameMaterial: r.frameMaterial === "silver" || r.frameMaterial === "white" ? r.frameMaterial : undefined,
    frameInstances: Array.isArray(r.frameInstances) && r.frameInstances.length > 0
      ? r.frameInstances.slice(0, MAX_FRAME_INSTANCES).map((fi) => normalizeFrameInstance(fi, fallbackFrame, sceneScreen))
      : [],
    customFrame,
    stylePreset: pick(r.stylePreset, STYLE_PRESETS, initialScene.stylePreset),
    shadowOpacity: num(r.shadowOpacity, initialScene.shadowOpacity, 0, 1),
    borderRadius: num(r.borderRadius, initialScene.borderRadius, 0, 200),
    tiltX: num(r.tiltX, initialScene.tiltX, -25, 25),
    tiltY: num(r.tiltY, initialScene.tiltY, -25, 25),
    backgroundMode: pick(r.backgroundMode, BACKGROUND_MODES, initialScene.backgroundMode),
    backgroundColor: colorStr(r.backgroundColor, initialScene.backgroundColor) ?? initialScene.backgroundColor,
    gradientFrom: colorStr(r.gradientFrom, initialScene.gradientFrom) ?? initialScene.gradientFrom,
    gradientTo: colorStr(r.gradientTo, initialScene.gradientTo) ?? initialScene.gradientTo,
    gradientVia: colorStr(r.gradientVia, initialScene.gradientVia) ?? initialScene.gradientVia,
    gradientType: pick(r.gradientType, GRADIENT_TYPES, initialScene.gradientType),
    gradientAngle: num(r.gradientAngle, initialScene.gradientAngle, 0, 360),
    patternId: r.patternId != null && PATTERN_IDS.includes(r.patternId as PatternId)
      ? (r.patternId as PatternId)
      : initialScene.patternId,
    backgroundImageUrl: str(r.backgroundImageUrl, initialScene.backgroundImageUrl),
    backgroundBlur: num(r.backgroundBlur, initialScene.backgroundBlur, 0, 40),
    backgroundAudioUrl: str(r.backgroundAudioUrl, initialScene.backgroundAudioUrl),
    backgroundAudioName: str(r.backgroundAudioName, initialScene.backgroundAudioName),
    audioFadeIn: num(r.audioFadeIn, initialScene.audioFadeIn, 0, 10),
    audioFadeOut: num(r.audioFadeOut, initialScene.audioFadeOut, 0, 10),
    watermarkText: str(r.watermarkText, initialScene.watermarkText) ?? initialScene.watermarkText,
    watermarkEnabled: r.watermarkEnabled === true,
    aspectRatio: str(r.aspectRatio, initialScene.aspectRatio) ?? initialScene.aspectRatio,
    watermarkPosition: pick(r.watermarkPosition, ["bottom-right", "bottom-left", "top-right", "top-left"], initialScene.watermarkPosition),
    watermarkSize: num(r.watermarkSize, initialScene.watermarkSize, 8, 64),
    watermarkImageUrl: str(r.watermarkImageUrl, initialScene.watermarkImageUrl),
    animationDurationMs: num(r.animationDurationMs, initialScene.animationDurationMs, 500, 20000),
    screen: normalizeScreenChrome(r.screen, initialScene.screen, frame),
    // Clamp the length so a crafted share URL can't bloat the scene with a
    // megabyte-long "URL"; the address bar truncates visually anyway.
    screenGlare: r.screenGlare === true,
    floorReflection: r.floorReflection === true,
    browserUrl: str(r.browserUrl, initialScene.browserUrl)?.slice(0, 200) ?? initialScene.browserUrl,
    browserChromeTheme: r.browserChromeTheme === "dark" ? "dark" : "light",
    annotations: Array.isArray(r.annotations)
      ? r.annotations.slice(0, MAX_ANNOTATIONS).map((a) =>
          normalizeAnnotation(a, {
            id: nextAnnotationId(),
            type: "rect",
            x: 0,
            y: 0,
            w: 0.2,
            h: 0.2,
            text: "",
            color: "#00d9ff",
            strokeWidth: 4,
            fontSize: 48
          })
        )
      : []
  };
}
