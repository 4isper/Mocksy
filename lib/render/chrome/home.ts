import type { ScreenChrome } from "@/lib/types/editor";
import type { ChromeOp } from "@/lib/render/drawOps";
import type { ChromeSpec } from "@/lib/render/deviceChrome";
import { ANDROID_DOCK_COLORS, SCREEN_CHROME_DOCK_COLORS, SCREEN_CHROME_EMOJI_FONT } from "@/lib/render/chrome/constants";
import { androidGridApps, androidGridGeom, isAndroidHome, type AndroidGridGeom } from "@/lib/render/chrome/grid";
import { androidGoogleGlyphOps, searchLensOps, searchMicOps, superellipseOp } from "@/lib/render/chrome/glyphs";
import { type ChromePalette, textOp } from "@/lib/render/chrome/resolvers";

/** Android home-screen folder tile: a rounded square with offset mini-app dots
 *  (a recognizable folder stub) plus the folder's label underneath. */
export function androidFolderOps(
  cx: number,
  cy: number,
  iconSize: number,
  color: string,
  label: string,
  labelSize: number,
  fg: string
): ChromeOp[] {
  const s = iconSize * 0.7;
  const r = s * 0.24;
  const x = cx - s / 2;
  const y = cy - s / 2;
  const dot = s * 0.16;
  const dx = s * 0.42;
  return [
    { k: "rect", x, y, w: s, h: s, r, fill: color, opacity: 0.92 },
    // Three mini-app dots (two top, one bottom-left) suggesting a nested stack.
    { k: "circle", cx: cx - dx, cy: cy - dx, r: dot, fill: fg, opacity: 0.28 },
    { k: "circle", cx: cx + dx, cy: cy - dx, r: dot, fill: fg, opacity: 0.28 },
    { k: "circle", cx: cx - dx, cy: cy + dx, r: dot, fill: fg, opacity: 0.28 },
    textOp({
      x: cx,
      y: cy + iconSize / 2 + labelSize * 0.55,
      text: label || "Folder",
      size: labelSize,
      weight: 500,
      fill: fg,
      anchor: "middle"
    })
  ];
}

/** Android home widget cards rendered in the reserved band above the app grid.
 *  Each widget occupies one full-width row. Clock: large time + date. Weather:
 *  city, large temperature and a condition icon. */
export function androidWidgetsOps(
  widgets: Array<{ type: "clock" | "weather" }>,
  w: number,
  top: number,
  rowH: number,
  h: number
): ChromeOp[] {
  const ops: ChromeOp[] = [];
  widgets.forEach((widget, i) => {
    const y = top + i * rowH;
    const pad = w * 0.02;
    const cardX = pad;
    const cardY = y + rowH * 0.08;
    const cardW = w - pad * 2;
    const cardH = rowH * 0.84;
    ops.push({ k: "rect", x: cardX, y: cardY, w: cardW, h: cardH, r: cardH * 0.22, fill: "rgba(255,255,255,0.92)" });
    if (widget.type === "clock") {
      const timeSize = cardH * 0.5;
      const dateSize = h * 0.018;
      ops.push(
        textOp({ x: cardX + cardH * 0.55, y: cardY + cardH * 0.16, text: "9:41", size: timeSize, weight: 600, fill: "#0a0a0a" }),
        textOp({ x: cardX + cardH * 0.55, y: cardY + cardH * 0.62, text: "Tuesday, Sep 2", size: dateSize, weight: 500, fill: "#6b7280" })
      );
    } else {
      const tempSize = cardH * 0.5;
      const citySize = h * 0.018;
      ops.push(
        textOp({ x: cardX + cardH * 0.52, y: cardY + cardH * 0.2, text: "San Francisco", size: citySize, weight: 500, fill: "#6b7280" }),
        textOp({ x: cardX + cardH * 0.52, y: cardY + cardH * 0.4, text: "72°", size: tempSize, weight: 600, fill: "#0a0a0a" })
      );
    }
  });
  return ops;
}

/** Pixel-style At a Glance bar: transparent date/weather rows above the app
 *  grid (no cards, like the real launcher). One row per widget. */
export function androidGlanceOps(
  widgets: Array<{ type: "clock" | "weather" }>,
  w: number,
  top: number,
  rowH: number,
  h: number,
  fg: string,
  fgDim: string
): ChromeOp[] {
  const ops: ChromeOp[] = [];
  const x = w * 0.07;
  widgets.slice(0, 2).forEach((widget, i) => {
    const y = top + i * rowH;
    if (widget.type === "clock") {
      ops.push(
        textOp({ x, y: y + rowH * 0.08, text: "9:41", size: rowH * 0.42, weight: 600, fill: fg }),
        textOp({ x, y: y + rowH * 0.56, text: "Tuesday, Sep 2", size: h * 0.018, weight: 500, fill: fgDim })
      );
    } else {
      ops.push(
        textOp({ x, y: y + rowH * 0.08, text: "San Francisco", size: h * 0.018, weight: 500, fill: fgDim }),
        textOp({ x, y: y + rowH * 0.34, text: "72°", size: rowH * 0.42, weight: 600, fill: fg })
      );
    }
  });
  return ops;
}

/** One home-grid cell: app tile (Material circle or iOS squircle) with emoji
 *  and label, or a folder tile. Shared by the Android and iOS home grids. */
export function homeGridCellOps(
  app: { label: string; color: string; emoji?: string } | null,
  folder: { label: string; color: string } | null,
  cx: number,
  cy: number,
  geom: AndroidGridGeom,
  fg: string,
  squircle: boolean
): ChromeOp[] {
  if (folder) {
    return androidFolderOps(cx, cy, geom.iconSize, folder.color, folder.label, geom.labelSize, fg);
  }
  const a = app!;
  const ops: ChromeOp[] = [
    squircle
      ? superellipseOp(cx - geom.iconSize / 2, cy - geom.iconSize / 2, geom.iconSize, geom.iconSize, a.color)
      : { k: "circle", cx, cy, r: geom.iconSize / 2, fill: a.color }
  ];
  if (a.emoji) {
    ops.push(
      textOp({
        x: cx,
        y: cy - geom.iconSize * 0.12,
        text: a.emoji,
        size: geom.iconSize * 0.78,
        fill: "#ffffff",
        anchor: "middle",
        family: SCREEN_CHROME_EMOJI_FONT
      })
    );
  }
  ops.push(
    textOp({
      x: cx,
      y: geom.labelY(cy),
      text: a.label || "App",
      size: geom.labelSize,
      weight: 500,
      fill: fg,
      anchor: "middle"
    })
  );
  return ops;
}

export interface HomeScreenParams {
  chrome: ScreenChrome;
  w: number;
  h: number;
  spec: ChromeSpec;
  os: string;
  palette: ChromePalette;
}

/** Home screen section: Android (search bar + glance widgets + circle grid +
 *  pill dock) or iOS (widget cards + squircle grid + page dots + dock), drawn
 *  over the media wallpaper. No-op unless the chrome is a home screen with the
 *  dock enabled. */
export function pushHomeScreen(out: ChromeOp[], p: HomeScreenParams): void {
  const { chrome, w, h, spec, os, palette } = p;
  const { fg, fgDim } = palette;
  const dockBackground = chrome.dockBackground ?? palette.dockBg;
  const dockColors = chrome.dockColors?.length ? chrome.dockColors : SCREEN_CHROME_DOCK_COLORS;

  if (chrome.style === "home" && chrome.showDock && isAndroidHome(chrome)) {
    // Android home screen: Google search bar + 4×5 app grid + dock over the
    // media wallpaper. Only the status-bar scrim is drawn above the search bar.
    const statusH = h * (spec.statusBarTimeY + spec.statusBarFontSize * 1.2);
    // Google search pill: a white rounded bar with the multicolor "G".
    const barW = w * 0.86;
    const barH = h * 0.05;
    const barX = (w - barW) / 2;
    const barY = statusH + h * 0.018;
    out.push({ k: "rect", x: barX, y: barY, w: barW, h: barH, r: barH / 2, fill: "rgba(255,255,255,0.94)" });
    const gY = barY + barH / 2;
    out.push(...androidGoogleGlyphOps(barX + barH * 0.8, gY, barH * 0.5));
    out.push(
      textOp({ x: barX + barH * 1.7, y: barY + barH * 0.36, text: "Search", size: barH * 0.42, weight: 400, fill: "#9aa0a6" })
    );
    // Microphone + Lens actions at the right end of the pill.
    out.push(...searchMicOps(barX + barW - barH * 1.18, gY, barH));
    out.push(...searchLensOps(barX + barW - barH * 0.62, gY, barH));

    // App grid: circular Material icons with labels (column/row counts are
    // user-configurable).
    const widgetRows = Math.min(chrome.widgets?.length ?? 0, 2);
    const grid = androidGridGeom(
      w,
      h,
      barY,
      barH,
      spec.dock.height,
      spec.dock.bottomOffset,
      chrome.gridCols ?? 4,
      chrome.gridRows ?? 5,
      widgetRows
    );
    // At a Glance bar above the app grid (transparent, like the launcher).
    if (widgetRows > 0) {
      const widgetTop = barY + barH + h * 0.03;
      const glanceWidgets = (chrome.widgets ?? []).slice(0, 2);
      out.push(...androidGlanceOps(glanceWidgets, w, widgetTop, grid.widgetRowHeight, h, fg, fgDim));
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
          out.push(...homeGridCellOps(apps[i]!, null, cx, cy, grid, fg, false));
        } else {
          out.push(...homeGridCellOps(null, folders[i - apps.length]!, cx, cy, grid, fg, false));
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
    out.push({ k: "rect", x: dockX, y: dockBarY, w: dockW, h: dockBar, r: dockBar / 2, fill: dockBackground });
    const dsize = dockHPx * 0.72;
    const dgap = (dockW - dsize * dockIcons) / (dockIcons + 1);
    const diconY = dockBarY + (dockBar - dsize) / 2;
    const aCustomIcons = chrome.dockIcons?.length ? chrome.dockIcons : null;
    ANDROID_DOCK_COLORS.forEach((color, i) => {
      const diconX = dockX + dgap + i * (dsize + dgap);
      const tile = aCustomIcons?.[i];
      const centerX = diconX + dsize / 2;
      const centerY = diconY + dsize / 2;
      out.push({ k: "circle", cx: centerX, cy: centerY, r: dsize / 2, fill: tile ? tile.color : color });
      if (tile?.emoji) {
        out.push(
          textOp({
            x: centerX,
            y: diconY + dsize * 0.12,
            text: tile.emoji,
            size: dsize * 0.72,
            fill: "#ffffff",
            anchor: "middle",
            family: SCREEN_CHROME_EMOJI_FONT
          })
        );
      }
    });
  } else if (chrome.style === "home" && chrome.showDock && os !== "desktop" && !isAndroidHome(chrome)) {
    // iOS home screen: widget band + app grid with squircle tiles, page dots
    // and dock over the media wallpaper (no dock labels, like the real OS).
    const statusH = h * (spec.statusBarTimeY + spec.statusBarFontSize * 1.2);
    // Home widgets in the reserved band above the app grid.
    const widgetRows = Math.min(chrome.widgets?.length ?? 0, 2);
    const grid = androidGridGeom(
      w,
      h,
      statusH,
      0,
      spec.dock.height,
      spec.dock.bottomOffset,
      chrome.gridCols ?? 4,
      chrome.gridRows ?? 5,
      widgetRows
    );
    if (widgetRows > 0) {
      const widgetTop = statusH + h * 0.03;
      const homeWidgets = (chrome.widgets ?? []).slice(0, 2);
      out.push(...androidWidgetsOps(homeWidgets, w, widgetTop, grid.widgetRowHeight, h));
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
          out.push(...homeGridCellOps(apps[i]!, null, cx, cy, grid, fg, true));
        } else {
          out.push(...homeGridCellOps(null, folders[i - apps.length]!, cx, cy, grid, fg, true));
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
      out.push({ k: "circle", cx: w / 2 + k * dotPitch, cy: dotsY, r: dotR, fill: fg, opacity: idx === 1 ? 1 : 0.4 });
    });

    // iOS dock: rounded rect with colored app icons (no labels, like the OS).
    const dockW = w * 0.94;
    const dockH = dockHPx;
    const dockX = (w - dockW) / 2;
    const dockY = dockTop;
    out.push({ k: "rect", x: dockX, y: dockY, w: dockW, h: dockH, r: dockH * 0.4, fill: dockBackground });
    const size = w * spec.dock.iconSize;
    const gap = (dockW - size * 4) / 5;
    const iconY = dockY + (dockH - size) / 2;
    const customIcons = chrome.dockIcons?.length ? chrome.dockIcons : null;
    dockColors.forEach((color, i) => {
      const iconX = dockX + gap + i * (size + gap);
      const tile = customIcons?.[i];
      // Custom launcher tile: colored squircle + optional emoji glyph.
      out.push(superellipseOp(iconX, iconY, size, size, tile ? tile.color : color));
      if (tile?.emoji) {
        out.push(
          textOp({
            x: iconX + size / 2,
            y: iconY + size * 0.15,
            text: tile.emoji,
            size: size * 0.72,
            fill: "#ffffff",
            anchor: "middle",
            family: SCREEN_CHROME_EMOJI_FONT
          })
        );
      }
    });
  }
}
