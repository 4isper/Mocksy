// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import userEvent from "@testing-library/user-event";
import { cleanup, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { ScreenControls } from "@/components/editor/ScreenControls";
import { DEFAULT_SCREEN_CHROME } from "@/lib/state/editorScene";
import { GRID_ICON_PRESETS } from "@/lib/render/screenChrome";
import { useEditorStore } from "@/lib/state/editorStore";
import { DepthNoSubjectError, generateLayerDepthCutout } from "@/lib/media/depthCutout";
import type { ScreenChrome } from "@/lib/types/editor";

vi.mock("@/lib/media/depthCutout", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/media/depthCutout")>();
  return { ...actual, generateLayerDepthCutout: vi.fn() };
});

afterEach(() => {
  cleanup();
  // Section open/closed prefs persist to localStorage — clear them so tests
  // always start from the default (all sections closed).
  window.localStorage.removeItem("mocksy.controlPanel.sections");
});

/** Expands every collapsed panel Section so its controls are visible. */
function openSections() {
  for (const btn of Array.from(document.querySelectorAll("button.section-header"))) {
    if (btn.getAttribute("aria-expanded") === "false") fireEvent.click(btn);
  }
}

describe("ScreenControls", () => {
  const props = {
    screen: { ...DEFAULT_SCREEN_CHROME, enabled: true },
    setScreenChrome: vi.fn(),
    screenGlare: false,
    setScreenGlare: vi.fn(),
    resolvedOs: "ios" as const,
    floorReflection: false,
    setFloorReflection: vi.fn()
  };

  it("renders the master toggle and all sub-toggles", () => {
    render(<ScreenControls {...props} />);
    const toggles = screen.getAllByRole("checkbox");
    expect(toggles).toHaveLength(12); // master + 9 flags + glare + floor reflection
  });

  it("collapses detail sections and expands them on demand", () => {
    render(<ScreenControls {...props} screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, style: "home" }} />);
    // Sections stay closed until expanded: their bodies carry the hidden attr.
    const bodies = Array.from(document.querySelectorAll<HTMLElement>(".section-body"));
    expect(bodies.length).toBeGreaterThanOrEqual(4);
    for (const body of bodies) expect(body.hidden).toBe(true);
    openSections();
    // Expanded → bodies become visible; with 4 grid rows = 15 color inputs.
    const opened = Array.from(document.querySelectorAll<HTMLElement>(".section-body"));
    for (const body of opened) expect(body.hidden).toBe(false);
    expect(document.querySelectorAll('input[type="color"]').length).toBe(15);
    // "Show all" reveals the remaining 16 grid rows.
    fireEvent.click(screen.getByText("editor.screenShowAllIcons"));
    expect(document.querySelectorAll('input[type="color"]').length).toBe(31);
  });

  it("calls setScreenChrome when the master toggle is flipped", async () => {
    const setScreenChrome = vi.fn();
    render(<ScreenControls {...props} setScreenChrome={setScreenChrome} />);
    await userEvent.click(screen.getAllByRole("checkbox")[0]!);
    expect(setScreenChrome).toHaveBeenCalledWith({ enabled: false });
  });

  it("toggles the screen glare via its own checkbox", async () => {
    const setScreenGlare = vi.fn();
    render(<ScreenControls {...props} screenGlare={true} setScreenGlare={setScreenGlare} />);
    const glareToggle = screen.getByRole("checkbox", { name: "editor.screenGlare" });
    expect((glareToggle as HTMLInputElement).checked).toBe(true);
    await userEvent.click(glareToggle);
    expect(setScreenGlare).toHaveBeenCalledWith(false);
  });

  it("renders the style, theme and OS segmented groups", () => {
    render(<ScreenControls {...props} />);
    expect(screen.getAllByRole("group")).toHaveLength(3);
    expect(screen.getByText("editor.screenStyleLock")).toBeInTheDocument();
    expect(screen.getByText("editor.screenStyleHome")).toBeInTheDocument();
    expect(screen.getByText("editor.screenStyleStatusBar")).toBeInTheDocument();
    expect(screen.getByText("editor.screenThemeDark")).toBeInTheDocument();
    expect(screen.getByText("editor.screenThemeLight")).toBeInTheDocument();
    expect(screen.getByText("editor.screenOsIos")).toBeInTheDocument();
    expect(screen.getByText("editor.screenOsAndroid")).toBeInTheDocument();
    expect(screen.getByText("editor.screenOsDesktop")).toBeInTheDocument();
  });

  it("switches the style through the segmented control", async () => {
    const setScreenChrome = vi.fn();
    render(<ScreenControls {...props} setScreenChrome={setScreenChrome} />);
    await userEvent.click(screen.getByText("editor.screenStyleHome"));
    expect(setScreenChrome).toHaveBeenCalledWith({ style: "home" });
  });

  it("switches the theme through the segmented control", async () => {
    const setScreenChrome = vi.fn();
    render(<ScreenControls {...props} setScreenChrome={setScreenChrome} />);
    await userEvent.click(screen.getByText("editor.screenThemeLight"));
    expect(setScreenChrome).toHaveBeenCalledWith({ theme: "light" });
  });

  it("disables lock-only toggles when the home style is active", () => {
    render(<ScreenControls {...props} screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, style: "home" }} />);
    const toggles = screen.getAllByRole("checkbox");
    // clock, date, notifications and lock shortcuts are lock-only
    expect(toggles[2]).toBeDisabled();
    expect(toggles[3]).toBeDisabled();
    expect(toggles[4]).toBeDisabled();
    expect(toggles[5]).toBeDisabled();
    // dock stays enabled for home
    expect(toggles[6]).not.toBeDisabled();
  });

  it("disables the dock toggle when the lock style is active", () => {
    render(<ScreenControls {...props} />);
    const toggles = screen.getAllByRole("checkbox");
    expect(toggles[6]).toBeDisabled();
  });

  it("toggles lock-screen notifications off and on", async () => {
    const setScreenChrome = vi.fn();
    const { rerender } = render(<ScreenControls {...props} setScreenChrome={setScreenChrome} />);
    const notif = screen.getAllByRole("checkbox")[4]!;
    expect((notif as HTMLInputElement).checked).toBe(false);
    await userEvent.click(notif);
    expect(setScreenChrome).toHaveBeenCalledWith({ showNotifications: true });
    rerender(<ScreenControls {...props} setScreenChrome={setScreenChrome} screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, showNotifications: true }} />);
    expect((screen.getAllByRole("checkbox")[4]! as HTMLInputElement).checked).toBe(true);
  });

  it("toggles lock-screen shortcuts off and on", async () => {
    const setScreenChrome = vi.fn();
    const { rerender } = render(<ScreenControls {...props} setScreenChrome={setScreenChrome} />);
    const shortcut = screen.getAllByRole("checkbox")[5]!;
    expect((shortcut as HTMLInputElement).checked).toBe(true);
    await userEvent.click(shortcut);
    expect(setScreenChrome).toHaveBeenCalledWith({ showLockShortcuts: false });
    rerender(<ScreenControls {...props} setScreenChrome={setScreenChrome} screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, showLockShortcuts: false }} />);
    expect((screen.getAllByRole("checkbox")[5]! as HTMLInputElement).checked).toBe(false);
  });

  it("edits custom notification cards", async () => {
    const setScreenChrome = vi.fn();
    render(
      <ScreenControls
        {...props}
        setScreenChrome={setScreenChrome}
        screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, showNotifications: true, notifications: [{ app: "Instagram", subtitle: "Liked your post", color: "#e1306c" }] }}
      />
    );
    openSections();
    const app = screen.getByLabelText("editor.screenNotificationsApp 1");
    fireEvent.change(app, { target: { value: "Slack" } });
    expect(setScreenChrome).toHaveBeenLastCalledWith({ notifications: [{ app: "Slack", subtitle: "Liked your post", color: "#e1306c" }] });
  });

  it("shows a reset button when notifications are customized", () => {
    render(
      <ScreenControls
        {...props}
        setScreenChrome={vi.fn()}
        screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, showNotifications: true, notifications: [{ app: "Slack", subtitle: "hi", color: "#4a154b" }] }}
      />
    );
    // any customization surfaces the single global reset affordance
    expect(screen.getByText("editor.screenResetAll")).toBeInTheDocument();
  });

  it("edits custom dock icons", () => {
    const setScreenChrome = vi.fn();
    render(
      <ScreenControls
        {...props}
        setScreenChrome={setScreenChrome}
        screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, style: "home", dockIcons: [{ label: "Mail", color: "#ff3b30", emoji: "✉️" }] }}
      />
    );
    openSections();
    const label = screen.getByLabelText("editor.screenDockIconLabel 1");
    fireEvent.change(label, { target: { value: "Camera" } });
    expect(setScreenChrome).toHaveBeenLastCalledWith({ dockIcons: [{ label: "Camera", color: "#ff3b30", emoji: "✉️" }] });
  });

  it("applies a grid icon preset via the preset chips", () => {
    const setScreenChrome = vi.fn();
    render(<ScreenControls {...props} setScreenChrome={setScreenChrome} screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, style: "home" }} />);
    openSections();
    const chip = screen.getByText("editor.screenGridPreset.minimal");
    fireEvent.click(chip);
    const minimal = GRID_ICON_PRESETS.find((p) => p.id === "minimal")!;
    expect(setScreenChrome).toHaveBeenLastCalledWith({ androidGridIcons: minimal.icons });
  });

  it("marks the active grid preset chip with aria-pressed", () => {
    // Default icons (null custom list) → "google" is active.
    const { rerender } = render(
      <ScreenControls {...props} screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, style: "home" }} />
    );
    openSections();
    expect(screen.getByText("editor.screenGridPreset.google").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("editor.screenGridPreset.minimal").getAttribute("aria-pressed")).toBe("false");
    // After applying "minimal" it becomes the active chip.
    const minimal = GRID_ICON_PRESETS.find((p) => p.id === "minimal")!;
    rerender(
      <ScreenControls {...props} screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, style: "home", androidGridIcons: minimal.icons }} />
    );
    expect(screen.getByText("editor.screenGridPreset.minimal").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("editor.screenGridPreset.google").getAttribute("aria-pressed")).toBe("false");
  });

  it("updates grid columns/rows via the dimension sliders", () => {
    const setScreenChrome = vi.fn();
    render(<ScreenControls {...props} setScreenChrome={setScreenChrome} screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, style: "home" }} />);
    openSections();
    fireEvent.change(screen.getByLabelText("editor.screenGridCols"), { target: { value: "5" } });
    expect(setScreenChrome).toHaveBeenLastCalledWith({ gridCols: 5 });
    fireEvent.change(screen.getByLabelText("editor.screenGridRows"), { target: { value: "4" } });
    expect(setScreenChrome).toHaveBeenLastCalledWith({ gridRows: 4 });
  });

  it("adds and edits a grid folder", () => {
    const setScreenChrome = vi.fn();
    render(<ScreenControls {...props} setScreenChrome={setScreenChrome} screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, style: "home" }} />);
    openSections();
    fireEvent.click(screen.getByText("editor.screenAddFolder"));
    expect(setScreenChrome).toHaveBeenLastCalledWith({ folders: [{ label: "Folder 1", color: "#3a4a5a" }] });
    const label = screen.getByLabelText("editor.screenFolder 1 editor.screenGridLabel");
    fireEvent.change(label, { target: { value: "Games" } });
    expect(setScreenChrome).toHaveBeenLastCalledWith({ folders: [{ label: "Games", color: "#5e35b1" }] });
  });

  it("toggles home widgets on and off", () => {
    const setScreenChrome = vi.fn();
    render(<ScreenControls {...props} setScreenChrome={setScreenChrome} screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, style: "home", widgets: [{ type: "clock" }] }} />);
    openSections();
    // Weather is off → add it. (State is mocked, so the prop stays [clock].)
    fireEvent.click(screen.getByText("editor.screenWidgetWeather"));
    expect(setScreenChrome).toHaveBeenLastCalledWith({ widgets: [{ type: "clock" }, { type: "weather" }] });
    // Clock is on → removing it empties the list, which becomes null.
    fireEvent.click(screen.getByText("editor.screenWidgetClock"));
    expect(setScreenChrome).toHaveBeenLastCalledWith({ widgets: null });
  });

  it("disables everything when the master toggle is off", () => {
    render(<ScreenControls {...props} screen={{ ...DEFAULT_SCREEN_CHROME, enabled: false }} />);
    // master toggle stays interactive; all screen-chrome flags are disabled.
    // Queried by name: earlier tests may leave collapsible sections open,
    // which shifts positional indices.
    expect(screen.getByRole("checkbox", { name: "editor.screen" })).not.toBeDisabled();
    // The 8 screen-chrome flags disable with the master; glare and floor
    // reflection are independent effects and stay interactive.
    for (const name of [
      "editor.screenShowStatusBar",
      "editor.screenShowClock",
      "editor.screenShowDate",
      "editor.screenShowNotifications",
      "editor.screenShowLockShortcuts",
      "editor.screenShowDock",
      "editor.screenShowHomeIndicator",
      "editor.screenShowBatteryPercentage"
    ]) {
      expect(screen.getByRole("checkbox", { name })).toBeDisabled();
    }
    expect(screen.getByRole("checkbox", { name: "editor.screenGlare" })).not.toBeDisabled();
    expect(screen.getByRole("checkbox", { name: "editor.floorReflection" })).not.toBeDisabled();
    for (const el of screen.getAllByRole("group").flatMap((g) => Array.from(g.querySelectorAll("button")))) {
      expect(el).toBeDisabled();
    }
    expect(screen.getByDisplayValue("9:41")).toBeDisabled();
    expect(screen.getByDisplayValue("Tuesday, August 4")).toBeDisabled();
  });

  it("switches the device OS through the segmented control", async () => {
    const setScreenChrome = vi.fn();
    render(<ScreenControls {...props} setScreenChrome={setScreenChrome} />);
    await userEvent.click(screen.getByText("editor.screenOsAndroid"));
    expect(setScreenChrome).toHaveBeenCalledWith({ os: "android" });
  });

  it("toggles the floor reflection via its own checkbox", async () => {
    const setFloorReflection = vi.fn();
    render(<ScreenControls {...props} floorReflection={true} setFloorReflection={setFloorReflection} />);
    const floorToggle = screen.getByRole("checkbox", { name: "editor.floorReflection" });
    expect((floorToggle as HTMLInputElement).checked).toBe(true);
    await userEvent.click(floorToggle);
    expect(setFloorReflection).toHaveBeenCalledWith(false);
  });

  it("renders reset/apply actions only in instance mode", () => {
    const { rerender } = render(<ScreenControls {...props} />);
    expect(screen.queryByText("editor.screenResetDefault")).not.toBeInTheDocument();
    expect(screen.queryByText("editor.screenApplyToAll")).not.toBeInTheDocument();
    const onResetScreen = vi.fn();
    const onApplyToAll = vi.fn();
    rerender(<ScreenControls {...props} onResetScreen={onResetScreen} onApplyToAll={onApplyToAll} />);
    const resetBtn = screen.getByText("editor.screenResetDefault");
    const applyBtn = screen.getByText("editor.screenApplyToAll");
    expect(resetBtn).toBeInTheDocument();
    expect(applyBtn).toBeInTheDocument();
  });

  it("updates the time and date text fields", () => {
    const setScreenChrome = vi.fn();
    render(<ScreenControls {...props} setScreenChrome={setScreenChrome} />);
    fireEvent.change(screen.getByDisplayValue("9:41"), { target: { value: "10:30" } });
    expect(setScreenChrome).toHaveBeenCalledWith({ time: "10:30" });
    fireEvent.change(screen.getByDisplayValue("Tuesday, August 4"), { target: { value: "Friday, March 1" } });
    expect(setScreenChrome).toHaveBeenCalledWith({ date: "Friday, March 1" });
  });

  it("renders a custom time and date", () => {
    const screenChrome: ScreenChrome = { ...DEFAULT_SCREEN_CHROME, enabled: true, time: "12:00", date: "Monday, January 1" };
    render(<ScreenControls {...props} screen={screenChrome} />);
    expect(screen.getByDisplayValue("12:00")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Monday, January 1")).toBeInTheDocument();
  });

  it("shows clock-specific controls only in lock style", () => {
    render(<ScreenControls {...props} screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, style: "lock" }} />);
    openSections();
    // Clock size, position, weight, dim, glass and battery sliders appear
    expect(screen.getAllByRole("slider")).toHaveLength(6);
    expect(screen.getByLabelText("editor.screenClockSize")).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText("editor.screenClockWeight")).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText("editor.screenLockDim")).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText("editor.screenGlassOpacity")).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText("editor.screenBatteryLevel")).toBeInstanceOf(HTMLInputElement);

    cleanup();
    render(<ScreenControls {...props} screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, style: "home" }} />);
    openSections();
    // Lock sliders are replaced by the 2 grid-dimension sliders in home mode
    // (plus the always-visible battery slider).
    expect(screen.queryAllByRole("slider")).toHaveLength(3);
    expect(screen.getByLabelText("editor.screenGridCols")).toBeInstanceOf(HTMLInputElement);
    expect(screen.getByLabelText("editor.screenGridRows")).toBeInstanceOf(HTMLInputElement);
  });

  it("shows dock-specific controls only in home style", () => {
    render(<ScreenControls {...props} screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, style: "home" }} />);
    openSections();
    // Home mode with the first 4 grid rows: dock background + 4 dock icon colors
    // + 4 dock-icon tiles + 4 grid-icon tiles + 2 default folder colors = 15 color inputs
    expect(document.querySelectorAll('input[type="color"]').length).toBe(15);
  });

  it("hides dock-specific controls in lock style", () => {
    render(<ScreenControls {...props} screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, style: "lock" }} />);
    openSections();
    // Lock mode: only clock color = 1 color input
    const colorInputs = document.querySelectorAll('input[type="color"]');
    expect(colorInputs.length).toBe(1);
  });

  it("resets every customization via the single reset-all button", async () => {
    const setScreenChrome = vi.fn();
    render(
      <ScreenControls
        {...props}
        setScreenChrome={setScreenChrome}
        screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, style: "lock", clockColor: "#ff0000" }}
      />
    );
    await userEvent.click(screen.getByText("editor.screenResetAll"));
    expect(setScreenChrome).toHaveBeenCalledWith({
      notifications: null,
      batteryLevel: null,
      showBatteryPercentage: false,
      batteryCharging: false,
      showGlanceWeather: false,
      nowPlayingTemplate: null,
      nowPlayingMeta: null,
      nowPlayingProgress: null,
      clockColor: null,
      clockSizeFactor: null,
      clockYFactor: null,
      clockWeight: null,
      clockFont: null,
      clockLayout: null,
      glassOpacity: null,
      lockDim: null,
      notificationStyle: null,
      showNowPlaying: false,
      nowPlayingTitle: null,
      nowPlayingArtist: null,
      nowPlayingArtColor: null,
      showLockHint: false,
      lockHintText: null,
      showLockIcon: false,
      lockShortcutLeft: null,
      lockShortcutRight: null,
      lockWidgets: null,
      dockBackground: null,
      dockColors: null,
      dockIcons: null,
      androidGridIcons: null,
      gridCols: null,
      gridRows: null,
      folders: null,
      widgets: null
    });
  });

  it("hides the reset-all button until something is customized", () => {
    const setScreenChrome = vi.fn();
    render(<ScreenControls {...props} setScreenChrome={setScreenChrome} />);
    expect(screen.queryByText("editor.screenResetAll")).not.toBeInTheDocument();
    const customized = { ...DEFAULT_SCREEN_CHROME, enabled: true, style: "home" as const, dockColors: ["#aabbcc", "#112233", "#ffffff", "#000000"] };
    render(<ScreenControls {...props} setScreenChrome={setScreenChrome} screen={customized} />);
    expect(screen.getByText("editor.screenResetAll")).toBeInTheDocument();
  });

  it("edits the lock clock weight, font and layout", async () => {
    const setScreenChrome = vi.fn();
    render(<ScreenControls {...props} setScreenChrome={setScreenChrome} />);
    openSections();
    fireEvent.change(screen.getByLabelText("editor.screenClockWeight"), { target: { value: "700" } });
    expect(setScreenChrome).toHaveBeenLastCalledWith({ clockWeight: 700 });
    await userEvent.click(screen.getByText("editor.screenClockFontName.serif"));
    expect(setScreenChrome).toHaveBeenLastCalledWith({ clockFont: "serif" });
    await userEvent.click(screen.getByText("editor.screenClockLayoutName.compact"));
    expect(setScreenChrome).toHaveBeenLastCalledWith({ clockLayout: "compact" });
  });

  it("adjusts the lock dim and glass sliders", () => {
    const setScreenChrome = vi.fn();
    render(<ScreenControls {...props} setScreenChrome={setScreenChrome} />);
    openSections();
    fireEvent.change(screen.getByLabelText("editor.screenLockDim"), { target: { value: "0.4" } });
    expect(setScreenChrome).toHaveBeenLastCalledWith({ lockDim: 0.4 });
    fireEvent.change(screen.getByLabelText("editor.screenGlassOpacity"), { target: { value: "0.9" } });
    expect(setScreenChrome).toHaveBeenLastCalledWith({ glassOpacity: 0.9 });
  });

  it("toggles the lock icon and edits the hint text", async () => {
    const setScreenChrome = vi.fn();
    const { rerender } = render(<ScreenControls {...props} setScreenChrome={setScreenChrome} />);
    openSections();
    await userEvent.click(screen.getByRole("checkbox", { name: "editor.screenShowLockIcon" }));
    expect(setScreenChrome).toHaveBeenLastCalledWith({ showLockIcon: true });
    await userEvent.click(screen.getByRole("checkbox", { name: "editor.screenShowLockHint" }));
    expect(setScreenChrome).toHaveBeenLastCalledWith({ showLockHint: true });
    rerender(
      <ScreenControls
        {...props}
        setScreenChrome={setScreenChrome}
        screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, showLockHint: true }}
      />
    );
    fireEvent.change(screen.getByLabelText("editor.screenLockHintText"), { target: { value: "Hold to edit" } });
    expect(setScreenChrome).toHaveBeenLastCalledWith({ lockHintText: "Hold to edit" });
  });

  it("switches the notification arrangement style", async () => {
    const setScreenChrome = vi.fn();
    render(
      <ScreenControls
        {...props}
        setScreenChrome={setScreenChrome}
        screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, showNotifications: true }}
      />
    );
    openSections();
    await userEvent.click(screen.getByText("editor.screenNotificationStyleName.stack"));
    expect(setScreenChrome).toHaveBeenLastCalledWith({ notificationStyle: "stack" });
    await userEvent.click(screen.getByText("editor.screenNotificationStyleName.icons"));
    expect(setScreenChrome).toHaveBeenLastCalledWith({ notificationStyle: "icons" });
  });

  it("customizes the corner shortcuts via the selects", () => {
    const setScreenChrome = vi.fn();
    render(<ScreenControls {...props} setScreenChrome={setScreenChrome} />);
    fireEvent.change(screen.getByLabelText("editor.screenShortcutLeft"), { target: { value: "wallet" } });
    expect(setScreenChrome).toHaveBeenLastCalledWith({ lockShortcutLeft: "wallet" });
    fireEvent.change(screen.getByLabelText("editor.screenShortcutRight"), { target: { value: "none" } });
    expect(setScreenChrome).toHaveBeenLastCalledWith({ lockShortcutRight: "none" });
  });

  it("edits the now playing card", () => {
    const setScreenChrome = vi.fn();
    render(
      <ScreenControls
        {...props}
        setScreenChrome={setScreenChrome}
        screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, showNowPlaying: true }}
      />
    );
    openSections();
    fireEvent.change(screen.getByLabelText("editor.screenNowPlayingTitle"), { target: { value: "Test Track" } });
    expect(setScreenChrome).toHaveBeenLastCalledWith({ nowPlayingTitle: "Test Track" });
    fireEvent.change(screen.getByLabelText("editor.screenNowPlayingArtist"), { target: { value: "Tester" } });
    expect(setScreenChrome).toHaveBeenLastCalledWith({ nowPlayingArtist: "Tester" });
  });

  it("toggles lock widgets up to three", () => {
    const setScreenChrome = vi.fn();
    render(<ScreenControls {...props} setScreenChrome={setScreenChrome} />);
    openSections();
    fireEvent.click(screen.getByText("editor.screenLockWidgetName.weather"));
    expect(setScreenChrome).toHaveBeenLastCalledWith({ lockWidgets: [{ type: "weather" }] });
  });

  it("surfaces the reset-all button for modern lock customizations", () => {
    render(
      <ScreenControls
        {...props}
        setScreenChrome={vi.fn()}
        screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, showNowPlaying: true }}
      />
    );
    expect(screen.getByText("editor.screenResetAll")).toBeInTheDocument();
    cleanup();
    render(
      <ScreenControls
        {...props}
        setScreenChrome={vi.fn()}
        screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, lockWidgets: [{ type: "battery" }] }}
      />
    );
    expect(screen.getByText("editor.screenResetAll")).toBeInTheDocument();
  });

  it("edits the battery level and percentage toggle", () => {
    const setScreenChrome = vi.fn();
    render(<ScreenControls {...props} setScreenChrome={setScreenChrome} />);
    fireEvent.change(screen.getByLabelText("editor.screenBatteryLevel"), { target: { value: "82" } });
    expect(setScreenChrome).toHaveBeenLastCalledWith({ batteryLevel: 82 });
    fireEvent.click(screen.getByRole("checkbox", { name: "editor.screenShowBatteryPercentage" }));
    expect(setScreenChrome).toHaveBeenLastCalledWith({ showBatteryPercentage: true });
  });

  it("surfaces the reset-all button for battery customizations", () => {
    render(
      <ScreenControls
        {...props}
        setScreenChrome={vi.fn()}
        screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, batteryLevel: 20 }}
      />
    );
    expect(screen.getByText("editor.screenResetAll")).toBeInTheDocument();
  });

  it("switches to the count style and toggles charging", async () => {
    const setScreenChrome = vi.fn();
    render(
      <ScreenControls
        {...props}
        setScreenChrome={setScreenChrome}
        screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, showNotifications: true }}
      />
    );
    openSections();
    await userEvent.click(screen.getByText("editor.screenNotificationStyleName.count"));
    expect(setScreenChrome).toHaveBeenLastCalledWith({ notificationStyle: "count" });
    await userEvent.click(screen.getByRole("checkbox", { name: "editor.screenBatteryCharging" }));
    expect(setScreenChrome).toHaveBeenLastCalledWith({ batteryCharging: true });
  });

  it("switches activity template and edits meta and progress", async () => {
    const setScreenChrome = vi.fn();
    render(
      <ScreenControls
        {...props}
        setScreenChrome={setScreenChrome}
        screen={{ ...DEFAULT_SCREEN_CHROME, enabled: true, showNowPlaying: true, nowPlayingTemplate: "sports" }}
      />
    );
    openSections();
    await userEvent.click(screen.getByText("editor.screenNowPlayingTemplateName.delivery"));
    expect(setScreenChrome).toHaveBeenLastCalledWith({ nowPlayingTemplate: "delivery" });
    fireEvent.change(screen.getByLabelText("editor.screenNowPlayingMeta"), { target: { value: "Q3 4:32" } });
    expect(setScreenChrome).toHaveBeenLastCalledWith({ nowPlayingMeta: "Q3 4:32" });
    fireEvent.change(screen.getByLabelText("editor.screenNowPlayingProgress"), { target: { value: "75" } });
    expect(setScreenChrome).toHaveBeenLastCalledWith({ nowPlayingProgress: 0.75 });
  });

  it("toggles the glance weather on android lock screens", async () => {
    const setScreenChrome = vi.fn();
    render(<ScreenControls {...props} setScreenChrome={setScreenChrome} resolvedOs="android" />);
    openSections();
    await userEvent.click(screen.getByRole("checkbox", { name: "editor.screenShowGlanceWeather" }));
    expect(setScreenChrome).toHaveBeenLastCalledWith({ showGlanceWeather: true });
  });

  it("toggles depth instantly when a cutout is cached", async () => {
    const id = useEditorStore.getState().scene.layers[0]!.id;
    useEditorStore.getState().setDepthCutout(id, null);
    useEditorStore.getState().setDepthCutout(id, "data:image/png;base64,CUT");
    render(<ScreenControls {...props} setScreenChrome={vi.fn()} />);
    openSections();
    const toggle = screen.getByRole("checkbox", { name: "editor.screenDepthEffect" });
    expect((toggle as HTMLInputElement).checked).toBe(true);
    await userEvent.click(toggle);
    expect(useEditorStore.getState().scene.layers[0]!.depthEnabled).toBe(false);
    // Cutout cache survives the toggle-off.
    expect(useEditorStore.getState().scene.layers[0]!.depthCutoutUrl).toBe("data:image/png;base64,CUT");
    useEditorStore.getState().setDepthCutout(id, null);
  });

  it("generates a cutout on first enable", async () => {
    const id = useEditorStore.getState().scene.layers[0]!.id;
    useEditorStore.getState().setDepthCutout(id, null);
    vi.mocked(generateLayerDepthCutout).mockResolvedValue("data:image/png;base64,NEW");
    render(<ScreenControls {...props} setScreenChrome={vi.fn()} />);
    openSections();
    await userEvent.click(screen.getByRole("checkbox", { name: "editor.screenDepthEffect" }));
    await waitFor(() =>
      expect(useEditorStore.getState().scene.layers[0]!.depthCutoutUrl).toBe("data:image/png;base64,NEW")
    );
    expect(useEditorStore.getState().scene.layers[0]!.depthEnabled).toBe(true);
    expect(useEditorStore.getState().isGeneratingDepth).toBe(false);
    useEditorStore.getState().setDepthCutout(id, null);
  });

  it("surfaces a dedicated error when no subject is found", async () => {
    const id = useEditorStore.getState().scene.layers[0]!.id;
    useEditorStore.getState().setDepthCutout(id, null);
    vi.mocked(generateLayerDepthCutout).mockRejectedValue(new DepthNoSubjectError());
    render(<ScreenControls {...props} setScreenChrome={vi.fn()} />);
    openSections();
    await userEvent.click(screen.getByRole("checkbox", { name: "editor.screenDepthEffect" }));
    await waitFor(() => expect(useEditorStore.getState().mediaUploadError).toBe("editor.screenDepthNoSubject"));
    useEditorStore.getState().setMediaUploadError(null);
  });
});

