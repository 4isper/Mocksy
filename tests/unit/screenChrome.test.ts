import { describe, expect, it, vi } from "vitest";
import { screenChromeElements, screenClockElements, screenOverlayElements, screenChromeSvg, drawScreenChrome, drawScreenClock, drawScreenOverlay, lockClockAnchor, androidGridGeom, ANDROID_GRID_APPS, GRID_ICON_PRESETS, SCREEN_CHROME_DOCK_COLORS, lockClockWeight, lockClockFontFamily, lockClockLayout, lockNotificationStyle, lockGlassAlpha, lockSurfaceBg, lockStackCardBg, lockDimAlpha, lockBatteryLevel, lockShortcutsVisible, lockShortcutKind, lockHintLabel, lockNowPlaying, lockActivityTemplate, lockActivityArt, lockActivityProgress, lockActivityMeta, lockWidgetList, buildChromeScene } from "@/lib/render/screenChrome";
import { frameHasDynamicIsland, getChromeSpec } from "@/lib/render/deviceChrome";
import { frameOs, getFrameSpec, frameViewBox } from "@/lib/render/frames";
import { buildSceneCss } from "@/lib/render/mockupRenderer";
import { DEFAULT_SCREEN_CHROME } from "@/lib/state/editorScene";
import type { ScreenChrome } from "@/lib/types/editor";

const W = 390;
const H = 844;

function chrome(overrides: Partial<ScreenChrome> = {}): ScreenChrome {
  return { ...DEFAULT_SCREEN_CHROME, ...overrides };
}

describe("screenChromeElements", () => {
  it("renders the top scrim and a gradient for every style", () => {
    const out = screenChromeElements(chrome(), W, H, "t");
    expect(out).toContain("<defs>");
    expect(out).toContain('id="t-top"');
    expect(out).toContain("linearGradient");
    expect(out).toContain("fill=\"url(#t-top)\"");
  });

  it("omits the top scrim when nothing is drawn in the top area", () => {
    const homeOnly = screenChromeElements(chrome({ style: "home", showStatusBar: false }), W, H, "t");
    expect(homeOnly).not.toContain("<defs>");
    const lockFlagsOff = screenChromeElements(chrome({ showStatusBar: false, showClock: false, showDate: false }), W, H, "t");
    expect(lockFlagsOff).not.toContain("<defs>");
  });

  it("keeps the scrim when only the clock is visible (status bar off)", () => {
    const out = screenChromeElements(chrome({ showStatusBar: false }), W, H, "t");
    expect(out).toContain("<defs>");
  });

  it("places the lock date above the big clock like iOS", () => {
    const out = screenChromeElements(chrome(), W, H, "t");
    const texts = [...out.matchAll(/<text [^>]*y="([\d.]+)"[^>]*>([^<]+)<\/text>/g)].map((m) => ({
      y: Number(m[1]),
      content: m[2]
    }));
    const sorted = [...texts].sort((a, b) => a.y - b.y);
    expect(sorted).toHaveLength(3);
    const statusBar = sorted[0]!;
    const date = sorted[1]!;
    const clock = sorted[2]!;
    expect(statusBar.content).toBe("9:41");
    expect(statusBar.y).toBeLessThan(H * 0.05);
    expect(date.content).toBe("Tuesday, August 4");
    expect(date.y).toBeGreaterThan(statusBar.y);
    expect(date.y).toBeLessThan(clock.y);
    expect(clock.content).toBe("9:41");
    expect(clock.y).toBeGreaterThan(H * 0.12);
  });

  it("lock style draws status bar time, clock, date, shortcut buttons and home indicator", () => {
    const out = screenChromeElements(chrome(), W, H, "t");
    // status bar time + lock clock + lock date
    expect(out.match(/<text /g)).toHaveLength(3);
    expect(out).toContain("9:41");
    expect(out).toContain("Tuesday, August 4");
    // two shortcut rings + camera lens + the wi-fi dot
    expect(out.match(/<circle /g)).toHaveLength(4);
    // three wi-fi arcs + battery outline + camera lens
    expect(out.match(/fill="none"/g)).toHaveLength(5);
    // home indicator pill
    expect(out).toContain('fill="rgba(255,255,255,0.92)"');
  });

  it("draws flashlight and camera glyphs near the screen edges", () => {
    const out = screenChromeElements(chrome(), W, H, "t");
    // shortcut circles sit at ±0.346w from center (iOS-like edge placement)
    expect(out).toContain('cx="60.1"');
    expect(out).toContain('cx="329.9"');
    // real glyphs instead of placeholder dots: camera body is a g-wide rect
    expect(out).toContain('width="22.3"');
    expect(out).not.toContain('r="12.8"'); // old inner placeholder dot
  });

  it("suppresses the shortcut rings when showLockShortcuts is false", () => {
    const out = screenChromeElements(chrome({ showLockShortcuts: false }), W, H, "t");
    // no flashlight/camera circles: only the wi-fi dot + camera lens remain
    expect(out).not.toContain('cx="60.1"');
    expect(out).not.toContain('cx="329.9"');
  });

  it("honors the per-frame lockShortcuts spec", () => {
    // Pixel frame declares lockShortcuts: false, so iOS lock style draws none
    const out = screenChromeElements(chrome({ style: "lock", os: "ios" }), W, H, "t", "pixel8pro");
    expect(out).not.toContain('cx="60.1"');
    expect(out).not.toContain('cx="329.9"');
    // iPhone shows them
    const ios = screenChromeElements(chrome({ style: "lock", os: "ios" }), W, H, "t", "iphone15");
    expect(ios).toContain('cx="60.1"');
  });

  it("home dock uses an iOS-like corner radius and squircle icons", () => {
    const out = screenChromeElements(chrome({ style: "home" }), W, H, "t");
    const dockH = H * 0.112;
    const dockRx = Math.round(dockH * 0.4 * 10) / 10;
    expect(out).toContain(`rx="${dockRx}"`); // rounded rect, not a capsule
    // Icons are superellipse squircles (paths closing with Z), not plain rects:
    // 4 dock tiles + the 20 default app-grid tiles.
    expect(out.match(/d="M [^"]+ Z"/g)).toHaveLength(24);
    // The squircle outline passes through the first icon's edge midpoints.
    expect(out).toContain("96.7 742.7"); // right-center of the first icon
    expect(out).toContain("67.5 713.5"); // top-center of the first icon
    expect(out).not.toContain(`width="${W * 0.15}"`);
    expect(out).not.toContain(`rx="${dockH / 2}"`);
  });

  it("home style draws the dock icons instead of the clock", () => {
    const out = screenChromeElements(chrome({ style: "home" }), W, H, "t");
    // Status bar time + app-grid labels, but no lock clock or date.
    expect(out).toContain("9:41");
    expect(out).toContain(">Phone</text>");
    for (const color of SCREEN_CHROME_DOCK_COLORS) {
      expect(out).toContain(`fill="${color}"`);
    }
    expect(out).not.toContain("Tuesday, August 4");
  });

  it("ios home renders an app grid with page dots above the dock", () => {
    const out = screenChromeElements(chrome({ style: "home", os: "ios" }), W, H, "t", "iphone15");
    // Grid tiles use the shared app list with labels...
    expect(out).toContain(">Phone</text>");
    expect(out).toContain(">Calendar</text>");
    // ...and three page dots sit above the dock (middle one bright).
    const dots = [...out.matchAll(/<circle cx="([\d.]+)" cy="([\d.]+)" r="3.8" fill="#ffffff" opacity="([\d.]+)"\/>/g)];
    expect(dots).toHaveLength(3);
    expect(dots.map((m) => m[3])).toEqual(["0.4", "1", "0.4"]);
    // Dock tiles carry no labels, like the real OS.
    expect(out).not.toContain(">Mail</text>");
  });

  it("android home renders the glance bar, mic/lens actions and gesture pill", () => {
    const out = screenChromeElements(
      chrome({ style: "home", os: "android", widgets: [{ type: "clock" }] }),
      W, H, "t", "pixel8pro"
    );
    // Transparent At a Glance rows instead of white cards (374.4-wide).
    expect(out).toContain(">Tuesday, Sep 2</text>");
    expect(out).not.toContain('width="374.4"');
    // Mic + Lens actions at the right end of the search pill.
    expect(out).toContain('stroke="#5f6368"');
    // Gesture pill above the bottom edge (0.26w × 0.005h).
    const pill = out.match(/<rect x="144.3" y="([\d.]+)" width="101.4" height="4.2" rx="2.1"/);
    expect(pill).toBeTruthy();
    expect(Number(pill![1])).toBeGreaterThan(H * 0.9);
  });

  it("statusBar style draws neither clock nor dock", () => {
    const out = screenChromeElements(chrome({ style: "statusBar" }), W, H, "t");
    expect(out.match(/<text /g)).toHaveLength(1);
    expect(out).not.toContain("Tuesday, August 4");
  });

  it("respects the showStatusBar flag", () => {
    const out = screenChromeElements(chrome({ showStatusBar: false }), W, H, "t");
    // no battery body when the status bar is hidden
    expect(out).not.toContain('width="11.1"');
    const bare = screenChromeElements(chrome({ style: "statusBar", showStatusBar: false, showHomeIndicator: false }), W, H, "t");
    expect(bare).not.toContain('fill="none"');
  });

  it("keeps signal bars below the battery height", () => {
    const out = screenChromeElements(chrome({ style: "statusBar" }), W, H, "t");
    const batteryH = H * 0.015;
    const barHeights = [...out.matchAll(/width="2\.9" height="([\d.]+)"/g)].map((m) => Number(m[1]));
    expect(barHeights).toHaveLength(4);
    for (const bh of barHeights) {
      expect(bh).toBeLessThan(batteryH);
    }
    expect(Math.max(...barHeights)).toBeGreaterThan(batteryH * 0.3);
  });

  it("sizes the status bar time like iOS and separates the signal bars", () => {
    const out = screenChromeElements(chrome({ style: "statusBar" }), W, H, "t");
    // ~17.7px at 390×844, matching the real ~17pt status bar font
    expect(out).toContain('font-size="17.7"');
    const xs = [...out.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="2\.9"/g)].map((m) => Number(m[1]));
    expect(xs).toHaveLength(4);
    const sorted = [...xs].sort((a, b) => a - b);
    // pitch must exceed the bar width so bars never touch
    expect(sorted[1]! - sorted[0]!).toBeGreaterThan(3.5);
    expect(sorted[2]! - sorted[1]!).toBeGreaterThan(3.5);
    expect(sorted[3]! - sorted[2]!).toBeGreaterThan(3.5);
  });

  it("keeps the android triangle within the battery height", () => {
    const out = screenChromeElements(chrome({ showStatusBar: true, os: "android" }), W, H, "t");
    const tri = out.match(/<path d="M ([\d.]+) ([\d.]+) L ([\d.]+) ([\d.]+) L ([\d.]+) ([\d.]+) Z"/)!;
    const baseY = Number(tri[2]);
    const topY = Number(tri[6]);
    expect(baseY - topY).toBeLessThan(H * 0.015);
  });

  it("respects the showHomeIndicator flag", () => {
    const out = screenChromeElements(chrome({ showHomeIndicator: false }), W, H, "t");
    expect(out).not.toContain('fill="rgba(255,255,255,0.92)"');
  });

  it("hides the dock when showDock is false", () => {
    const out = screenChromeElements(chrome({ style: "home", showDock: false }), W, H, "t");
    expect(out).not.toContain('fill="rgba(255,255,255,0.16)"');
  });

  it("hides the lock clock and date individually", () => {
    const noClock = screenChromeElements(chrome({ showClock: false }), W, H, "t");
    expect(noClock.match(/<text /g)).toHaveLength(2); // status bar time + date
    const noDate = screenChromeElements(chrome({ showDate: false }), W, H, "t");
    expect(noDate).not.toContain("Tuesday, August 4");
  });

  it("escapes user-provided time and date text", () => {
    const out = screenChromeElements(chrome({ time: "1<2", date: 'a"b' }), W, H, "t");
    expect(out).toContain("1&lt;2");
    expect(out).toContain('a&quot;b');
  });

  it("uses the light theme palette when configured", () => {
    const dark = screenChromeElements(chrome(), W, H, "t");
    const light = screenChromeElements(chrome({ theme: "light" }), W, H, "t");
    expect(light).toContain('fill="#0a0a0a"');
    expect(dark).toContain('fill="#ffffff"');
  });

  it("clockSizeFactor scales the lock clock vertically", () => {
    const baseline = screenChromeElements(chrome(), W, H, "t");
    const large = screenChromeElements(chrome({ clockSizeFactor: 0.20 }), W, H, "t");
    // Default clock y ≈ 147.7; with clockYFactor unchanged, only the font-size changes.
    const baseSize = Number(baseline.match(/font-size="([\d.]+)" font-weight="200"/)![1]);
    const largeSize = Number(large.match(/font-size="([\d.]+)" font-weight="200"/)![1]);
    expect(largeSize).toBeGreaterThan(baseSize);
  });

  it("clockYFactor moves the lock clock up and down", () => {
    const high = screenChromeElements(chrome({ clockYFactor: 0.10 }), W, H, "t");
    const low = screenChromeElements(chrome({ clockYFactor: 0.35 }), W, H, "t");
    // Grab the y attribute of the <text> element that carries the big lock
    // clock (font-weight="200").
    const extractClockY = (svg: string) => {
      const m = svg.match(/<text x="[\d.]+" y="([\d.]+)" font-size="[\d.]+" font-weight="200"/);
      return m ? Number(m[1]) : NaN;
    };
    const highY = extractClockY(high);
    const lowY = extractClockY(low);
    expect(lowY).toBeGreaterThan(highY);
  });

  it("clockColor overrides the theme-derived clock text color", () => {
    const defaultDark = screenChromeElements(chrome(), W, H, "t");
    // Default dark theme clock color is #ffffff; override to red.
    const custom = screenChromeElements(chrome({ clockColor: "#ff0000" }), W, H, "t");
    // The clock font-weight=200 text (lock clock) uses clockColor
    expect(custom).toContain('font-weight="200" fill="#ff0000"');
    // Default dark theme clock uses fg=#ffffff
    expect(defaultDark).toContain('font-weight="200" fill="#ffffff"');
  });

  it("clockColor also colors the lock date line", () => {
    const custom = screenChromeElements(chrome({ clockColor: "#aabbcc" }), W, H, "t");
    // Date uses clockDim which equals clockColor when set.
    expect(custom).toContain('font-weight="600" fill="#aabbcc"');
  });

  it("dockBackground overrides the default translucent dock fill", () => {
    const out = screenChromeElements(chrome({ style: "home", dockBackground: "#123456" }), W, H, "t");
    expect(out).toContain('fill="#123456"');
    // No default translucent fill present
    expect(out).not.toContain('fill="rgba(255,255,255,0.16)"');
  });

  it("dockColors overrides the default 4-icon dock palette", () => {
    const colors = ["#ff0000", "#00ff00", "#0000ff", "#ffff00"];
    const out = screenChromeElements(chrome({ style: "home", dockColors: colors }), W, H, "t");
    for (const c of colors) {
      expect(out).toContain(`fill="${c}"`);
    }
    for (const c of SCREEN_CHROME_DOCK_COLORS) {
      expect(out).not.toContain(`fill="${c}"`);
    }
  });

  it("dockColors falls back to default when empty array is provided", () => {
    const out = screenChromeElements(chrome({ style: "home", dockColors: [] }), W, H, "t");
    for (const c of SCREEN_CHROME_DOCK_COLORS) {
      expect(out).toContain(`fill="${c}"`);
    }
  });

  it("renders custom dock icons with readable emoji and no labels", () => {
    const out = screenChromeElements(
      chrome({
        style: "home",
        dockIcons: [
          { label: "Mail", color: "#ff3b30", emoji: "✉️" },
          { label: "Zap", color: "#34c759", emoji: "⚡" }
        ]
      }),
      W, H, "t"
    );
    expect(out).toContain('fill="#ff3b30"');
    expect(out).toContain('fill="#34c759"');
    // Emoji glyphs carry an explicit white fill + emoji font stack so they
    // survive monochrome fallback fonts instead of turning black.
    expect(out).toContain("✉️");
    expect(out).toContain("⚡");
    expect(out).toMatch(/<text [^>]*fill="#ffffff"[^>]*>✉️<\/text>/);
    expect(out).toContain("Apple Color Emoji");
    // Dock tiles never render labels, like the real OS ("Zap" exists nowhere
    // else; "Mail" must not match the grid's "Gmail" either).
    expect(out).not.toContain(">Mail</text>");
    expect(out).not.toContain(">Zap</text>");
  });

  it("skips empty dockIcons and falls back to the plain palette", () => {
    const out = screenChromeElements(chrome({ style: "home", dockIcons: [] }), W, H, "t");
    for (const c of SCREEN_CHROME_DOCK_COLORS) {
      expect(out).toContain(`fill="${c}"`);
    }
  });

  it("android dock honors custom dockIcons instead of the default palette", () => {
    const out = screenChromeElements(
      chrome({
        style: "home",
        os: "android",
        dockIcons: [
          { label: "Phone", color: "#1a73e8", emoji: "📞" },
          { label: "Mail", color: "#0f9d58", emoji: "✉️" }
        ]
      }),
      W, H, "t"
    );
    expect(out).toContain('fill="#1a73e8"');
    expect(out).toContain('fill="#0f9d58"');
    expect(out).toContain("📞");
    expect(out).toContain("✉️");
  });
});

describe("lock-screen notifications", () => {
  it("renders two notification cards below the clock when enabled", () => {
    const out = screenChromeElements(chrome({ showNotifications: true }), W, H, "t");
    expect(out).toContain("Messages");
    expect(out).toContain("Calendar");
    // two app-icon squircles (superellipse paths), matches the card count
    expect(out.match(/d="M [^"]+ Z" fill="(?:#30d158|#0a84ff)"/g)).toHaveLength(2);
    expect(out).toContain('fill="#30d158"'); // Messages icon
    expect(out).toContain('fill="#0a84ff"'); // Calendar icon
  });

  it("skips notification cards by default", () => {
    const out = screenChromeElements(chrome(), W, H, "t");
    expect(out).not.toContain("Messages");
    expect(out).not.toContain("Calendar");
  });

  it("renders notification cards even when the clock is hidden", () => {
    const out = screenChromeElements(chrome({ showNotifications: true, showClock: false, showDate: false, showStatusBar: false }), W, H, "t");
    // Cards fall back to a fixed position below the top scrim.
    expect(out).toContain("Messages");
    expect(out).toContain("Calendar");
  });

  it("renders custom notifications from the chrome config", () => {
    const out = screenChromeElements(
      chrome({
        showNotifications: true,
        notifications: [
          { app: "Instagram", subtitle: "Liked your post", color: "#e1306c" },
          { app: "Slack", subtitle: "New message in #design", color: "#4a154b" }
        ]
      }),
      W, H, "t"
    );
    expect(out).toContain("Instagram");
    expect(out).toContain("Slack");
    expect(out).toContain('fill="#e1306c"');
    expect(out).toContain('fill="#4a154b"');
    // default cards are replaced, not appended
    expect(out).not.toContain("Messages");
    expect(out).not.toContain("Calendar");
  });

  it("falls back to default cards when the custom list is empty", () => {
    const out = screenChromeElements(chrome({ showNotifications: true, notifications: [] }), W, H, "t");
    expect(out).toContain("Messages");
    expect(out).toContain("Calendar");
  });
});

describe("screenChromeSvg", () => {
  it("wraps the elements in a viewBox-sized SVG document", () => {
    const out = screenChromeSvg(chrome(), W, H, "t");
    expect(out).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" viewBox="0 0 390 844"/);
    expect(out).toContain('width="100%"');
    expect(out).toContain("</svg>");
  });
});

describe("drawScreenChrome", () => {
  function ctx(): CanvasRenderingContext2D {
    const calls = { fillText: [] as unknown[], translate: [] as unknown[], fillRect: [] as unknown[], clip: [] as unknown[] };
    return {
      _calls: calls,
      save: vi.fn(),
      restore: vi.fn(),
      translate: (...a: unknown[]) => calls.translate.push(a),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      arcTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      clip: vi.fn(),
      fillRect: (...a: unknown[]) => calls.fillRect.push(a),
      fillText: (...a: unknown[]) => calls.fillText.push(a),
      measureText: (t: string) => ({ width: t.length * 10 }),
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
      set fillStyle(_v: unknown) {},
      set strokeStyle(_v: unknown) {},
      set lineWidth(_v: unknown) {},
      set font(_v: unknown) {},
      set textAlign(_v: unknown) {},
      set textBaseline(_v: unknown) {},
      set lineCap(_v: unknown) {},
      setLineDash: vi.fn()
    } as unknown as CanvasRenderingContext2D & { _calls: typeof calls };
  }

  it("translates to the target rectangle origin and paints the scrim", () => {
    const c = ctx();
    drawScreenChrome(c as never, chrome({ showStatusBar: false, showHomeIndicator: false }), 10, 20, 390, 844);
    expect((c as unknown as { _calls: unknown })._calls).toBeDefined();
    const calls = (c as unknown as { _calls: { translate: unknown[][] } })._calls.translate;
    // Clock layer + overlay layer each establish the origin.
    expect(calls).toEqual([
      [10, 20],
      [10, 20]
    ]);
    const fillRects = (c as unknown as { _calls: { fillRect: unknown[][] } })._calls.fillRect;
    expect(fillRects.length).toBeGreaterThan(0);
  });

  it("splits clock and overlay layers without overlap", () => {
    const c = ctx();
    drawScreenClock(c as never, chrome({ showNotifications: true }), 0, 0, W, H);
    const clockTexts = (c as unknown as { _calls: { fillText: unknown[][] } })._calls.fillText.map((a) => String(a[0]));
    expect(clockTexts).toContain("9:41"); // big lock clock
    expect(clockTexts).not.toContain("Messages"); // notifications live above
    const c2 = ctx();
    drawScreenOverlay(c2 as never, chrome({ showNotifications: true }), 0, 0, W, H);
    const overTexts = (c2 as unknown as { _calls: { fillText: unknown[][] } })._calls.fillText.map((a) => String(a[0]));
    expect(overTexts).toContain("Messages");
    // Only the overlay paints app chrome; the clock layer is time + date.
    expect(overTexts.filter((t) => t === "9:41")).toHaveLength(1); // status time only
  });

  it("splits clock and overlay svg layers that concatenate to the full chrome", () => {
    const c = chrome({ showNotifications: true, showNowPlaying: true, lockWidgets: [{ type: "battery" }] });
    const full = screenChromeElements(c, W, H, "t");
    const clock = screenClockElements(c, W, H, "t");
    const over = screenOverlayElements(c, W, H, "t");
    expect(clock + over).toBe(full);
    expect(clock).toContain("9:41"); // big clock below
    expect(clock).not.toContain("Messages"); // notifications above
    expect(over).toContain("Messages");
    expect(over).toContain("Midnight City");
  });

  it("shares anchor numbers between the svg and canvas halves", () => {
    const c = chrome({ lockWidgets: [{ type: "weather" }] });
    const { clockBottom, widgetsBottom } = lockClockAnchor(c, W, H, getChromeSpec(undefined), "ios");
    expect(clockBottom).toBeCloseTo(236.32, 0);
    const svg = screenChromeElements(c, W, H, "t");
    const pillY = Number(svg.match(/<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="25.3"/)![1]);
    // SVG pill bottom == canvas anchor (1-decimal rounding aside).
    expect(widgetsBottom).toBeCloseTo(pillY + 25.32, 0);
  });

  it("draws the status bar time text", () => {
    const c = ctx();
    drawScreenChrome(c as never, chrome(), 0, 0, 390, 844);
    const fillTexts = (c as unknown as { _calls: { fillText: unknown[][] } })._calls.fillText;
    expect(fillTexts.some((args) => args[0] === "9:41")).toBe(true);
  });

  it("paints the battery fill from the charge level", () => {
    // The fill bar is a rounded rect op (canvas paints it with roundRect, the
    // SVG backend emits <rect rx>), so assert its geometry on the shared scene.
    const { over } = buildChromeScene(chrome({ batteryLevel: 100 }), 390, 844);
    // Full inner width: (390 × 0.062 − 4) × 1.
    const fillBar = over.find(
      (op) => op.k === "rect" && op.fill === "#ffffff" && Math.abs(op.w - 20.18) < 0.01 && Math.abs(op.h - 8.66) < 0.01
    );
    expect(fillBar).toBeDefined();
    const c = ctx();
    drawScreenChrome(c as never, chrome({ batteryLevel: 100 }), 0, 0, 390, 844);
    expect((c as unknown as { fill: ReturnType<typeof vi.fn> }).fill).toHaveBeenCalled();
  });

  it("omits the status time on dynamic island lock screens", () => {
    const c = ctx();
    drawScreenChrome(c as never, chrome({ os: "ios" }), 0, 0, 390, 844, "iphone15");
    const fillTexts = (c as unknown as { _calls: { fillText: unknown[][] } })._calls.fillText;
    // Date + big clock remain, no extra status time.
    expect(fillTexts.filter((args) => args[0] === "9:41")).toHaveLength(1);
  });

  it("draws lock-screen notification cards when enabled", () => {
    const c = ctx();
    drawScreenChrome(c as never, chrome({ showNotifications: true }), 0, 0, 390, 844);
    const fillTexts = (c as unknown as { _calls: { fillText: unknown[][] } })._calls.fillText;
    expect(fillTexts.some((args) => args[0] === "Messages")).toBe(true);
    expect(fillTexts.some((args) => args[0] === "Calendar")).toBe(true);
  });

  it("paints nothing when every element is hidden", () => {
    const c = ctx();
    drawScreenChrome(
      c as never,
      chrome({ style: "statusBar", showStatusBar: false, showHomeIndicator: false }),
      0,
      0,
      W,
      H
    );
    expect((c as unknown as { _calls: { fillRect: unknown[][] } })._calls.fillRect).toHaveLength(0);
  });

  it("paints the ios home grid, page dots and glance content", () => {
    const c = ctx();
    drawScreenChrome(
      c as never,
      chrome({ style: "home", os: "ios", widgets: [{ type: "clock" }] }),
      0, 0, W, H, "iphone15"
    );
    const fillTexts = (c as unknown as { _calls: { fillText: unknown[][] } })._calls.fillText;
    expect(fillTexts.some((args) => args[0] === "Phone")).toBe(true);
    expect(fillTexts.some((args) => args[0] === "Tuesday, Sep 2")).toBe(true);
    const arcs = (c as unknown as { arc: ReturnType<typeof vi.fn> }).arc;
    // Wifi fan (3) + wifi dot (1) + 3 page dots (grid/dock tiles are
    // squircles here, folders absent).
    expect(arcs.mock.calls.length).toBe(7);
  });

  it("paints the Android home grid and dock circles with the search glyph", () => {
    const c = ctx();
    drawScreenChrome(c as never, chrome({ style: "home", os: "android" }), 0, 0, W, H);
    const arcCalls = (c as unknown as { arc: ReturnType<typeof vi.fn> }).arc;
    // 20 grid icons + 4 dock icons + wifi dot + Google G outline.
    expect(arcCalls.mock.calls.length).toBeGreaterThanOrEqual(24);
    const fillTexts = (c as unknown as { _calls: { fillText: unknown[][] } })._calls.fillText;
    expect(fillTexts.some((args) => args[0] === "Search")).toBe(true);
  });
});

describe("OS-specific chrome (frameOs / os flag)", () => {
  function ctx(): CanvasRenderingContext2D {
    const calls = { fillText: [] as unknown[], translate: [] as unknown[], fillRect: [] as unknown[], clip: [] as unknown[] };
    return {
      _calls: calls,
      save: vi.fn(),
      restore: vi.fn(),
      translate: (...a: unknown[]) => calls.translate.push(a),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      arc: vi.fn(),
      arcTo: vi.fn(),
      closePath: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      clip: vi.fn(),
      fillRect: (...a: unknown[]) => calls.fillRect.push(a),
      fillText: (...a: unknown[]) => calls.fillText.push(a),
      measureText: (t: string) => ({ width: t.length * 10 }),
      createLinearGradient: () => ({ addColorStop: vi.fn() }),
      set fillStyle(_v: unknown) {},
      set strokeStyle(_v: unknown) {},
      set lineWidth(_v: unknown) {},
      set font(_v: unknown) {},
      set textAlign(_v: unknown) {},
      set textBaseline(_v: unknown) {},
      set lineCap(_v: unknown) {},
      setLineDash: vi.fn()
    } as unknown as CanvasRenderingContext2D & { _calls: typeof calls };
  }

  it("frameOs maps frames to their OS family", () => {
    expect(frameOs("pixel8pro")).toBe("android");
    expect(frameOs("galaxy24")).toBe("android");
    expect(frameOs("desktop")).toBe("desktop");
    expect(frameOs("tablet")).toBe("desktop");
    expect(frameOs("notebook")).toBe("desktop");
    expect(frameOs("browser")).toBe("desktop");
    expect(frameOs("tv")).toBe("desktop");
    expect(frameOs("iphone")).toBe("ios");
    expect(frameOs("iphone16pro")).toBe("ios");
    expect(frameOs("ipad")).toBe("ios");
    expect(frameOs("macbook")).toBe("ios");
    expect(frameOs("watch")).toBe("ios");
    expect(frameOs("watchUltra")).toBe("ios");
    expect(frameOs(undefined)).toBe("ios");
  });

  it("android home renders the search bar, app grid and dock but no iOS indicator", () => {
    const home = screenChromeElements(chrome({ style: "home", os: "android" }), W, H, "t");
    expect(home).toContain("9:41"); // status bar remains
    // Google search pill with the multicolor G.
    expect(home).toContain('fill="rgba(255,255,255,0.94)"');
    expect(home).toContain('stroke="#4285f4"');
    // App grid (20 circles) + dock (4 circles) present; the exact total also
    // counts the wifi vertex dot and the Google-G outline.
    expect(home.match(/<circle /g)!.length).toBeGreaterThanOrEqual(24);
    expect(home).toContain('<circle cx=');
    // dock icons use the Android palette, not the iOS squircle dock.
    expect(home).toContain(`fill="#1a73e8"`);
    expect(home).not.toContain(`fill="${SCREEN_CHROME_DOCK_COLORS[0]}"`);
    const indicator = screenChromeElements(chrome({ showHomeIndicator: true, os: "android" }), W, H, "t");
    // home indicator is an iOS-only pill, gated out for android
    expect(indicator).not.toContain('fill="rgba(0,0,0,0.88)"');
    expect(indicator).not.toContain('fill="rgba(255,255,255,0.92)"');
  });

  it("custom android grid icons render label and emoji in SVG", () => {
    const home = screenChromeElements(
      chrome({ style: "home", os: "android", androidGridIcons: [{ label: "Mail", color: "#ff0000", emoji: "✉️" }, { label: "Solo", color: "#00ff00" }] }),
      W,
      H,
      "t"
    );
    expect(home).toContain('fill="#ff0000"');
    expect(home).toContain('fill="#00ff00"');
    expect(home).toContain(">Mail</text>");
    expect(home).toContain(">Solo</text>");
    expect(home).toContain("✉️");
    // A custom single-entry list only paints one grid icon, not the default 20.
    expect(home.match(/<circle /g)!.length).toBeLessThan(20);
  });

  it("custom android grid icons render label, emoji and colors on canvas", () => {
    const c = ctx();
    drawScreenChrome(
      c as never,
      chrome({ style: "home", os: "android", androidGridIcons: [{ label: "Mail", color: "#ff0000", emoji: "✉️" }, { label: "Solo", color: "#00ff00" }] }),
      0,
      0,
      W,
      H
    );
    const arcCalls = (c as unknown as { arc: ReturnType<typeof vi.fn> }).arc;
    // 2 custom grid icons + 4 dock icons + wifi dot + Google G outline.
    expect(arcCalls.mock.calls.length).toBeGreaterThanOrEqual(6);
    expect(arcCalls.mock.calls.length).toBeLessThan(20);
    const fillTexts = (c as unknown as { _calls: { fillText: unknown[][] } })._calls.fillText;
    expect(fillTexts.some((args) => args[0] === "Mail")).toBe(true);
  });

  it("android home folders occupy trailing grid cells in SVG", () => {
    const plain = screenChromeElements(chrome({ style: "home", os: "android" }), W, H, "t");
    const home = screenChromeElements(
      chrome({ style: "home", os: "android", folders: [{ label: "Social", color: "#5e35b1" }] }),
      W,
      H,
      "t"
    );
    // The folder stub renders as a rounded tile (rect) with its color, label and
    // 3 mini-app dots; one icon cell is replaced, so its 19 icon circles still
    // coexist with the folder tile instead of a 20th grid icon.
    expect(home).toContain('fill="#5e35b1"');
    expect(home).toContain(">Social</text>");
    expect(home).toContain("<rect ");
    expect(home.match(/<circle /g)!.length).toBeGreaterThan(plain.match(/<circle /g)!.length);
  });

  it("android home folders render on canvas", () => {
    const c = ctx();
    drawScreenChrome(
      c as never,
      chrome({ style: "home", os: "android", folders: [{ label: "Social", color: "#5e35b1" }] }),
      0,
      0,
      W,
      H
    );
    const fillTexts = (c as unknown as { _calls: { fillText: unknown[][] } })._calls.fillText;
    expect(fillTexts.some((args) => args[0] === "Social")).toBe(true);
  });

  it("android home widgets render cards above the grid in SVG", () => {
    const home = screenChromeElements(
      chrome({ style: "home", os: "android", widgets: [{ type: "clock" }, { type: "weather" }] }),
      W,
      H,
      "t"
    );
    expect(home).toContain(">9:41</text>");
    expect(home).toContain(">Tuesday, Sep 2</text>");
    expect(home).toContain(">72°</text>");
    expect(home).toContain(">San Francisco</text>");
    // Two widget cards appear above the app grid.
    expect(home.match(/<rect /g)!.length).toBeGreaterThanOrEqual(2);
  });

  it("android home widgets render on canvas", () => {
    const c = ctx();
    drawScreenChrome(
      c as never,
      chrome({ style: "home", os: "android", widgets: [{ type: "clock" }, { type: "weather" }] }),
      0,
      0,
      W,
      H
    );
    const fillTexts = (c as unknown as { _calls: { fillText: unknown[][] } })._calls.fillText;
    expect(fillTexts.some((args) => args[0] === "9:41")).toBe(true);
    expect(fillTexts.some((args) => args[0] === "San Francisco")).toBe(true);
  });

  it("android status bar uses a triangular signal and solid wifi instead of iOS bars", () => {
    const android = screenChromeElements(chrome({ showStatusBar: true, os: "android" }), W, H, "t");
    const ios = screenChromeElements(chrome({ showStatusBar: true, os: "ios" }), W, H, "t");
    // Android draws a single filled right-triangle (M L L Z); iOS uses 4 bars.
    const triangle = /<path d="M [\d.]+ [\d.]+ L [\d.]+ [\d.]+ L [\d.]+ [\d.]+ Z"/;
    expect(android).toMatch(triangle);
    expect(ios).not.toMatch(triangle);
    // Steady-state wifi is solid on both (dotted would read as "connecting");
    // android keeps the smaller vertex dot.
    expect(android).not.toContain("stroke-dasharray=");
    expect(ios).not.toContain("stroke-dasharray=");
    expect(android).toContain('r="1" fill="#ffffff"');
    expect(ios).toContain('r="1.2" fill="#ffffff"');
  });

  it("clips long status time strings to the left strip", () => {
    const out = screenChromeElements(chrome({ showStatusBar: true, time: "88:88 PM extra long text" }), W, H, "t");
    expect(out).toContain("88:88 PM extra long text");
    // The time text sits inside a clip group bound to the left strip.
    expect(out).toContain("clip-path=");
  });

  it("dynamic island lock screens omit the status clock", () => {
    const diLock = screenChromeElements(chrome({ os: "ios" }), W, H, "t", "iphone15");
    // No 15.2px status time, but the big lock clock and the right glyphs stay.
    expect(diLock).not.toContain('font-size="15.2"');
    expect(diLock).toContain('font-weight="200"');
    expect(diLock).toContain('fill="none"');
    // Home style on the same frame keeps the status time.
    const diHome = screenChromeElements(chrome({ style: "home", os: "ios" }), W, H, "t", "iphone15");
    expect(diHome).toContain('font-size="15.2"');
    // Notch and punch-hole frames keep it on lock too.
    expect(screenChromeElements(chrome({ os: "ios" }), W, H, "t", "iphone")).toContain('font-size="15.2"');
    expect(screenChromeElements(chrome({ os: "android" }), W, H, "t", "pixel8pro")).toContain("9:41");
    expect(frameHasDynamicIsland("iphone15")).toBe(true);
    expect(frameHasDynamicIsland("iphone16pro")).toBe(true);
    expect(frameHasDynamicIsland("iphone")).toBe(false);
    expect(frameHasDynamicIsland("pixel8pro")).toBe(false);
    expect(frameHasDynamicIsland(undefined)).toBe(false);
  });

  it("battery level drives the fill and turns red when low", () => {
    const full = screenChromeElements(chrome({ batteryLevel: 100 }), W, H, "t");
    expect(full).toContain('width="20.2"');
    const low = screenChromeElements(chrome({ batteryLevel: 10 }), W, H, "t");
    expect(low).toContain('fill="#ff453a"');
    const def = screenChromeElements(chrome(), W, H, "t");
    expect(def).toContain('width="11.1"');
    expect(def).not.toContain("#ff453a");
    expect(lockBatteryLevel(chrome())).toBe(55);
    expect(lockBatteryLevel(chrome({ batteryLevel: 150 }))).toBe(100);
    expect(lockBatteryLevel(chrome({ batteryLevel: -5 }))).toBe(0);
  });

  it("battery percentage knocks out inside the glyph", () => {
    const out = screenChromeElements(chrome({ batteryLevel: 82, showBatteryPercentage: true }), W, H, "t");
    expect(out).toContain(">82</text>");
    expect(out).toContain("mix-blend-mode:difference");
    const off = screenChromeElements(chrome({ batteryLevel: 82 }), W, H, "t");
    expect(off).not.toContain(">82</text>");
  });

  it("percentage shifts right when the charging bolt is shown", () => {
    const out = screenChromeElements(
      chrome({ batteryLevel: 82, showBatteryPercentage: true, batteryCharging: true }),
      W, H, "t"
    );
    const m = out.match(/<text x="([\d.]+)" y="[\d.]+" font-size="[\d.]+" font-weight="700"[^>]*>82<\/text>/);
    // Right-weighted (≈361) instead of centered (≈357.6), clear of the bolt.
    expect(Number(m![1])).toBeGreaterThan(358);
  });

  it("desktop renders a status bar but no lock/home chrome", () => {
    const statusBar = screenChromeElements(chrome({ os: "desktop", showStatusBar: true }), W, H, "t");
    expect(statusBar).toContain("9:41"); // time shown
    expect(statusBar).toContain("fill="); // battery/wifi glyphs present
    // No lock-screen clock, dock, shortcuts, or home indicator for desktop
    const lock = screenChromeElements(chrome({ style: "lock", os: "desktop" }), W, H, "t");
    expect(lock).not.toContain("88.6"); // no large lock clock
    const c = ctx();
    drawScreenChrome(c as never, chrome({ os: "desktop" }), 0, 0, W, H);
    // Desktop still draws the status bar scrim and glyphs (no early return)
    expect((c as unknown as { _calls: { fillRect: unknown[][] } })._calls.fillRect.length).toBeGreaterThan(0);
  });

  it("defaults to ios chrome when os is omitted", () => {
    const home = screenChromeElements(chrome({ style: "home" }), W, H, "t");
    expect(home).toContain(`fill="${SCREEN_CHROME_DOCK_COLORS[0]}"`); // iOS dock drawn
  });
});

describe("androidGridGeom", () => {
  it("lays out 4×5 cells and marks short screens as not fitting", () => {
    const g = androidGridGeom(W, H, 60, 36, 0.1, 0.02);
    expect(g.cols).toBe(4);
    expect(g.rows).toBe(5);
    expect(g.fits).toBe(true);
    // First cell is centered in the top-left quarter.
    expect(g.center(0)).toEqual({ cx: W / 8, cy: g.gridTop + g.cellH / 2 });
    // 20th icon (index 19) is the last cell of the bottom row.
    const last = g.center(19);
    expect(last.cx).toBe(W - W / 8);
    expect(last.cy).toBeCloseTo(g.gridTop + g.cellH * 4 + g.cellH / 2);
    // Label sits just under the icon's edge.
    expect(g.labelY(g.gridTop)).toBeGreaterThan(g.gridTop);
  });

  it("does not fit on very short screens", () => {
    const g = androidGridGeom(400, 60, 20, 20, 0.5, 0.2);
    expect(g.fits).toBe(false);
  });

  it("honors custom column/row counts", () => {
    const g5x5 = androidGridGeom(W, H, 60, 36, 0.1, 0.02, 5, 5);
    expect(g5x5.cols).toBe(5);
    expect(g5x5.rows).toBe(5);
    // 5 columns → narrower cells than the default 4.
    expect(g5x5.cellW).toBe(W / 5);
    // A 3×4 layout fills with exactly 12 cells.
    const g34 = androidGridGeom(W, H, 60, 36, 0.1, 0.02, 3, 4);
    expect(g34.center(11).cx).toBe(W - W / 6);
    expect(g34.center(11).cy).toBeCloseTo(g34.gridTop + g34.cellH * 3 + g34.cellH / 2);
  });
});

describe("GRID_ICON_PRESETS", () => {
  it("exposes 4 named presets each with exactly 20 valid icons", () => {
    expect(GRID_ICON_PRESETS.map((p) => p.id)).toEqual(["google", "classic", "minimal", "none"]);
    for (const preset of GRID_ICON_PRESETS) {
      expect(preset.icons.length).toBe(20);
      for (const icon of preset.icons) {
        expect(icon.label.length).toBeGreaterThan(0);
        expect(icon.color).toMatch(/^#[0-9a-f]{6}$/i);
      }
    }
  });

  it("google preset matches the default ANDROID_GRID_APPS", () => {
    const google = GRID_ICON_PRESETS.find((p) => p.id === "google")!;
    expect(google.icons).toEqual(ANDROID_GRID_APPS);
  });
});

describe("screen chrome preview/export geometry parity", () => {
  // The CSS preview renders `screenChromeSvg` (SVG viewBox) into the screen
  // box; the canvas export paints `drawScreenChrome` into the same box. Every
  // element is positioned by fractions of that box in both renderers, so the
  // derived SVG view must keep the element geometry proportional to the
  // canvas draw at the same box size.
  const CHROME = {
    ...DEFAULT_SCREEN_CHROME,
    enabled: true,
    style: "home" as const,
    showStatusBar: true,
    showDock: true,
    os: "android" as const,
    dockIcons: [
      { label: "Phone", color: "#1a73e8", emoji: "📞" },
      { label: "Gmail", color: "#0f9d58", emoji: "✉️" }
    ]
  };

  interface Box {
    x: number;
    y: number;
    w: number;
    h: number;
  }

  function recordingCtx() {
    const rects: Array<{ tag: string; box: Box; style: string }> = [];
    let style = "";
    let tag = "";
    // Path bounds accumulator: roundRect/arc paths are filled via fill(),
    // so track the path's extents and record a rect on each fill.
    let pts: Array<[number, number]> = [];
    const addPoint = (x: number, y: number) => pts.push([x, y]);
    const pushRect = () => {
      if (pts.length === 0) return;
      const xs = pts.map((p) => p[0]!);
      const ys = pts.map((p) => p[1]!);
      const minX = Math.min(...xs);
      const minY = Math.min(...ys);
      rects.push({ tag, box: { x: minX, y: minY, w: Math.max(...xs) - minX, h: Math.max(...ys) - minY }, style });
      pts = [];
    };
    const ctx = {
      save: () => {},
      restore: () => {},
      beginPath: () => { pts = []; },
      moveTo: addPoint,
      lineTo: addPoint,
      closePath: () => {},
      arc: (cx: number, cy: number, r: number) => {
        addPoint(cx - r, cy - r);
        addPoint(cx + r, cy + r);
      },
      arcTo: (x1: number, y1: number, x2: number) => {
        addPoint(x1, y1);
        addPoint(x2, y1);
      },
      fill: pushRect,
      stroke: () => { pts = []; },
      fillText: () => {},
      setLineDash: () => {},
      clip: () => {},
      translate: () => {},
      createLinearGradient: () => ({ addColorStop: () => {} }),
      fillRect: (x: number, y: number, w: number, h: number) => rects.push({ tag, box: { x, y, w, h }, style }),
      set lineWidth(_v: number) {},
      set lineCap(_v: string) {},
      set textAlign(_v: string) {},
      set textBaseline(_v: string) {},
      set font(_v: string) {},
      set shadowColor(_v: string) {},
      set shadowBlur(_v: number) {},
      set shadowOffsetX(_v: number) {},
      set shadowOffsetY(_v: number) {}
    };
    Object.defineProperty(ctx, "fillStyle", {
      get: () => style,
      set: (v: unknown) => { style = String(v); },
      configurable: true
    });
    Object.defineProperty(ctx, "strokeStyle", {
      get: () => style,
      set: (v: unknown) => { style = String(v); },
      configurable: true
    });
    return {
      ctx: ctx as unknown as CanvasRenderingContext2D,
      rects,
      setTag: (t: string) => { tag = t; }
    };
  }

  /** Vertical center of the dock bar from the SVG markup, in viewBox units. */
  function svgDockBarY(markup: string, viewBoxH: number): number {
    // The dock bar is the last large rounded rect in the android-home branch.
    const re = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="[\d.]+" fill="rgba\(255,255,255,0.16\)"/g;
    let last: RegExpExecArray | null;
    let match: RegExpExecArray | null = null;
    while ((last = re.exec(markup))) match = last;
    if (!match) throw new Error("dock bar rect not found in svg markup");
    return Number(match[2]) + Number(match[4]) / 2;
  }

  it("drawScreenChrome places the android dock at the same fraction of the screen box as the preview SVG", () => {
    const w = 390;
    const h = 898.9; // pixel8pro chrome box aspect (390 / (420/968))
    const svg = screenChromeSvg(CHROME, w, h, "t", "xMidYMid meet", "pixel8pro");
    const svgFraction = svgDockBarY(svg, h) / h;

    const { ctx, rects, setTag } = recordingCtx();
    setTag("dockbar");
    drawScreenChrome(ctx, CHROME, 0, 0, w, h, "pixel8pro");
    // The dock bar is the widest fill painted with the dock fill color
    // (theme dark → rgba(255,255,255,0.16)).
    const bar = rects
      .filter((r) => r.style === "rgba(255,255,255,0.16)" && r.box.w > w * 0.5)
      .reduce((a, b) => (b.box.w > a.box.w ? b : a));
    const canvasFraction = (bar.box.y + bar.box.h / 2) / h;

    expect(canvasFraction).toBeCloseTo(svgFraction, 4);
  });

  it("screenChromeStyle and mediaSlotStyle occupy the same screen box the canvas clips to", () => {
    // buildSceneCss positions the chrome div and the media slot at the exact
    // cutout fractions; computeFrameBox derives the canvas clip rect from the
    // same cutout. Both must agree per axis so the chrome and the media land
    // on identical geometry in preview and export.
    const scn = {
      frame: "pixel8pro" as const,
      aspectRatio: "9 / 16",
      screen: CHROME,
      stylePreset: "default" as const,
      layers: []
    } as unknown as Parameters<typeof buildSceneCss>[0];
    const css = buildSceneCss(scn);
    const spec = getFrameSpec("pixel8pro");
    const vb = frameViewBox(spec);
    const cut = spec.cutout!;
    const leftFrac = cut.x / vb.w;
    const topFrac = cut.y / vb.h;
    const widthFrac = cut.w / vb.w;
    const heightFrac = cut.h / vb.h;

    for (const style of [css.screenChromeStyle, css.mediaSlotStyle]) {
      expect(style.left).toBe(`${leftFrac * 100}%`);
      expect(style.top).toBe(`${topFrac * 100}%`);
      expect(style.width).toBe(`${widthFrac * 100}%`);
      expect(style.height).toBe(`${heightFrac * 100}%`);
    }
    // The chrome viewBox keeps the cutout aspect, so preserveAspectRatio
    // "xMidYMid meet" maps it 1:1 onto the screen box in both renderers.
    const aspect = cut.w / cut.h;
    const svg = screenChromeSvg(CHROME, 390, 390 / aspect, "t", "xMidYMid meet", "pixel8pro");
    expect(svg).toContain('preserveAspectRatio="xMidYMid meet"');
    expect(svg).toContain(`viewBox="0 0 390 ${(390 / aspect).toFixed(1)}"`);
  });
});

describe("modern lock screen (iOS 27 / Android 17)", () => {
  it("keeps the legacy lock look when modern fields are unset", () => {
    const out = screenChromeElements(chrome(), W, H, "t");
    expect(out).not.toContain('fill="#000000"'); // no dim rect
    expect(out).not.toContain("Swipe up to open");
    expect(out).not.toContain("Swipe to unlock");
    expect(out).not.toContain("♪");
    expect(out).not.toContain("⛅");
    expect(out).not.toContain("72°");
  });

  it("applies a custom clock weight and typeface", () => {
    const out = screenChromeElements(chrome({ clockWeight: 700, clockFont: "serif" }), W, H, "t");
    expect(out).toContain('font-weight="700"');
    expect(out).toContain("Georgia");
    // The weight lookup clamps into 100..900.
    expect(lockClockWeight(chrome({ clockWeight: 50 }))).toBe(100);
    expect(lockClockWeight(chrome({ clockWeight: 9999 }))).toBe(900);
    expect(lockClockWeight(chrome())).toBe(200);
    expect(lockClockFontFamily("mono")).toContain("Menlo");
    expect(lockClockFontFamily(null)).toContain("system-ui");
    expect(lockClockLayout(chrome())).toBe("large");
    expect(lockClockLayout(chrome({ clockLayout: "compact" }))).toBe("compact");
  });

  it("compact layout renders one small date + time row at the top", () => {
    const out = screenChromeElements(chrome({ clockLayout: "compact" }), W, H, "t");
    // Status bar time + the single combined compact row.
    expect(out.match(/<text /g)).toHaveLength(2);
    expect(out).toContain("Tuesday, August 4   9:41");
    expect(out).not.toContain('font-weight="200"');
    // The compact row sits near the top, well above the large-clock zone.
    const m = out.match(/<text x="195" y="([\d.]+)" font-size="([\d.]+)"[^>]*>Tuesday, August 4/);
    expect(m).toBeTruthy();
    expect(Number(m![1])).toBeLessThan(H * 0.12);
    expect(Number(m![2])).toBeCloseTo(H * 0.024, 1);
  });

  it("compact layout honors the individual clock/date flags", () => {
    const clockOnly = screenChromeElements(chrome({ clockLayout: "compact", showDate: false }), W, H, "t");
    expect(clockOnly).toContain(">9:41</text>");
    expect(clockOnly).not.toContain("Tuesday, August 4   9:41");
  });

  it("glass opacity drives the translucency of lock surfaces", () => {
    const cards = screenChromeElements(chrome({ showNotifications: true, glassOpacity: 0.3 }), W, H, "t");
    expect(cards).toContain("rgba(60,60,67,0.3)");
    expect(cards).not.toContain("rgba(60,60,67,0.62)");
    expect(lockGlassAlpha(chrome())).toBe(0.62);
    expect(lockGlassAlpha(chrome({ theme: "light" }))).toBe(0.72);
    expect(lockGlassAlpha(chrome({ glassOpacity: 2 }))).toBe(1);
    expect(lockSurfaceBg(chrome())).toBe("rgba(60,60,67,0.62)");
    expect(lockSurfaceBg(chrome({ theme: "light" }))).toBe("rgba(255,255,255,0.72)");
  });

  it("lock dim paints a black scrim behind the chrome", () => {
    const out = screenChromeElements(chrome({ lockDim: 0.4 }), W, H, "t");
    expect(out).toContain('<rect x="0" y="0" width="390" height="844" fill="#000000" opacity="0.4"/>');
    expect(lockDimAlpha(chrome())).toBe(0);
    expect(lockDimAlpha(chrome({ lockDim: 5 }))).toBe(0.7);
  });

  it("ios stack anchors at the bottom with header bars below the front card", () => {
    const stacked = screenChromeElements(chrome({ showNotifications: true, notificationStyle: "stack" }), W, H, "t");
    // Front full card + one slim header bar (2 default notifications).
    const full = [...stacked.matchAll(/<rect x="19.5" y="([\d.]+)" width="351" height="76" rx="[\d.]+" fill="/g)].map((m) => Number(m[1]));
    expect(full).toHaveLength(1);
    const bars = [...stacked.matchAll(/<rect x="19.5" y="([\d.]+)" width="351" height="41.8" rx="[\d.]+" fill="/g)].map((m) => Number(m[1]));
    expect(bars).toHaveLength(1);
    // Bar peeks below the front card, both near the screen bottom.
    expect(bars[0]!).toBeGreaterThan(full[0]!);
    expect(full[0]! + 76).toBeGreaterThan(H * 0.7);
    expect(lockNotificationStyle(chrome())).toBe("cards");
  });

  it("android stack keeps the upward-overlapped deck", () => {
    const stacked = screenChromeElements(
      chrome({ showNotifications: true, notificationStyle: "stack", os: "android" }),
      W, H, "t", "pixel8pro"
    );
    const cardYs = [...stacked.matchAll(/<rect x="19.5" y="([\d.]+)" width="351" height="76" rx="[\d.]+" fill="/g)].map((m) => Number(m[1]));
    expect(cardYs).toHaveLength(2);
    // Overlapped (≈22.8), not the full-card pitch (≈91.2).
    expect(cardYs[1]! - cardYs[0]!).toBeLessThan(30);
  });

  it("ios notification cards anchor at the screen bottom", () => {
    const out = screenChromeElements(chrome({ showNotifications: true }), W, H, "t");
    const ys = [...out.matchAll(/<rect x="19.5" y="([\d.]+)" width="351" height="76" rx="[\d.]+" fill="/g)].map((m) => Number(m[1]));
    expect(ys).toHaveLength(2);
    // Last card bottom lands just above the shortcut row (≈730 of 844).
    expect(ys[1]! + 76).toBeGreaterThan(H * 0.8);
    expect(ys[1]! + 76).toBeLessThan(H * 0.9);
    // First card starts in the lower half — wallpaper stays visible mid-screen.
    expect(ys[0]!).toBeGreaterThan(H * 0.5);
  });

  it("ios now playing sits above the bottom-anchored notifications", () => {
    const out = screenChromeElements(chrome({ showNotifications: true, showNowPlaying: true }), W, H, "t");
    const npY = Number(out.match(/<rect x="19.5" y="([\d.]+)" width="351" height="105.5"/)![1]);
    const cardY = Number(out.match(/<rect x="19.5" y="([\d.]+)" width="351" height="76"/)![1]);
    expect(npY + 105.5).toBeLessThan(cardY);
  });

  it("android lock clock is expressive with the date below it", () => {
    const android = screenChromeElements(chrome({ os: "android" }), W, H, "t", "pixel8pro");
    const ios = screenChromeElements(chrome({ os: "ios" }), W, H, "t", "iphone15");
    const size = (svg: string) => Number(svg.match(/font-size="([\d.]+)" font-weight="200"/)![1]);
    expect(size(android)).toBeGreaterThan(size(ios) * 1.3);
    const androidDateY = Number(android.match(/<text x="195" y="([\d.]+)" font-size="23.6" font-weight="600"/)![1]);
    const androidClockY = Number(android.match(/<text x="195" y="([\d.]+)" font-size="[\d.]+" font-weight="200"/)![1]);
    expect(androidDateY).toBeGreaterThan(androidClockY);
    const iosDateY = Number(ios.match(/<text x="195" y="([\d.]+)" font-size="23.6" font-weight="600"/)![1]);
    const iosClockY = Number(ios.match(/<text x="195" y="([\d.]+)" font-size="[\d.]+" font-weight="200"/)![1]);
    expect(iosDateY).toBeLessThan(iosClockY);
  });

  it("paints a bottom scrim for the ios lock block only", () => {
    const ios = screenChromeElements(chrome({ showNotifications: true }), W, H, "t");
    expect(ios).toContain("url(#t-bottom)");
    const home = screenChromeElements(chrome({ style: "home", showNotifications: true }), W, H, "t");
    expect(home).not.toContain("-bottom");
    const android = screenChromeElements(chrome({ showNotifications: true, os: "android" }), W, H, "t", "pixel8pro");
    expect(android).not.toContain("-bottom");
  });

  it("stack behind cards are header-only and opaque so text can't collide", () => {
    const stacked = screenChromeElements(chrome({ showNotifications: true, notificationStyle: "stack" }), W, H, "t");
    // Front card keeps its subtitle; the behind card shows its title but no
    // subtitle (nothing to collide with the front card's text).
    expect(stacked).toContain("John: The new mockup looks great");
    expect(stacked).toContain("Calendar");
    expect(stacked).not.toContain("9:30 AM Team design review");
    // Behind card goes opaque so it can't bleed through the front.
    expect(stacked).toContain("rgba(60,60,67,0.87)");
    expect(lockStackCardBg(chrome(), 0)).toBe("rgba(60,60,67,0.62)");
    expect(lockStackCardBg(chrome(), 1)).toBe("rgba(60,60,67,0.87)");
    expect(lockStackCardBg(chrome(), 9)).toBe("rgba(60,60,67,0.95)");
    expect(lockStackCardBg(chrome({ theme: "light" }), 1)).toBe("rgba(255,255,255,0.95)");
  });

  it("bottom hint keeps a full line of clearance above the home pill", () => {
    const out = screenChromeElements(chrome({ showLockHint: true }), W, H, "t");
    const hintY = Number(out.match(/<text x="195" y="([\d.]+)" font-size="13.5" font-weight="500"[^>]*>Swipe up to open<\/text>/)![1]);
    const pillY = Number(out.match(/<rect x="[\d.]+" y="([\d.]+)" width="140.4" height="7.6" rx="[\d.]+" fill="rgba\(255,255,255,0.92\)"/)![1]);
    // Gap covers the whole hint line height — no touching the pill.
    expect(pillY - hintY).toBeGreaterThanOrEqual(20);
  });

  it("icons style renders an app-dot row instead of cards", () => {
    const out = screenChromeElements(chrome({ showNotifications: true, notificationStyle: "icons" }), W, H, "t");
    expect(out).toContain('fill="#30d158"');
    expect(out).toContain('fill="#0a84ff"');
    expect(out).not.toContain("John: The new mockup looks great");
    expect(out).not.toContain("9:30 AM Team design review");
  });

  it("now playing renders a media card with track details", () => {
    const out = screenChromeElements(chrome({ showNowPlaying: true }), W, H, "t");
    expect(out).toContain("Midnight City");
    expect(out).toContain("M83");
    expect(out).toContain("♪");
    expect(out).toContain('fill="#fa2d48"');
    // Taller card with progress times and vector playback controls.
    expect(out).toContain('height="105.5"');
    expect(out).toContain("1:12");
    expect(out).toContain("-2:47");
    const custom = screenChromeElements(
      chrome({ showNowPlaying: true, nowPlayingTitle: "Test <Track>", nowPlayingArtist: "Tester", nowPlayingArtColor: "#00ff00" }),
      W, H, "t"
    );
    expect(custom).toContain("Test &lt;Track&gt;");
    expect(custom).toContain("Tester");
    expect(custom).toContain('fill="#00ff00"');
    expect(lockNowPlaying(chrome())).toEqual({ title: "Midnight City", artist: "M83", artColor: "#fa2d48" });
  });

  it("custom corner shortcuts render wallet and dnd glyphs", () => {
    const out = screenChromeElements(chrome({ lockShortcutLeft: "wallet", lockShortcutRight: "dnd" }), W, H, "t");
    // Wallet body (0.88 × g ≈ 19.6 wide).
    expect(out).toContain('width="19.6"');
    // DND crescent punch-out circle next to a solid disc.
    expect(out).toContain('r="6.7"');
    expect(lockShortcutKind("left", chrome())).toBe("flashlight");
    expect(lockShortcutKind("right", chrome())).toBe("camera");
  });

  it("a none shortcut hides that side only", () => {
    const out = screenChromeElements(chrome({ lockShortcutLeft: "none" }), W, H, "t");
    expect(out).not.toContain('cx="60.1"');
    expect(out).toContain('cx="329.9"');
  });

  it("android lock screens show corner shortcuts on pixel frames", () => {
    const android = screenChromeElements(chrome({ style: "lock", os: "android" }), W, H, "t", "pixel8pro");
    expect(android).toContain('cx="60.1"');
    expect(android).toContain('cx="329.9"');
    // …while the legacy iOS-on-pixel behavior stays hidden.
    expect(lockShortcutsVisible(chrome({ style: "lock", os: "ios" }), "ios", getChromeSpec("pixel8pro"))).toBe(false);
    expect(lockShortcutsVisible(chrome({ style: "lock", os: "android" }), "android", getChromeSpec("pixel8pro"))).toBe(true);
    expect(lockShortcutsVisible(chrome({ style: "lock", os: "ios", lockShortcutLeft: "wallet" }), "ios", getChromeSpec("pixel8pro"))).toBe(true);
    expect(lockShortcutsVisible(chrome({ style: "lock", os: "ios", showLockShortcuts: false }), "ios", getChromeSpec("iphone15"))).toBe(false);
  });

  it("lock icon and bottom hint render on demand", () => {
    const out = screenChromeElements(chrome({ showLockIcon: true, showLockHint: true }), W, H, "t");
    // Padlock shackle stroke.
    expect(out).toContain('stroke-width="2.8"');
    expect(out).toContain("Swipe up to open");
    const android = screenChromeElements(chrome({ showLockHint: true, os: "android" }), W, H, "t");
    expect(android).toContain("Swipe to unlock");
    const custom = screenChromeElements(chrome({ showLockHint: true, lockHintText: "Hold to edit" }), W, H, "t");
    expect(custom).toContain("Hold to edit");
    expect(lockHintLabel(chrome(), "ios")).toBe("Swipe up to open");
    expect(lockHintLabel(chrome(), "android")).toBe("Swipe to unlock");
  });

  it("lock widgets render pills under the clock", () => {
    const out = screenChromeElements(
      chrome({ lockWidgets: [{ type: "weather" }, { type: "battery" }] }),
      W, H, "t"
    );
    expect(out).toContain("⛅ 72°");
    expect(out).toContain("🔋 82%");
    expect(lockWidgetList(chrome())).toEqual([]);
    expect(lockWidgetList(chrome({ lockWidgets: [{ type: "weather" }] }))).toEqual([{ type: "weather" }]);
  });

  it("canvas paints the modern lock elements", () => {
    const calls = { fillText: [] as unknown[][] };
    const c = {
      save: () => {},
      restore: () => {},
      translate: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      arcTo: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      fillRect: () => {},
      fillText: (...a: unknown[]) => calls.fillText.push(a),
      measureText: () => ({ width: 10 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      setLineDash: () => {},
      clip: () => {},
      set fillStyle(_v: unknown) {},
      set strokeStyle(_v: unknown) {},
      set lineWidth(_v: unknown) {},
      set lineCap(_v: unknown) {},
      set font(_v: unknown) {},
      set textAlign(_v: unknown) {},
      set textBaseline(_v: unknown) {},
      set globalAlpha(_v: unknown) {}
    } as unknown as CanvasRenderingContext2D;
    drawScreenChrome(
      c,
      chrome({
        clockLayout: "compact",
        showNowPlaying: true,
        nowPlayingTitle: "Test Track",
        showLockHint: true,
        lockHintText: "Custom hint",
        lockWidgets: [{ type: "activity" }],
        lockDim: 0.3,
        showNotifications: true,
        notificationStyle: "icons"
      }),
      0, 0, W, H
    );
    const texts = calls.fillText.map((a) => String(a[0]));
    expect(texts.some((t) => t.includes("Tuesday, August 4") && t.includes("9:41"))).toBe(true);
    expect(texts).toContain("Test Track");
    expect(texts).toContain("Custom hint");
    expect(texts.some((t) => t.includes("5.2k"))).toBe(true);
    expect(texts).toContain("1:12");
    expect(texts).toContain("-2:47");
  });

  it("canvas stack draws header-only behind cards", () => {
    const calls = { fillText: [] as unknown[][] };
    const c = {
      save: () => {},
      restore: () => {},
      translate: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      arcTo: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      fillRect: () => {},
      fillText: (...a: unknown[]) => calls.fillText.push(a),
      measureText: () => ({ width: 10 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      setLineDash: () => {},
      clip: () => {},
      set fillStyle(_v: unknown) {},
      set strokeStyle(_v: unknown) {},
      set lineWidth(_v: unknown) {},
      set lineCap(_v: unknown) {},
      set font(_v: unknown) {},
      set textAlign(_v: unknown) {},
      set textBaseline(_v: unknown) {},
      set globalAlpha(_v: unknown) {}
    } as unknown as CanvasRenderingContext2D;
    drawScreenChrome(c, chrome({ showNotifications: true, notificationStyle: "stack" }), 0, 0, W, H);
    const texts = calls.fillText.map((a) => String(a[0]));
    expect(texts).toContain("Messages");
    expect(texts).toContain("John: The new mockup looks great");
    expect(texts).toContain("Calendar");
    expect(texts).not.toContain("9:30 AM Team design review");
  });

  it("ios lock widgets are compact tiles, android keeps glance pills", () => {
    const ios = screenChromeElements(chrome({ lockWidgets: [{ type: "weather" }] }), W, H, "t", "iphone15");
    expect(ios).toContain('height="25.3"');
    expect(ios).toContain("⛅ 72°");
    const android = screenChromeElements(
      chrome({ lockWidgets: [{ type: "weather" }], os: "android" }),
      W, H, "t", "pixel8pro"
    );
    expect(android).toContain('height="33.8"');
    expect(android).not.toContain('height="25.3"');
  });

  it("android lock icon is a fingerprint, ios keeps the padlock", () => {
    const android = screenChromeElements(
      chrome({ os: "android", showLockIcon: true, showStatusBar: false, showClock: false, showDate: false }),
      W, H, "t", "pixel8pro"
    );
    // Broken-ring fingerprint sensor mark, no padlock shackle.
    expect(android).toContain("stroke-dasharray");
    expect(android).not.toContain('stroke-width="2.8"');
    const ios = screenChromeElements(chrome({ showLockIcon: true }), W, H, "t", "iphone15");
    expect(ios).toContain('stroke-width="2.8"');
  });

  it("live activity templates restyle the player card", () => {
    const sports = screenChromeElements(
      chrome({
        showNowPlaying: true,
        nowPlayingTemplate: "sports",
        nowPlayingTitle: "LAL 102 — 98 BOS",
        nowPlayingArtist: "Q3 · Final",
        nowPlayingMeta: "ESPN"
      }),
      W, H, "t"
    );
    expect(sports).toContain("⚽");
    expect(sports).toContain("LAL 102 — 98 BOS");
    expect(sports).toContain("ESPN");
    // No music-only chrome: times and playback controls.
    expect(sports).not.toContain("1:12");
    expect(sports).not.toContain("-2:47");
    expect(lockActivityTemplate(chrome({}))).toBe("music");
    expect(lockActivityTemplate(chrome({ nowPlayingTemplate: "flight" }))).toBe("flight");
    expect(lockActivityArt("delivery")).toBe("📦");
    expect(lockActivityProgress(chrome({ nowPlayingProgress: 2 }))).toBe(1);
    expect(lockActivityProgress(chrome({}))).toBe(0.38);
    expect(lockActivityMeta(chrome({ nowPlayingMeta: "" }))).toBeNull();
  });

  it("now playing progress drives the fill width", () => {
    const fillOf = (p: number | null) => {
      const out = screenChromeElements(chrome({ showNowPlaying: true, nowPlayingProgress: p }), W, H, "t");
      const m = out.match(/<rect x="[\d.]+" y="[\d.]+" width="([\d.]+)" height="3.8" rx="[\d.]+" fill="#ffffff"\/>/);
      return Number(m![1]);
    };
    expect(fillOf(0.75) / fillOf(0.25)).toBeCloseTo(3, 0);
  });

  it("canvas draws fingerprint rings on android lock", () => {
    const arcs: unknown[][] = [];
    const c = {
      save: () => {},
      restore: () => {},
      translate: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: (...a: unknown[]) => arcs.push(a),
      arcTo: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      fillRect: () => {},
      fillText: () => {},
      measureText: () => ({ width: 10 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      setLineDash: () => {},
      clip: () => {},
      set fillStyle(_v: unknown) {},
      set strokeStyle(_v: unknown) {},
      set lineWidth(_v: unknown) {},
      set lineCap(_v: unknown) {},
      set font(_v: unknown) {},
      set textAlign(_v: unknown) {},
      set textBaseline(_v: unknown) {},
      set globalAlpha(_v: unknown) {}
    } as unknown as CanvasRenderingContext2D;
    drawScreenChrome(
      c,
      chrome({
        os: "android",
        showLockIcon: true,
        showStatusBar: false,
        showClock: false,
        showDate: false,
        showLockShortcuts: false,
        showHomeIndicator: false
      }),
      0, 0, W, H, "pixel8pro"
    );
    // Three broken rings + the center dot, nothing else paints arcs.
    expect(arcs.length).toBe(4);
  });

  it("clips card and player texts to their bounds", () => {
    const out = screenChromeElements(chrome({ showNotifications: true, showNowPlaying: true }), W, H, "t");
    // Two cards + player + status time → four clip regions with clipped groups.
    expect(out.match(/<clipPath /g)).toHaveLength(4);
    expect(out.match(/clip-path="url\(#/g)).toHaveLength(4);
  });

  it("emits no clip regions for bare lock chrome", () => {
    const out = screenChromeElements(chrome({ showStatusBar: false }), W, H, "t");
    expect(out).not.toContain("<clipPath");
    expect(out).not.toContain("clip-path");
  });

  it("now playing yields below the widgets instead of overlapping them", () => {
    const out = screenChromeElements(
      chrome({
        clockSizeFactor: 0.25,
        lockWidgets: [{ type: "weather" }, { type: "battery" }, { type: "activity" }],
        showNotifications: true,
        notifications: [
          { app: "A", subtitle: "a", color: "#30d158" },
          { app: "B", subtitle: "b", color: "#0a84ff" },
          { app: "C", subtitle: "c", color: "#1e88e5" },
          { app: "D", subtitle: "d", color: "#4a154b" }
        ],
        showNowPlaying: true
      }),
      W, H, "t"
    );
    const npY = Number(out.match(/<rect x="19.5" y="([\d.]+)" width="351" height="105.5"/)![1]);
    // Clamped below the widget row (≈409.3) instead of the ideal (≈289.4).
    expect(npY).toBeCloseTo(409.3, 0);
    const pillBottoms = [...out.matchAll(/<rect x="[\d.]+" y="([\d.]+)" width="[\d.]+" height="25.3" rx="[\d.]+" fill="rgba\(60,60,67,0\.62\)"/g)].map(
      (m) => Number(m[1]) + 25.3
    );
    expect(pillBottoms.length).toBeGreaterThan(0);
    expect(Math.max(...pillBottoms)).toBeLessThan(npY);
  });

  it("wallet slit uses a contrasting detail tone", () => {
    const dark = screenChromeElements(chrome({ lockShortcutLeft: "wallet" }), W, H, "t");
    expect(dark).toContain("rgba(0,0,0,0.45)");
    const light = screenChromeElements(chrome({ lockShortcutLeft: "wallet", theme: "light" }), W, H, "t");
    expect(light).toContain("rgba(255,255,255,0.8)");
  });

  it("canvas clips card texts to the card bounds", () => {
    const clips: unknown[][] = [];
    const c = {
      save: () => {},
      restore: () => {},
      translate: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      arcTo: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      fillRect: () => {},
      fillText: () => {},
      measureText: () => ({ width: 10 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      setLineDash: () => {},
      clip: (...a: unknown[]) => clips.push(a),
      set fillStyle(_v: unknown) {},
      set strokeStyle(_v: unknown) {},
      set lineWidth(_v: unknown) {},
      set lineCap(_v: unknown) {},
      set font(_v: unknown) {},
      set textAlign(_v: unknown) {},
      set textBaseline(_v: unknown) {},
      set globalAlpha(_v: unknown) {}
    } as unknown as CanvasRenderingContext2D;
    drawScreenChrome(c, chrome({ showNotifications: true }), 0, 0, W, H);
    // Status time + two notification cards → three clip regions.
    expect(clips.length).toBe(3);
    const bare: unknown[][] = [];
    const c2 = {
      save: () => {},
      restore: () => {},
      translate: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      arcTo: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      fillRect: () => {},
      fillText: () => {},
      measureText: () => ({ width: 10 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      setLineDash: () => {},
      clip: (...a: unknown[]) => bare.push(a),
      set fillStyle(_v: unknown) {},
      set strokeStyle(_v: unknown) {},
      set lineWidth(_v: unknown) {},
      set lineCap(_v: unknown) {},
      set font(_v: unknown) {},
      set textAlign(_v: unknown) {},
      set textBaseline(_v: unknown) {},
      set globalAlpha(_v: unknown) {}
    } as unknown as CanvasRenderingContext2D;
    drawScreenChrome(c2, chrome({ showStatusBar: false }), 0, 0, W, H);
    expect(bare.length).toBe(0);
  });

  it("count style renders a bottom-anchored notifications capsule", () => {
    const out = screenChromeElements(chrome({ showNotifications: true, notificationStyle: "count" }), W, H, "t");
    expect(out).toContain("2 Notifications");
    const pillY = Number(out.match(/<rect x="117" y="([\d.]+)" width="156" height="38"/)![1]);
    // Pill bottom lands just above the shortcut row (≈730 of 844).
    expect(pillY + 38).toBeGreaterThan(H * 0.8);
    expect(pillY + 38).toBeLessThan(H * 0.9);
    const solo = screenChromeElements(
      chrome({ showNotifications: true, notificationStyle: "count", notifications: [{ app: "A", subtitle: "a", color: "#fff" }] }),
      W, H, "t"
    );
    expect(solo).toContain("1 Notification");
    expect(lockNotificationStyle(chrome({ notificationStyle: "count" }))).toBe("count");
  });

  it("charging battery goes green with a lightning bolt", () => {
    const out = screenChromeElements(chrome({ batteryCharging: true }), W, H, "t");
    expect(out.match(/#34c759/g)).toHaveLength(3); // outline + nub + fill
    // Charging wins over the low-battery red.
    const low = screenChromeElements(chrome({ batteryLevel: 10, batteryCharging: true }), W, H, "t");
    expect(low).toContain("#34c759");
    expect(low).not.toContain("#ff453a");
  });

  it("glance weather suffix shows on the android date line only", () => {
    const android = screenChromeElements(chrome({ os: "android", showGlanceWeather: true }), W, H, "t", "pixel8pro");
    expect(android).toContain("Tuesday, August 4 · ⛅ 72°");
    const plain = screenChromeElements(chrome({ os: "android" }), W, H, "t", "pixel8pro");
    expect(plain).toContain(">Tuesday, August 4</text>");
    expect(plain).not.toContain("⛅");
    const ios = screenChromeElements(chrome({ os: "ios", showGlanceWeather: true }), W, H, "t", "iphone15");
    expect(ios).toContain(">Tuesday, August 4</text>");
    expect(ios).not.toContain("⛅");
  });

  it("canvas draws live activity meta without music chrome", () => {
    const calls = { fillText: [] as unknown[][] };
    const c = {
      save: () => {},
      restore: () => {},
      translate: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      arcTo: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      fillRect: () => {},
      fillText: (...a: unknown[]) => calls.fillText.push(a),
      measureText: () => ({ width: 10 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      setLineDash: () => {},
      clip: () => {},
      set fillStyle(_v: unknown) {},
      set strokeStyle(_v: unknown) {},
      set lineWidth(_v: unknown) {},
      set lineCap(_v: unknown) {},
      set font(_v: unknown) {},
      set textAlign(_v: unknown) {},
      set textBaseline(_v: unknown) {},
      set globalAlpha(_v: unknown) {}
    } as unknown as CanvasRenderingContext2D;
    drawScreenChrome(
      c,
      chrome({ showNowPlaying: true, nowPlayingTemplate: "delivery", nowPlayingMeta: "12 min away" }),
      0, 0, W, H
    );
    const texts = calls.fillText.map((a) => String(a[0]));
    expect(texts).toContain("12 min away");
    expect(texts).toContain("📦");
    expect(texts).not.toContain("1:12");
    expect(texts).not.toContain("-2:47");
  });

  it("canvas draws the count capsule label", () => {
    const calls = { fillText: [] as unknown[][] };
    const c = {
      save: () => {},
      restore: () => {},
      translate: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      arcTo: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      fillRect: () => {},
      fillText: (...a: unknown[]) => calls.fillText.push(a),
      measureText: () => ({ width: 10 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      setLineDash: () => {},
      clip: () => {},
      set fillStyle(_v: unknown) {},
      set strokeStyle(_v: unknown) {},
      set lineWidth(_v: unknown) {},
      set lineCap(_v: unknown) {},
      set font(_v: unknown) {},
      set textAlign(_v: unknown) {},
      set textBaseline(_v: unknown) {},
      set globalAlpha(_v: unknown) {}
    } as unknown as CanvasRenderingContext2D;
    drawScreenChrome(c, chrome({ showNotifications: true, notificationStyle: "count" }), 0, 0, W, H);
    expect(calls.fillText.map((a) => String(a[0]))).toContain("2 Notifications");
  });

  it("canvas composes the glance weather date on android", () => {
    const calls = { fillText: [] as unknown[][] };
    const c = {
      save: () => {},
      restore: () => {},
      translate: () => {},
      beginPath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      arcTo: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      fillRect: () => {},
      fillText: (...a: unknown[]) => calls.fillText.push(a),
      measureText: () => ({ width: 10 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      setLineDash: () => {},
      clip: () => {},
      set fillStyle(_v: unknown) {},
      set strokeStyle(_v: unknown) {},
      set lineWidth(_v: unknown) {},
      set lineCap(_v: unknown) {},
      set font(_v: unknown) {},
      set textAlign(_v: unknown) {},
      set textBaseline(_v: unknown) {},
      set globalAlpha(_v: unknown) {}
    } as unknown as CanvasRenderingContext2D;
    drawScreenChrome(c, chrome({ os: "android", showGlanceWeather: true }), 0, 0, W, H, "pixel8pro");
    expect(calls.fillText.map((a) => String(a[0]))).toContain("Tuesday, August 4 · ⛅ 72°");
  });
});
