import type { ScreenChrome } from "@/lib/types/editor";
import type { ChromeOp } from "@/lib/render/drawOps";
import { mediaControlsOps } from "@/lib/render/chrome/glyphs";
import {
  type ChromePalette,
  cardClipId,
  lockActivityArt,
  lockActivityMeta,
  lockActivityProgress,
  lockActivityTemplate,
  lockNowPlaying,
  showsNowPlaying,
  textOp
} from "@/lib/render/chrome/resolvers";

export interface NowPlayingParams {
  chrome: ScreenChrome;
  w: number;
  h: number;
  uid: string;
  os: string;
  palette: ChromePalette;
  notifBg: string;
  bottomAnchored: boolean;
  notifTop: number;
  notifBottom: number;
  clockBottom: number;
  widgetsBottom: number;
}

/** Now Playing / Live Activity card: above the notifications on iOS (like the
 *  real player), below them on Android. Clips its text block to the card
 *  bounds and paints the media controls row for the music template. */
export function pushNowPlaying(out: ChromeOp[], p: NowPlayingParams): void {
  const { chrome, w, h, uid, os, palette, notifBg, bottomAnchored, notifTop, notifBottom, clockBottom, widgetsBottom } = p;
  if (!showsNowPlaying(chrome, os)) return;
  const { fg, fgDim } = palette;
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
  out.push({ k: "rect", x: npX, y: npTop, w: npW, h: npH, r: npR, fill: notifBg });
  const artS = npH * 0.46;
  const artX = npX + npH * 0.15;
  const artY = npTop + (npH - artS) / 2;
  out.push({ k: "rect", x: artX, y: artY, w: artS, h: artS, r: artS * 0.24, fill: np.artColor });
  const glyphSize = artS * 0.52;
  out.push(
    textOp({
      x: artX + artS / 2,
      y: artY + artS * 0.24,
      text: lockActivityArt(template),
      size: glyphSize,
      weight: 600,
      fill: "#ffffff",
      anchor: "middle"
    })
  );
  const titleX = artX + artS + npH * 0.13;
  const trackX = titleX;
  const trackW = npX + npW - titleX - npH * 0.15;
  const trackH = Math.max(2, h * 0.0045);
  const cardChildren: ChromeOp[] = [];
  if (isMusic) {
    const trackY = npTop + npH * 0.47;
    const timeY = npTop + npH * 0.545;
    const timeSize = npH * 0.085;
    cardChildren.push(
      textOp({ x: titleX, y: npTop + npH * 0.09, text: np.title, size: npH * 0.14, weight: 600, fill: fg }),
      textOp({ x: titleX, y: npTop + npH * 0.27, text: np.artist, size: npH * 0.11, weight: 400, fill: fgDim }),
      { k: "rect", x: trackX, y: trackY, w: trackW, h: trackH, r: trackH / 2, fill: fg, opacity: 0.25 },
      { k: "rect", x: trackX, y: trackY, w: trackW * progress, h: trackH, r: trackH / 2, fill: fg },
      textOp({ x: trackX, y: timeY, text: "1:12", size: timeSize, weight: 500, fill: fgDim }),
      textOp({ x: trackX + trackW, y: timeY, text: "-2:47", size: timeSize, weight: 500, fill: fgDim, anchor: "end" })
    );
  } else {
    // Live Activity: title + trailing details, artist, progress bar.
    const trackY = npTop + npH * 0.66;
    cardChildren.push(
      textOp({ x: titleX, y: npTop + npH * 0.16, text: np.title, size: npH * 0.15, weight: 600, fill: fg })
    );
    if (meta) {
      cardChildren.push(
        textOp({ x: trackX + trackW, y: npTop + npH * 0.16, text: meta, size: npH * 0.13, weight: 600, fill: fg, anchor: "end" })
      );
    }
    cardChildren.push(
      textOp({ x: titleX, y: npTop + npH * 0.38, text: np.artist, size: npH * 0.12, weight: 400, fill: fgDim }),
      { k: "rect", x: trackX, y: trackY, w: trackW, h: trackH, r: trackH / 2, fill: fg, opacity: 0.25 },
      { k: "rect", x: trackX, y: trackY, w: trackW * progress, h: trackH, r: trackH / 2, fill: fg }
    );
  }
  out.push({ k: "clip", id: npClip, x: npX, y: npTop, w: npW, h: npH, r: npR, children: cardChildren });
  if (isMusic) {
    out.push(...mediaControlsOps(titleX + trackW / 2, npTop + npH * 0.8, npH * 0.105, fg));
  }
}
