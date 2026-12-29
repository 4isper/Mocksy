import type { ScreenChrome } from "@/lib/types/editor";
import { ANDROID_GRID_APPS } from "@/lib/render/chrome/constants";

/** True when the chrome draws the Android home screen (os "android" + "home"):
 *  a Google search bar, a 4×5 app grid and a dock over the media wallpaper. */
export function isAndroidHome(chrome: ScreenChrome): boolean {
  return chrome.os === "android" && chrome.style === "home";
}

/** Android home-grid app icons to render: the chrome's custom list when present
 *  (first 20), otherwise the default labeled grid. */
export function androidGridApps(chrome: ScreenChrome): Array<{ label: string; color: string; emoji?: string }> {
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
