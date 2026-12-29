import { describe, expect, it } from "vitest";
import {
  buildChromeScene,
  chromeOpsToSvg,
  paintChromeOps,
  screenChromeElements,
  screenClockElements,
  screenOverlayElements,
  type ChromeOp
} from "@/lib/render/screenChrome";
import { DEFAULT_SCREEN_CHROME } from "@/lib/state/editorScene";
import type { ScreenChrome } from "@/lib/types/editor";

const W = 390;
const H = 844;

function chrome(overrides: Partial<ScreenChrome> = {}): ScreenChrome {
  return { ...DEFAULT_SCREEN_CHROME, ...overrides };
}

/** Flattens clip groups so assertions can look through them. */
function allOps(ops: ChromeOp[]): ChromeOp[] {
  return ops.flatMap((op) => (op.k === "clip" ? [op, ...allOps(op.children)] : [op]));
}

function stubCtx() {
  const calls = {
    arc: [] as number[][],
    fillText: [] as string[],
    fillRect: [] as number[][],
    fills: 0,
    strokes: 0,
    clips: 0
  };
  const ctx = {
    globalAlpha: 1,
    lineDashOffset: 0,
    globalCompositeOperation: "source-over",
    fillStyle: "" as unknown,
    strokeStyle: "" as unknown,
    lineWidth: 1,
    lineCap: "butt",
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    save: () => {},
    restore: () => {},
    beginPath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    closePath: () => {},
    arc: (...a: number[]) => {
      calls.arc.push(a);
    },
    arcTo: () => {},
    clip: () => {
      calls.clips++;
    },
    fill: () => {
      calls.fills++;
    },
    stroke: () => {
      calls.strokes++;
    },
    fillRect: (...a: number[]) => {
      calls.fillRect.push(a);
    },
    fillText: (text: string) => {
      calls.fillText.push(text);
    },
    setLineDash: () => {},
    createLinearGradient: () => ({ addColorStop: () => {} })
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

describe("chrome scene (single source of truth for SVG and canvas)", () => {
  it("SVG output is a pure serialization of the scene", () => {
    const c = chrome({ showNotifications: true, showNowPlaying: true, lockWidgets: [{ type: "battery" }] });
    const scene = buildChromeScene(c, W, H, "u");
    expect(screenChromeElements(c, W, H, "u")).toBe(chromeOpsToSvg(scene.under) + chromeOpsToSvg(scene.over));
    expect(screenClockElements(c, W, H, "u")).toBe(chromeOpsToSvg(scene.under));
    expect(screenOverlayElements(c, W, H, "u")).toBe(chromeOpsToSvg(scene.over));
    // The depth-effect split stays non-overlapping: clock layer vs overlay.
    expect(allOps(scene.under).some((op) => op.k === "text" && op.text === "9:41")).toBe(true);
    expect(allOps(scene.over).some((op) => op.k === "text" && op.text === "9:41")).toBe(true);
    expect(scene.under.some((op) => op.k === "text" && op.text === "Messages")).toBe(false);
    expect(allOps(scene.over).some((op) => op.k === "text" && op.text === "Messages")).toBe(true);
  });

  it("every primitive kind is handled by both backends", () => {
    const ops: ChromeOp[] = [
      { k: "rect", x: 1, y: 2, w: 30, h: 40, fill: "#ff0000" },
      { k: "rect", x: 1, y: 2, w: 30, h: 40, r: 6, fill: "#00ff00", opacity: 0.5 },
      { k: "rect", x: 1, y: 2, w: 30, h: 40, r: 3, fill: "none", stroke: "#000000", strokeW: 2 },
      { k: "circle", cx: 50, cy: 50, r: 10, fill: "#123456" },
      {
        k: "circle",
        cx: 50,
        cy: 50,
        r: 10,
        fill: "none",
        stroke: "#123456",
        strokeW: 2,
        linecap: "round",
        dash: [4, 6],
        dashRotate: 90
      },
      { k: "path", d: [["M", 0, 0], ["L", 10, 0], ["H", 20], ["A", 5, 5, 0, 0, 1, 30, 5], ["Z"]], fill: "#abcdef" },
      { k: "text", x: 10, y: 20, text: "A < B", size: 12, weight: 600, fill: "#ffffff", family: "sans-serif", anchor: "middle" },
      { k: "text", x: 10, y: 20, text: "82", size: 12, fill: "#ffffff", family: "sans-serif", anchor: "middle", blend: "difference" },
      { k: "vgrad", id: "g", x: 0, y: 0, w: 100, h: 100, from: "#000000", to: "#ffffff" },
      {
        k: "clip",
        id: "c",
        x: 0,
        y: 0,
        w: 50,
        h: 50,
        r: 8,
        children: [{ k: "rect", x: 0, y: 0, w: 50, h: 50, fill: "#111111" }]
      }
    ];
    const svg = chromeOpsToSvg(ops);
    expect(svg).not.toMatch(/undefined|NaN|\[object/);
    expect(svg).toContain(">A &lt; B</text>");
    expect(svg).toContain('style="mix-blend-mode:difference"');
    expect(svg).toContain('<clipPath id="c"><rect x="0" y="0" width="50" height="50" rx="8"/></clipPath>');
    expect(svg).toContain('stroke-dasharray="4 6" transform="rotate(90 50 50)"');

    const { ctx, calls } = stubCtx();
    paintChromeOps(ctx, ops);
    // Sharp rect + gradient rect + the sharp rect inside the clip group use
    // fillRect; rounded/stroked/path/circle use fill().
    expect(calls.fillRect).toHaveLength(3);
    // Rounded rect, filled circle and the filled path go through fill().
    expect(calls.fills).toBe(3);
    expect(calls.strokes).toBeGreaterThanOrEqual(2);
    expect(calls.clips).toBe(1);
    expect(calls.fillText).toEqual(["A < B", "82"]);
  });

  it("replays SVG arc commands with the center the markup implies", () => {
    const arcOp = (sweep: number): ChromeOp[] => [
      { k: "path", d: [["M", -10, 0], ["A", 10, 10, 0, 0, sweep, 10, 0]], fill: "none", stroke: "#000000", strokeW: 2 }
    ];
    const upper = stubCtx();
    paintChromeOps(upper.ctx, arcOp(1));
    expect(upper.calls.arc[0]).toEqual([0, 0, 10, Math.PI, 0, false]);

    const lower = stubCtx();
    paintChromeOps(lower.ctx, arcOp(0));
    expect(lower.calls.arc[0]).toEqual([0, 0, 10, Math.PI, 0, true]);
  });

  it("builds and paints a full matrix of chrome configurations", () => {
    const configs: Array<Partial<ScreenChrome>> = [
      { style: "lock", showNotifications: true },
      { style: "lock", showNotifications: true, notificationStyle: "stack", showNowPlaying: true },
      { style: "lock", showNotifications: true, notificationStyle: "icons", os: "android" },
      { style: "lock", showNotifications: true, notificationStyle: "count", os: "ios" },
      {
        style: "lock",
        showLockIcon: true,
        showLockHint: true,
        lockWidgets: [{ type: "weather" }, { type: "battery" }],
        clockLayout: "compact"
      },
      {
        style: "lock",
        os: "android",
        showLockIcon: true,
        showGlanceWeather: true,
        showNotifications: true,
        notificationStyle: "stack"
      },
      {
        style: "lock",
        lockShortcutLeft: "wallet",
        lockShortcutRight: "dnd",
        showNowPlaying: true,
        nowPlayingTemplate: "flight",
        nowPlayingMeta: "UA 214"
      },
      { style: "lock", batteryCharging: true, showBatteryPercentage: true, batteryLevel: 20 },
      {
        style: "home",
        os: "android",
        widgets: [{ type: "clock" }, { type: "weather" }],
        folders: [{ label: "Social", color: "#ff00aa" }],
        dockIcons: [{ label: "Phone", color: "#1a73e8", emoji: "📞" }]
      },
      {
        style: "home",
        os: "ios",
        widgets: [{ type: "clock" }],
        folders: [{ label: "Social", color: "#ff00aa" }],
        dockIcons: [{ label: "Phone", color: "#1a73e8", emoji: "📞" }]
      },
      { style: "statusBar" }
    ];
    for (const cfg of configs) {
      const c = chrome(cfg);
      const frame = cfg.os === "android" ? "pixel8pro" : "iphone15";
      const { under, over } = buildChromeScene(c, W, H, "t", frame);
      expect(under.length + over.length).toBeGreaterThan(0);
      const svg = chromeOpsToSvg(under) + chromeOpsToSvg(over);
      expect(svg).not.toMatch(/undefined|NaN|\[object/);
      expect(svg.length).toBeGreaterThan(50);
      const { ctx, calls } = stubCtx();
      expect(() => paintChromeOps(ctx, under)).not.toThrow();
      expect(() => paintChromeOps(ctx, over)).not.toThrow();
      expect(calls.fillText.length).toBeGreaterThan(0);
    }
  });
});
