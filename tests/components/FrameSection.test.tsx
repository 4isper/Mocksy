// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FrameSection } from "@/components/editor/sections/FrameSection";
import { initialScene, useEditorStore } from "@/lib/state/editorStore";
import { loadCustomFrameFromFile, UnsupportedFrameError } from "@/lib/media/customFrame";
import { SOCIAL_PRESETS } from "@/lib/presets/socialPresets";

vi.mock("@/lib/media/customFrame", () => {
  class UnsupportedFrameError extends Error {}
  return {
    loadCustomFrameFromFile: vi.fn(),
    UnsupportedFrameError,
  };
});

const mockLoad = vi.mocked(loadCustomFrameFromFile);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  useEditorStore.setState({ scene: { ...useEditorStore.getState().scene, ...initialScene, frameInstances: [] }, activeFrameInstanceId: null, customExportSize: null });
});

describe("FrameSection", () => {
  it("renders style, aspect ratio and social preset controls", () => {
    render(<FrameSection />);
    expect(screen.getByText("editor.style")).toBeInTheDocument();
    expect(screen.getByText("editor.aspectRatio")).toBeInTheDocument();
    expect(screen.getByText("editor.socialPresets")).toBeInTheDocument();
    expect(screen.getByText("editor.social.instagramPost")).toBeInTheDocument();
  });

  it("changes the style preset", async () => {
    render(<FrameSection />);
    await userEvent.click(screen.getByText("style.outline"));
    expect(useEditorStore.getState().scene.stylePreset).toBe("outline");
  });

  it("changes the aspect ratio", async () => {
    render(<FrameSection />);
    await userEvent.click(screen.getByText("9 / 16"));
    expect(useEditorStore.getState().scene.aspectRatio).toBe("9 / 16");
  });

  it("applies a social preset aspect ratio and export size", async () => {
    render(<FrameSection />);
    await userEvent.click(screen.getByText("editor.social.xPost"));
    const preset = SOCIAL_PRESETS.find((p) => p.id === "xPost")!;
    const state = useEditorStore.getState();
    expect(state.scene.aspectRatio).toBe(preset.aspectRatio);
    expect(state.customExportSize).toEqual({ width: preset.width, height: preset.height });
  });

  it("shows the browser URL and theme controls only for the browser frame", () => {
    const { rerender } = render(<FrameSection />);
    expect(screen.queryByText("editor.browserUrl")).not.toBeInTheDocument();

    useEditorStore.setState({ scene: { ...useEditorStore.getState().scene, frame: "browser" } });
    rerender(<FrameSection />);
    expect(screen.getByText("editor.browserUrl")).toBeInTheDocument();
    expect(screen.getByText("editor.browserTheme")).toBeInTheDocument();
  });

  it("shows the browser URL for any browser frame instance", () => {
    useEditorStore.setState({
      scene: {
        ...useEditorStore.getState().scene,
        frame: "none",
        frameInstances: [{ id: "i1", frame: "browser", x: 0, y: 0, scale: 1, layerId: null }],
      },
    });
    render(<FrameSection />);
    expect(screen.getByText("editor.browserUrl")).toBeInTheDocument();
  });

  it("updates the browser URL and chrome theme", async () => {
    useEditorStore.setState({ scene: { ...useEditorStore.getState().scene, frame: "browser" } });
    render(<FrameSection />);
    const url = screen.getByPlaceholderText("editor.browserUrlPlaceholder") as HTMLInputElement;
    await userEvent.type(url, "!");
    expect(useEditorStore.getState().scene.browserUrl?.endsWith("!")).toBe(true);
    await userEvent.click(screen.getByText("editor.browserThemeDark"));
    expect(useEditorStore.getState().scene.browserChromeTheme).toBe("dark");
  });

  it("offers the material segmented control for overlay frames and changes it", async () => {
    render(<FrameSection />);
    expect(screen.getByText("editor.frameMaterial")).toBeInTheDocument();
    await userEvent.click(screen.getByText("editor.material.silver"));
    expect(useEditorStore.getState().scene.frameMaterial).toBe("silver");
  });

  it("hides the material control when the frame has no materials", () => {
    useEditorStore.setState({ scene: { ...useEditorStore.getState().scene, frame: "none" } });
    render(<FrameSection />);
    expect(screen.queryByText("editor.frameMaterial")).not.toBeInTheDocument();
  });

  it("uses the active frame instance's material when one is selected", () => {
    useEditorStore.setState({
      scene: {
        ...useEditorStore.getState().scene,
        frameMaterial: "graphite",
        frameInstances: [{ id: "i1", frame: "iphone16pro", x: 0, y: 0, scale: 1, layerId: null, material: "silver" }],
      },
      activeFrameInstanceId: "i1",
    });
    render(<FrameSection />);
    // The segmented control reflects the instance material, not the scene's.
    expect(screen.getByText("editor.material.silver").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("editor.material.graphite").getAttribute("aria-pressed")).toBe("false");
  });

  it("loads a custom frame from a file", async () => {
    const custom = {
      id: "c1",
      asset: "data:image/svg+xml;base64,PHN2Zy8+",
      name: "skin.svg",
      viewBox: { w: 393, h: 852 },
      cutout: { x: 20, y: 40, w: 353, h: 772, rx: 40 },
    };
    mockLoad.mockResolvedValue(custom);
    render(<FrameSection />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["<svg/>"], "skin.svg", { type: "image/svg+xml" })] } });
    await vi.waitFor(() => expect(useEditorStore.getState().scene.customFrame).toBe(custom));
    expect(screen.queryByText("bad skin")).not.toBeInTheDocument();
  });

  it("shows the unsupported-frame error message on failure", async () => {
    mockLoad.mockRejectedValue(new UnsupportedFrameError("bad skin"));
    render(<FrameSection />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "skin.svg", { type: "image/svg+xml" })] } });
    expect(await screen.findByText("bad skin")).toBeInTheDocument();
  });

  it("stringifies unexpected custom-frame failures", async () => {
    mockLoad.mockRejectedValue("mysterious");
    render(<FrameSection />);
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "skin.svg", { type: "image/svg+xml" })] } });
    expect(await screen.findByText("mysterious")).toBeInTheDocument();
  });
});
