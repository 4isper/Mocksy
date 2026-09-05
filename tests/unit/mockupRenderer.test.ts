import { describe, expect, it } from "vitest";
import { buildSceneCss, buildEntranceAnimationCss, buildEntranceKeyframeCss, buildEntranceKeyframesStyle } from "@/lib/render/mockupRenderer";
import { FRAME_SPECS } from "@/lib/render/frames";
import { initialScene } from "@/lib/state/editorStore";
import type { EditorScene, MediaLayer } from "@/lib/types/editor";

function layer(overrides: Partial<MediaLayer> = {}): MediaLayer {
  return { ...initialScene.layers[0]!, id: overrides.id ?? "layer-test", ...overrides };
}

function base(overrides: { layer?: Partial<MediaLayer> } & Partial<EditorScene> = {}): EditorScene {
  const l = layer(overrides.layer ?? {});
  const { layer: _layer, ...sceneOverrides } = overrides;
  return { ...initialScene, layers: [l], activeLayerId: l.id, ...sceneOverrides };
}

describe("buildSceneCss", () => {
  it("applies a solid background when mode is solid", () => {
    const { container } = buildSceneCss(base({ backgroundMode: "solid", backgroundColor: "#09090b" }));
    expect(container.background).toBe("#09090b");
  });

  it("applies a gradient background when mode is gradient", () => {
    const { container } = buildSceneCss(
      base({ backgroundMode: "gradient", gradientFrom: "#1d4ed8", gradientTo: "#7c3aed" })
    );
    expect(container.background).toContain("linear-gradient(120deg, #1d4ed8, #7c3aed)");
  });

  it("applies transparent background when mode is transparent", () => {
    const { container } = buildSceneCss(base({ backgroundMode: "transparent" }));
    expect(container.background).toBe("transparent");
  });

  it("does not scale the frame by zoom (zoom is applied by AnimationLayer)", () => {
    const scaled = buildSceneCss(base({ layer: { zoom: 1.2 } })).frame.transform;
    const unscaled = buildSceneCss(base({ layer: { zoom: 1 } })).frame.transform;
    expect(scaled).toBe("none");
    expect(unscaled).toBe("none");
  });

  it("establishes a positioning context so media/overlay anchor to the frame", () => {
    // The absolutely-positioned media and overlay skin must inset relative to
    // the frame, not the canvas; otherwise they drift once the frame is
    // contained (and centered) inside the canvas.
    expect(buildSceneCss(base({ frame: "iphone15" })).frame.position).toBe("relative");
    expect(buildSceneCss(base({ frame: "none" })).frame.position).toBe("relative");
  });

  it("uses overlay asset for iphone15 and omits frame border", () => {
    const css = buildSceneCss(base({ frame: "iphone15" }));
    expect(css.frameOverlay).toMatch(/iphone15\.svg$/);
    expect(css.frame.border).toBe("none");
    expect(css.frame.backdropFilter).toBe("none");
  });

  it("drops the rectangular CSS shadow for overlay frames (skin carries its own)", () => {
    const overlay = buildSceneCss(base({ frame: "iphone15" }));
    const cssOnly = buildSceneCss(base({ frame: "none" }));
    expect(overlay.frame.boxShadow).toBe("none");
    expect(overlay.frame.borderRadius).toBe(0);
    expect(cssOnly.frame.boxShadow).toContain("70px");
    // The body-shaped shadow lives on the frame group via filter, driven by
    // the Shadow control (scene.shadowOpacity).
    expect(overlay.frame.filter).toContain("drop-shadow");
    expect(overlay.frame.filter).toContain(String(overlayShadowOpacity()));
  });

  function overlayShadowOpacity() {
    return base({ frame: "iphone15" }).shadowOpacity;
  }

  it("adopts the overlay skin's aspect ratio for iphone15", () => {
    const overlay = buildSceneCss(base({ frame: "iphone15", aspectRatio: "16 / 9" })).frame;
    expect(overlay.aspectRatio).toBe("393 / 852");
  });

  it("keeps its own device aspect ratio for CSS-only frames, ignoring the scene", () => {
    const css = buildSceneCss(base({ frame: "iphone", aspectRatio: "16 / 9" })).frame;
    expect(css.aspectRatio).toBe("390 / 844");
  });

  it("sizes a portrait frame by its height so maxHeight never stretches it wide", () => {
    // On a wide (16/9) canvas a fixed width + maxHeight used to clamp the
    // height and stretch the phone into a wide rectangle, distorting the skin.
    const css = buildSceneCss(base({ frame: "iphone15", aspectRatio: "16 / 9" })).frame;
    expect(css.height).toBe("100%");
    expect(css.width).toBe("auto");
  });

  it("sizes a landscape frame by its width on a portrait canvas so it stays contained", () => {
    // A wide frame on a narrow (9/16) canvas must lean on the width limit,
    // otherwise maxWidth clamps the width and breaks the ratio.
    const css = buildSceneCss(base({ frame: "desktop", aspectRatio: "9 / 16" })).frame;
    expect(css.width).toBe("100%");
    expect(css.height).toBe("auto");
  });

  it("still follows the scene aspect ratio for the 'none' frame", () => {
    const css = buildSceneCss(base({ frame: "none", aspectRatio: "16 / 9" })).frame;
    expect(css.aspectRatio).toBe("16 / 9");
  });

  it("insets media to the SVG cutout for overlay frames (frame padding drops to 0)", () => {
    const overlay = buildSceneCss(base({ frame: "iphone15" }));
    const cssOnly = buildSceneCss(base({ frame: "none" })).frame;
    expect(overlay.frame.padding).toBe(0);
    // The media SLOT is the positioned/clipped frame; the media element fills
    // it and carries the rotate/scale transform.
    expect(overlay.mediaSlotStyle.position).toBe("absolute");
    // Percent-based inset matching the viewBox cutout (19/393, 19/852).
    expect(overlay.mediaSlotStyle.left).toBe(`${(19 / 393) * 100}%`);
    expect(overlay.mediaSlotStyle.top).toBe(`${(19 / 852) * 100}%`);
    expect(overlay.mediaSlotStyle.width).toBe(`${(355 / 393) * 100}%`);
    expect(overlay.mediaSlotStyle.height).toBe(`${(814 / 852) * 100}%`);
    expect(overlay.mediaStyle.width).toBe("100%");
    expect(overlay.mediaStyle.height).toBe("100%");
    expect(cssOnly.padding).toBe(FRAME_SPECS.none.padding);
  });

  it("converts cutout percentages off each skin's own viewBox", () => {
    const macbook = buildSceneCss(base({ frame: "macbook" }));
    expect(macbook.frame.aspectRatio).toBe("1600 / 1074");
    expect(macbook.mediaSlotStyle.left).toBe(`${(44 / 1600) * 100}%`);
    expect(macbook.mediaSlotStyle.top).toBe(`${(34 / 1074) * 100}%`);
    expect(macbook.mediaSlotStyle.width).toBe(`${(1512 / 1600) * 100}%`);
    expect(macbook.mediaSlotStyle.height).toBe(`${(982 / 1074) * 100}%`);
    const imac = buildSceneCss(base({ frame: "imac" }));
    expect(imac.frame.aspectRatio).toBe("1600 / 1420");
    expect(imac.mediaSlotStyle.left).toBe(`${(70 / 1600) * 100}%`);
    expect(imac.mediaSlotStyle.top).toBe(`${(80 / 1420) * 100}%`);
  });

  it("draws a CSS border for outline frames", () => {
    const { frame } = buildSceneCss(base({ frame: "none", stylePreset: "outline" }));
    expect(frame.border).toContain("solid");
    expect(frame.padding).toBeDefined();
  });

  it("applies blur backdrop for glass styles on non-overlay frames", () => {
    const { frame } = buildSceneCss(base({ frame: "none", stylePreset: "glassLight" }));
    expect(frame.backdropFilter).toBe("blur(10px)");
  });

  it("exposes the spec screen radius", () => {
    const { screenRadius } = buildSceneCss(base({ frame: "iphone16pro" }));
    expect(screenRadius).toBe(62);
  });

  it("pans media via object-position from mediaOffset fields", () => {
    const { mediaStyle } = buildSceneCss(base({ layer: { mediaOffsetX: 0.5, mediaOffsetY: -0.5 } }));
    expect(mediaStyle.objectPosition).toBe("75% 25%");
    const overlay = buildSceneCss(base({ frame: "iphone15", layer: { mediaOffsetX: -1, mediaOffsetY: 1 } }));
    expect(overlay.mediaStyle.objectPosition).toBe("0% 100%");
  });

  it("rotates the media via a CSS transform around its center", () => {
    const { mediaStyle } = buildSceneCss(base({ layer: { rotation: 45 } }));
    expect(mediaStyle.transform).toBe("rotate(45deg)");
    expect(mediaStyle.transformOrigin).toBe("center");
    const none = buildSceneCss(base({ layer: { rotation: 0 } }));
    expect(none.mediaStyle.transform).toBeUndefined();
  });

  it("renders the watch frame as a rounded rectangle (not a circle)", () => {
    const { frame } = buildSceneCss(base({ frame: "watch" }));
    // Overlay skins use the SVG body shape, so the CSS box has no border radius.
    expect(frame.borderRadius).toBe(0);
  });

  it("exposes the background image url and blur for image mode", () => {
    const css = buildSceneCss(
      base({ backgroundMode: "image", backgroundImageUrl: "data:image/png;base64,AAA", backgroundBlur: 12 })
    );
    expect(css.backgroundImage).toBe("data:image/png;base64,AAA");
    expect(css.backgroundBlur).toBe(12);
    // the container shows a neutral fallback so blurred edges have backing
    expect(css.container.background).toBe("#0a0a0f");
  });

  it("keeps backgroundImage null for non-image modes", () => {
    const solid = buildSceneCss(base({ backgroundMode: "solid", backgroundColor: "#09090b" }));
    expect(solid.backgroundImage).toBeNull();
    const gradient = buildSceneCss(base({ backgroundMode: "gradient" }));
    expect(gradient.backgroundImage).toBeNull();
  });

  it("uses object-fit cover by default and contain when set", () => {
    const cover = buildSceneCss(base({ layer: { mediaFit: "cover" } })).mediaStyle.objectFit;
    expect(cover).toBe("cover");
    const contain = buildSceneCss(base({ layer: { mediaFit: "contain" } })).mediaStyle.objectFit;
    expect(contain).toBe("contain");
  });

  it("builds a radial gradient with a middle stop when type is radial", () => {
    const { container } = buildSceneCss(
      base({ backgroundMode: "gradient", gradientType: "radial", gradientFrom: "#000000", gradientVia: "#111111", gradientTo: "#ffffff" })
    );
    expect(container.background).toBe("radial-gradient(circle at center, #000000, #111111, #ffffff)");
  });

  it("includes a middle stop in linear gradients when gradientVia is set", () => {
    const { container } = buildSceneCss(
      base({ backgroundMode: "gradient", gradientType: "linear", gradientFrom: "#1d4ed8", gradientVia: "#0ea5e9", gradientTo: "#7c3aed", gradientAngle: 90 })
    );
    expect(container.background).toBe("linear-gradient(90deg, #1d4ed8, #0ea5e9, #7c3aed)");
  });

  it("renders a dot pattern background with a tiled size", () => {
    const { container, backgroundSize } = buildSceneCss(base({ backgroundMode: "pattern", patternId: "dots" }));
    expect(container.background).toContain("radial-gradient(circle, rgba(255,255,255,0.15) 1px, transparent 1px)");
    expect(backgroundSize).toBe("20px 20px");
  });

  it("renders grid and diagonal patterns as repeating linear gradients", () => {
    const grid = buildSceneCss(base({ backgroundMode: "pattern", patternId: "grid" }));
    expect(grid.container.background).toContain("repeating-linear-gradient(0deg");
    expect(grid.backgroundSize).toBe("cover");
    const diagonal = buildSceneCss(base({ backgroundMode: "pattern", patternId: "diagonal" }));
    expect(diagonal.container.background).toContain("repeating-linear-gradient(45deg");
  });

  it("renders a noise pattern as an encoded SVG data URL", () => {
    const { container } = buildSceneCss(base({ backgroundMode: "pattern", patternId: "noise" }));
    expect(container.background).toContain("data:image/svg+xml");
    expect(container.background).toContain("feTurbulence");
  });

  it("renders plus, cross and triangle patterns as tiled SVG data URLs", () => {
    const plus = buildSceneCss(base({ backgroundMode: "pattern", patternId: "plus" }));
    expect(plus.container.background).toContain("data:image/svg+xml");
    expect(plus.backgroundSize).toBe("20px 20px");
    const cross = buildSceneCss(base({ backgroundMode: "pattern", patternId: "cross" }));
    expect(decodeURIComponent(String(cross.container.background))).toContain('stroke-width="2"');
    expect(cross.backgroundSize).toBe("20px 20px");
    const triangle = buildSceneCss(base({ backgroundMode: "pattern", patternId: "triangle" }));
    expect(decodeURIComponent(String(triangle.container.background))).toContain("M5 0L10 20");
    expect(triangle.backgroundSize).toBe("20px 20px");
  });

  it("falls back to transparent for an unknown pattern id", () => {
    const { container } = buildSceneCss(base({ backgroundMode: "pattern", patternId: "bogus" as never }));
    expect(container.background).toBe("transparent");
  });

  it("emits no screen chrome by default", () => {
    const css = buildSceneCss(base());
    expect(css.screenChrome).toBeNull();
    expect(css.screenClock).toBeNull();
  });

  it("splits clock and overlay chrome for the depth sandwich", () => {
    const css = buildSceneCss(base({ screen: { ...initialScene.screen, enabled: true, time: "10:10", date: "Someday" } }));
    expect(css.screenClock).toContain("Someday");
    expect(css.screenClock).toContain("10:10");
    expect(css.screenChrome).toContain("10:10"); // status time stays above
    expect(css.screenChrome).not.toContain("Someday"); // date stays below
  });

  it("emits the screen chrome SVG over the media area when enabled", () => {
    const css = buildSceneCss(base({ screen: { ...initialScene.screen, enabled: true } }));
    expect(css.screenChrome).toContain("<svg");
    expect(css.screenChrome).toContain("9:41");
    expect(css.screenChromeStyle.position).toBe("absolute");
    // The chrome must sit on the screen (the frame's cutout), not over the
    // device bezel — matching where the media and canvas exports draw it.
    expect(css.screenChromeStyle.left).toBe(`${(19 / 390) * 100}%`);
    expect(css.screenChromeStyle.top).toBe(`${(19 / 844) * 100}%`);
    expect(css.screenChromeStyle.pointerEvents).toBe("none");
    // Overlay skins define the screen via a cutout, so the chrome viewBox
    // matches the cutout aspect and is centered ("meet").
    expect(css.screenChrome).toContain('preserveAspectRatio="xMidYMid meet"');
  });

  it("emits the screen chrome over the cutout for overlay frames", () => {
    const css = buildSceneCss(base({ frame: "iphone15", screen: { ...initialScene.screen, enabled: true } }));
    expect(css.screenChromeStyle.left).toContain("%");
    expect(css.screenChromeStyle.top).toContain("%");
    expect(css.screenChromeStyle.width).toContain("%");
    expect(css.screenChromeStyle.height).toContain("%");
    expect(css.screenChrome).toContain('preserveAspectRatio="xMidYMid meet"');
  });

  it("resolves a per-instance screen override instead of the scene default", () => {
    // Mirrors PreviewCanvas: each instance passes its own screen (override ?? default).
    const scene = base({ frame: "iphone15", screen: { ...initialScene.screen, enabled: true, time: "9:41", style: "home" } });
    const instanceScreen = { ...initialScene.screen, enabled: true, time: "12:07", style: "lock" as const, showClock: true };
    const defaultCss = buildSceneCss({ ...scene, frame: "iphone15", screen: scene.screen });
    const overrideCss = buildSceneCss({ ...scene, frame: "iphone15", screen: instanceScreen });
    expect(defaultCss.screenChrome).toContain("9:41");
    expect(defaultCss.screenChrome).not.toContain("12:07");
    // Dynamic Island lock: no status clock in the overlay, big clock below.
    expect(overrideCss.screenChrome).not.toContain("12:07");
    expect(overrideCss.screenChrome).not.toContain("9:41");
    expect(overrideCss.screenClock).toContain("12:07");
  });

  it("honors a user-set os instead of forcing the frame's OS onto the chrome", () => {
    // iPhone frame normally resolves to "ios". A user-chosen "android" must be
    // respected: android renders the dock (shared) but uses a triangular
    // signal instead of the iOS 4-bar glyphs.
    const home = base({
      frame: "iphone15",
      screen: { ...initialScene.screen, enabled: true, style: "home", os: "android" as const }
    });
    const androidCss = buildSceneCss(home);
    expect(androidCss.screenChrome).toContain("9:41"); // status bar remains
    // Android uses a filled right-triangle signal (M L L Z), not iOS bars
    expect(androidCss.screenChrome).toMatch(/<path d="M [\d.]+ [\d.]+ L [\d.]+ [\d.]+ L [\d.]+ [\d.]+ Z"/);
    // Android home draws a Google search bar + app grid, not the iOS squircle dock.
    expect(androidCss.screenChrome).toContain('fill="rgba(255,255,255,0.94)"');
    expect(androidCss.screenChrome).not.toContain('fill="#30d158"');

    // Leaving os unset falls back to the frame's OS (ios for an iPhone).
    const noOs = base({ frame: "iphone15", screen: { ...initialScene.screen, enabled: true, style: "home" } });
    const iosCss = buildSceneCss(noOs);
    expect(iosCss.screenChrome).toContain('fill="#30d158"'); // iOS dock drawn
  });
});

describe("buildEntranceAnimationCss", () => {
  it("returns empty object for none animation", () => {
    const css = buildEntranceAnimationCss(layer({ entranceAnimation: "none" }));
    expect(css).toEqual({});
  });

  it("returns empty object when entranceAnimation is undefined", () => {
    const css = buildEntranceAnimationCss(layer({ entranceAnimation: undefined }));
    expect(css).toEqual({});
  });

  it("returns animation property for fadeIn", () => {
    const css = buildEntranceAnimationCss(layer({ id: "l1", entranceAnimation: "fadeIn", entranceDuration: 600 }));
    expect(css.animation).toContain("mockup-entrance-l1");
    expect(css.animation).toContain("600ms");
  });

  it("clamps entrance duration to valid range", () => {
    const short = buildEntranceAnimationCss(layer({ id: "l2", entranceAnimation: "slideUp", entranceDuration: 50 }));
    expect(short.animation).toContain("200ms");
    const long = buildEntranceAnimationCss(layer({ id: "l3", entranceAnimation: "scaleUp", entranceDuration: 5000 }));
    expect(long.animation).toContain("2000ms");
  });

  it("uses default duration of 600ms when not specified", () => {
    const css = buildEntranceAnimationCss(layer({ id: "l4", entranceAnimation: "slideDown", entranceDuration: undefined }));
    expect(css.animation).toContain("600ms");
  });
});

describe("buildEntranceKeyframeCss", () => {
  it("returns null for none animation", () => {
    expect(buildEntranceKeyframeCss(layer({ entranceAnimation: "none" }))).toBeNull();
  });

  it("returns a @keyframes rule for fadeIn", () => {
    const css = buildEntranceKeyframeCss(layer({ id: "k1", entranceAnimation: "fadeIn" }));
    expect(css).toContain("@keyframes mockup-entrance-k1");
    expect(css).toContain("opacity:0");
    expect(css).toContain("opacity:1");
  });

  it("returns a @keyframes rule with transform for slideUp", () => {
    const css = buildEntranceKeyframeCss(layer({ id: "k2", entranceAnimation: "slideUp" }));
    expect(css).toContain("translateY(20px)");
  });
});

describe("buildEntranceKeyframesStyle", () => {
  it("returns empty string when no layers have entrance animations", () => {
    const layers = [
      layer({ id: "a", entranceAnimation: "none" }),
      layer({ id: "b", entranceAnimation: undefined })
    ];
    expect(buildEntranceKeyframesStyle(layers)).toBe("");
  });

  it("collects keyframes for multiple layers with entrance animations", () => {
    const layers = [
      layer({ id: "x", entranceAnimation: "fadeIn" }),
      layer({ id: "y", entranceAnimation: "slideUp" }),
      layer({ id: "z", entranceAnimation: "none" })
    ];
    const css = buildEntranceKeyframesStyle(layers);
    expect(css).toContain("@keyframes mockup-entrance-x");
    expect(css).toContain("@keyframes mockup-entrance-y");
    expect(css).not.toContain("mockup-entrance-z");
  });

  it("excludes hidden layers", () => {
    const layers = [
      layer({ id: "h", entranceAnimation: "fadeIn", hidden: true }),
      layer({ id: "v", entranceAnimation: "scaleUp", hidden: false })
    ];
    const css = buildEntranceKeyframesStyle(layers);
    expect(css).not.toContain("mockup-entrance-h");
    expect(css).toContain("@keyframes mockup-entrance-v");
  });
});
