import type { ScreenChrome } from "@/lib/types/editor";
import type { ChromeOp } from "@/lib/render/drawOps";
import type { ChromeSpec } from "@/lib/render/deviceChrome";
import { NOTIFICATION_APPS } from "@/lib/render/chrome/constants";
import { superellipseOp } from "@/lib/render/chrome/glyphs";
import {
  type ChromePalette,
  cardClipId,
  lockNotificationStyle,
  lockStackCardBg,
  textOp
} from "@/lib/render/chrome/resolvers";

/** Notification cards to render: the chrome's custom list when present,
 *  otherwise the default Messages/Calendar pair. */
export function notificationApps(chrome: ScreenChrome): Array<{ name: string; subtitle: string; color: string }> {
  if (chrome.notifications?.length) {
    return chrome.notifications.slice(0, 4).map((n) => ({ name: n.app, subtitle: n.subtitle, color: n.color }));
  }
  return NOTIFICATION_APPS.map((n) => ({ name: n.app, subtitle: n.subtitle, color: n.color }));
}

/** One lock-screen notification card. With `compact`, only the header strip
 *  is drawn (mini icon + title, no subtitle) for the cards peeking from
 *  behind the front of the iOS-style stack. Texts are clipped to the card
 *  bounds so long custom strings can't spill over the wallpaper (real OS
 *  truncates instead). */
export function notificationCardOps(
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
): ChromeOp[] {
  const children: ChromeOp[] = [{ k: "rect", x: cardX, y: cardY, w: cardW, h: cardH, r: cardR, fill: bg }];
  if (compact) {
    const icon = cardH * 0.26;
    const ix = cardX + cardH * 0.18;
    const iy = cardY + cardH * 0.08;
    const titleX = ix + icon + cardH * 0.14;
    const titleSize = cardH * 0.2;
    children.push(
      superellipseOp(ix, iy, icon, icon, app.color),
      textOp({ x: titleX, y: cardY + cardH * 0.12, text: app.name, size: titleSize, weight: 600, fill: fg })
    );
  } else {
    const icon = cardH * 0.6;
    const ix = cardX + cardH * 0.18;
    const iy = cardY + (cardH - icon) / 2;
    const titleX = ix + icon + cardH * 0.18;
    const titleSize = cardH * 0.24;
    const subSize = cardH * 0.2;
    children.push(
      superellipseOp(ix, iy, icon, icon, app.color),
      textOp({ x: titleX, y: cardY + cardH * 0.34, text: app.name, size: titleSize, weight: 600, fill: fg }),
      textOp({ x: titleX, y: cardY + cardH * 0.72, text: app.subtitle, size: subSize, weight: 400, fill: fgDim })
    );
  }
  return [{ k: "clip", id: clipId, x: cardX, y: cardY, w: cardW, h: cardH, r: cardR, children }];
}

/** Slim header bar peeking below the front of the bottom-anchored iOS stack:
 *  app icon + name, bottom-aligned so the visible strip shows complete
 *  content (never sliced text). */
export function notificationBarOps(
  app: { name: string; subtitle: string; color: string },
  barX: number,
  barY: number,
  barW: number,
  barH: number,
  barR: number,
  bg: string,
  fg: string,
  clipId = "sc-clip"
): ChromeOp[] {
  const pad = barH * 0.08;
  const ch = barH * 0.5;
  const top = barY + barH - pad - ch;
  const icon = ch;
  const ix = barX + barH * 0.3;
  const titleX = ix + icon + barH * 0.24;
  const titleSize = ch * 0.62;
  return [
    {
      k: "clip",
      id: clipId,
      x: barX,
      y: barY,
      w: barW,
      h: barH,
      r: barR,
      children: [
        { k: "rect", x: barX, y: barY, w: barW, h: barH, r: barR, fill: bg },
        superellipseOp(ix, top, icon, icon, app.color),
        textOp({ x: titleX, y: top + (ch - titleSize * 0.72) / 2, text: app.name, size: titleSize, weight: 600, fill: fg })
      ]
    }
  ];
}

export interface NotificationsParams {
  chrome: ScreenChrome;
  w: number;
  h: number;
  uid: string;
  spec: ChromeSpec;
  os: string;
  palette: ChromePalette;
  notifBg: string;
  bottomAnchored: boolean;
  shotTop: number;
  shortcutsOn: boolean;
  clockBottom: number;
  widgetsBottom: number;
}

/** Notification block edges; on iOS the block is bottom-anchored (above the
 *  shortcuts/indicator) like the real lock screen, and the Now Playing card
 *  sits above it. Android keeps the top-anchored flow under the clock.
 *  Returns the block's vertical edges so the player can stack against it. */
export function pushNotifications(
  out: ChromeOp[],
  p: NotificationsParams
): { notifTop: number; notifBottom: number } {
  const { chrome, w, h, uid, spec, os, palette, notifBg, bottomAnchored, shotTop, shortcutsOn, clockBottom, widgetsBottom } = p;
  const { fg, fgDim } = palette;
  const notifStyle = lockNotificationStyle(chrome);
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
        out.push({ k: "circle", cx: ix, cy: cyI, r, fill: app.color });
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
      out.push(
        { k: "rect", x: pillX, y: pillTop, w: pillW, h: pillH, r: pillH / 2, fill: notifBg },
        textOp({
          x: w / 2,
          y: pillTop + (pillH - labelSize * 0.72) / 2,
          text: label,
          size: labelSize,
          weight: 600,
          fill: fg,
          anchor: "middle"
        })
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
        out.push(
          ...notificationCardOps(apps[0]!, cardX, top, cardW, cardH, cardR, notifBg, fg, fgDim, false, cardClipId(uid, cardX, top, cardW, cardH))
        );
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
          out.push(
            ...notificationBarOps(apps[k]!, cardX, barTop, cardW, barH, cardR, lockStackCardBg(chrome, k), fg, cardClipId(uid, cardX, barTop, cardW, barH))
          );
        }
        out.push(
          ...notificationCardOps(apps[0]!, cardX, frontTop, cardW, cardH, cardR, notifBg, fg, fgDim, false, cardClipId(uid, cardX, frontTop, cardW, cardH))
        );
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
        out.push(
          ...notificationCardOps(app, cardX, cyTop, cardW, cardH, cardR, bg, fg, fgDim, k !== 0, cardClipId(uid, cardX, cyTop, cardW, cardH))
        );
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
        out.push(
          ...notificationCardOps(app, cardX, cyTop, cardW, cardH, cardR, notifBg, fg, fgDim, false, cardClipId(uid, cardX, cyTop, cardW, cardH))
        );
      });
      notifTop = top;
      notifBottom = bottomAnchored ? stackBottom : top + apps.length * (cardH + gap) - gap;
    }
  }
  return { notifTop, notifBottom };
}
