import type { MockupFrame, ScreenChrome } from "@/lib/types/editor";
import type { ChromeOp } from "@/lib/render/drawOps";
import { getChromeSpec } from "@/lib/render/deviceChrome";
import {
  chromePalette,
  lockDimAlpha,
  lockShortcutsVisible,
  lockSurfaceBg,
  showsNowPlaying,
  showsTopContent
} from "@/lib/render/chrome/resolvers";
import { pushShortcuts } from "@/lib/render/chrome/shortcuts";
import { pushHomeScreen } from "@/lib/render/chrome/home";
import { pushStatusBar } from "@/lib/render/chrome/statusBar";
import { lockClockMetrics, pushClockLayer, pushLockIcon } from "@/lib/render/chrome/clock";
import { pushNotifications } from "@/lib/render/chrome/notifications";
import { pushNowPlaying } from "@/lib/render/chrome/nowPlaying";
import { pushBottomChrome } from "@/lib/render/chrome/bottom";

/** Builds the chrome scene: `under` is the lock layer painted below a depth
 *  subject (dim, top scrim, clock/date, widgets), `over` is everything painted
 *  above it. Each section module owns its slice of the scene; this function
 *  only wires them together in paint order. Both backends (SVG + canvas)
 *  consume this single description. */
export function buildChromeScene(
  chrome: ScreenChrome,
  w: number,
  h: number,
  uid = "sc",
  frame?: MockupFrame
): { under: ChromeOp[]; over: ChromeOp[] } {
  const spec = getChromeSpec(frame);
  const os = chrome.os ?? "ios";
  const palette = chromePalette(chrome);
  const { topFrom } = palette;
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
  const showNowPlaying = showsNowPlaying(chrome, os);
  // Paint groups for the depth-effect sandwich (under/over the subject).
  const under: ChromeOp[] = [];
  const over: ChromeOp[] = [];

  // Wallpaper dim behind the lock chrome (modern-OS legibility scrim).
  const dim = chrome.style === "lock" && os !== "desktop" ? lockDimAlpha(chrome) : 0;
  if (dim > 0) {
    under.push({ k: "rect", x: 0, y: 0, w, h, fill: "#000000", opacity: Math.round(dim * 100) / 100 });
  }

  if (showsTopContent(chrome)) {
    under.push({ k: "vgrad", id: `${uid}-top`, x: 0, y: 0, w, h: h * 0.3, from: topFrom, to: "rgba(0,0,0,0)" });
  }

  // Bottom legibility scrim for the bottom-anchored iOS lock block.
  const showsBottomContent = bottomAnchored && (chrome.showNotifications === true || showNowPlaying);
  if (showsBottomContent) {
    over.push({ k: "vgrad", id: `${uid}-bottom`, x: 0, y: h * 0.6, w, h: h * 0.4, from: "rgba(0,0,0,0)", to: topFrom });
  }

  pushShortcuts(over, { chrome, w, h, shotD, shotCy, shortcutsOn, palette });
  pushHomeScreen(over, { chrome, w, h, spec, os, palette });
  pushStatusBar(over, { chrome, w, h, spec, os, uid, frame, palette });

  // Lock-screen clock/date geometry, computed for both the clock block and the
  // stack underneath it (widgets → notifications → Now Playing).
  const metrics = lockClockMetrics(chrome, h, spec, os);
  pushClockLayer(under, { chrome, w, h, os, palette, metrics, notifBg });
  pushLockIcon(over, { chrome, w, h, spec, os, shotCy, palette });
  const { notifTop, notifBottom } = pushNotifications(over, {
    chrome,
    w,
    h,
    uid,
    spec,
    os,
    palette,
    notifBg,
    bottomAnchored,
    shotTop,
    shortcutsOn,
    clockBottom: metrics.clockBottom,
    widgetsBottom: metrics.widgetsBottom
  });
  pushNowPlaying(over, {
    chrome,
    w,
    h,
    uid,
    os,
    palette,
    notifBg,
    bottomAnchored,
    notifTop,
    notifBottom,
    clockBottom: metrics.clockBottom,
    widgetsBottom: metrics.widgetsBottom
  });
  pushBottomChrome(over, { chrome, w, h, spec, os, palette });

  return { under, over };
}
