// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { useEditorShortcuts } from "@/lib/hooks/useEditorShortcuts";
import { useEditorStore, initialScene, makeDemoScene } from "@/lib/state/editorStore";
import { useShortcutsStore } from "@/lib/state/shortcutsStore";
import { getCopiedObject, setCopiedObject } from "@/lib/state/editorClipboard";

function Harness({
  actions,
}: {
  actions: ReturnType<typeof makeActions>;
}) {
  useEditorShortcuts(actions);
  return <div />;
}

function makeActions() {
  return {
    saveNow: vi.fn(),
    onReset: vi.fn(),
    onNewProject: vi.fn(),
    onExportPng: vi.fn(),
    onExportMp4: vi.fn(),
    onExportGif: vi.fn(),
    onExportWebm: vi.fn(),
    onExportWebp: vi.fn(),
    onExportWebpAnim: vi.fn(),
    onExportSvg: vi.fn(),
    onExportHtml: vi.fn(),
    onExportPdf: vi.fn(),
    onCopyPng: vi.fn(),
    onOpenShortcuts: vi.fn(),
    onOpenCommandPalette: vi.fn(),
    onToggleFullscreen: vi.fn(),
    isModalOpen: vi.fn(() => false),
  };
}

afterEach(() => {
  cleanup();
  useEditorStore.setState({ scene: initialScene, past: [], future: [], activeLayerId: initialScene.activeLayerId, fullscreenPreview: false });
});

describe("useEditorShortcuts", () => {
  it('calls onOpenShortcuts on "?"', () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "?", code: "Slash", shiftKey: true });
    expect(actions.onOpenShortcuts).toHaveBeenCalledTimes(1);
  });

  it("skips shortcuts while typing in an input", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    const input = document.createElement("input");
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: "?", code: "Slash", shiftKey: true });
    expect(actions.onOpenShortcuts).not.toHaveBeenCalled();
    input.remove();
  });

  it("calls onOpenCommandPalette on ⌘K", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(actions.onOpenCommandPalette).toHaveBeenCalledTimes(1);
  });

  it("ignores shortcuts while a modal is open", () => {
    const actions = makeActions();
    actions.isModalOpen.mockReturnValue(true);
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(actions.onOpenCommandPalette).not.toHaveBeenCalled();
  });

  it("calls saveNow on ⌘S", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "s", metaKey: true });
    expect(actions.saveNow).toHaveBeenCalledTimes(1);
  });

  it("matches letters by physical key, so ⌘S works on a Cyrillic layout", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    // Russian layout: physical S produces key "ы", code stays "KeyS".
    fireEvent.keyDown(window, { key: "ы", code: "KeyS", metaKey: true });
    expect(actions.saveNow).toHaveBeenCalledTimes(1);
  });

  it("calls onExportPng on ⌘E", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "e", metaKey: true });
    expect(actions.onExportPng).toHaveBeenCalledTimes(1);
  });

  it("calls onExportMp4 on ⌘⇧E", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "e", metaKey: true, shiftKey: true });
    expect(actions.onExportMp4).toHaveBeenCalledTimes(1);
  });

  it("calls onNewProject on ⌘N", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "n", metaKey: true });
    expect(actions.onNewProject).toHaveBeenCalledTimes(1);
  });

  it("calls onExportWebm on ⌘⇧W", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "w", metaKey: true, shiftKey: true });
    expect(actions.onExportWebm).toHaveBeenCalledTimes(1);
  });

  it("calls onExportWebp on ⌘⇧P", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "p", metaKey: true, shiftKey: true });
    expect(actions.onExportWebp).toHaveBeenCalledTimes(1);
  });

  it("calls onExportPdf on ⌘⇧F", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "f", metaKey: true, shiftKey: true });
    expect(actions.onExportPdf).toHaveBeenCalledTimes(1);
  });

  it("calls onExportWebpAnim on ⌘⇧A", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "a", metaKey: true, shiftKey: true });
    expect(actions.onExportWebpAnim).toHaveBeenCalledTimes(1);
  });

  it("calls onExportSvg on ⌘⇧S (not the plain ⌘S save)", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "s", metaKey: true, shiftKey: true });
    expect(actions.onExportSvg).toHaveBeenCalledTimes(1);
    expect(actions.saveNow).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "s", metaKey: true });
    expect(actions.saveNow).toHaveBeenCalledTimes(1);
  });

  it("calls onExportHtml on ⌘⇧H", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "h", metaKey: true, shiftKey: true });
    expect(actions.onExportHtml).toHaveBeenCalledTimes(1);
  });

  it("calls onExportGif on ⌘⇧G", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "g", metaKey: true, shiftKey: true });
    expect(actions.onExportGif).toHaveBeenCalledTimes(1);
  });

  it("calls onCopyPng on ⌘⇧C", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "c", metaKey: true, shiftKey: true });
    expect(actions.onCopyPng).toHaveBeenCalledTimes(1);
  });

  it("undoes on ⌘Z and redoes on ⌘⇧Z", () => {
    useEditorStore.getState().setScene({ shadowOpacity: 0.5 });
    expect(useEditorStore.getState().scene.shadowOpacity).toBe(0.5);
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "z", metaKey: true });
    expect(useEditorStore.getState().scene.shadowOpacity).toBe(0.4);
    fireEvent.keyDown(window, { key: "z", metaKey: true, shiftKey: true });
    expect(useEditorStore.getState().scene.shadowOpacity).toBe(0.5);
  });

  it("duplicates the active layer on ⌘D", () => {
    const demo = makeDemoScene();
    useEditorStore.setState({ scene: demo, activeLayerId: demo.activeLayerId });
    const before = useEditorStore.getState().scene.layers.length;
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "d", metaKey: true });
    expect(useEditorStore.getState().scene.layers.length).toBe(before + 1);
  });

  it("nudges the selected frame with plain arrow keys", () => {
    useEditorStore.setState({ scene: makeDemoScene() });
    const actions = makeActions();
    render(<Harness actions={actions} />);
    const first = useEditorStore.getState().scene.frameInstances[0]!;
    const x = first.x;
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(useEditorStore.getState().scene.frameInstances[0]!.x).toBeCloseTo(x + 0.01);
  });

  it("calls onReset on R", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "r" });
    expect(actions.onReset).toHaveBeenCalledTimes(1);
  });

  it("toggles full-screen preview on F and exits on Escape", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "f" });
    expect(actions.onToggleFullscreen).toHaveBeenCalledTimes(1);
    useEditorStore.setState({ fullscreenPreview: true });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useEditorStore.getState().fullscreenPreview).toBe(false);
  });

  it("does not toggle full-screen while typing in an input", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    const input = document.createElement("input");
    document.body.appendChild(input);
    fireEvent.keyDown(input, { key: "f" });
    expect(actions.onToggleFullscreen).not.toHaveBeenCalled();
    input.remove();
  });

  it("exports PDF on ⌘⇧F instead of toggling full-screen", () => {
    const actions = makeActions();
    render(<Harness actions={actions} />);
    fireEvent.keyDown(window, { key: "f", metaKey: true, shiftKey: true });
    expect(actions.onExportPdf).toHaveBeenCalledTimes(1);
    expect(actions.onToggleFullscreen).not.toHaveBeenCalled();
  });

  it("removes the keydown listener on unmount", () => {
    const actions = makeActions();
    const removeSpy = vi.spyOn(window, "removeEventListener");
    const { unmount } = render(<Harness actions={actions} />);
    unmount();
    expect(removeSpy).toHaveBeenCalledWith("keydown", expect.any(Function));
  });

  it("honors a user override: ⌘J exports PNG and the old ⌘E goes inert", () => {
    // Rebind export-png from ⌘E to ⌘J in the persisted overrides store.
    useShortcutsStore.getState().setOverride("export-png", "mod+j");
    try {
      const actions = makeActions();
      render(<Harness actions={actions} />);
      fireEvent.keyDown(window, { key: "j", metaKey: true });
      expect(actions.onExportPng).toHaveBeenCalledTimes(1);
      // The previous binding no longer fires the action.
      fireEvent.keyDown(window, { key: "e", metaKey: true });
      expect(actions.onExportPng).toHaveBeenCalledTimes(1);
    } finally {
      useShortcutsStore.getState().clearOverride("export-png");
    }
  });

  it("keeps a rebound shortcut working on the Cyrillic physical layout", () => {
    useShortcutsStore.getState().setOverride("export-png", "mod+j");
    try {
      const actions = makeActions();
      render(<Harness actions={actions} />);
      // Russian layout: physical J produces key "о", code stays "KeyJ".
      fireEvent.keyDown(window, { key: "о", code: "KeyJ", metaKey: true });
      expect(actions.onExportPng).toHaveBeenCalledTimes(1);
    } finally {
      useShortcutsStore.getState().clearOverride("export-png");
    }
  });

  describe("layer shortcuts", () => {
    it("moves layers up and down with ⌘↑ / ⌘↓", () => {
      const demo = makeDemoScene();
      useEditorStore.setState({ scene: demo, activeLayerId: demo.layers[1]!.id });
      const actions = makeActions();
      render(<Harness actions={actions} />);
      const orderBefore = useEditorStore.getState().scene.layers.map((l) => l.id);
      fireEvent.keyDown(window, { key: "ArrowUp", code: "ArrowUp", metaKey: true });
      expect(useEditorStore.getState().scene.layers.map((l) => l.id)[0]).toBe(orderBefore[1]);
      fireEvent.keyDown(window, { key: "ArrowDown", code: "ArrowDown", metaKey: true });
      expect(useEditorStore.getState().scene.layers.map((l) => l.id)[0]).toBe(orderBefore[0]);
    });

    it("does not move the top layer above the list", () => {
      const demo = makeDemoScene();
      useEditorStore.setState({ scene: demo, activeLayerId: demo.layers[0]!.id });
      const actions = makeActions();
      render(<Harness actions={actions} />);
      const first = useEditorStore.getState().scene.layers[0]!.id;
      fireEvent.keyDown(window, { key: "ArrowUp", code: "ArrowUp", metaKey: true });
      expect(useEditorStore.getState().scene.layers[0]!.id).toBe(first);
    });

    it("cycles the layer selection with ⌘[ and ⌘]", () => {
      const demo = makeDemoScene();
      useEditorStore.setState({ scene: demo, activeLayerId: demo.layers[0]!.id });
      const actions = makeActions();
      render(<Harness actions={actions} />);
      const second = useEditorStore.getState().scene.layers[1]!.id;
      fireEvent.keyDown(window, { key: "]", code: "BracketRight", metaKey: true });
      expect(useEditorStore.getState().activeLayerId).toBe(second);
      const first = useEditorStore.getState().scene.layers[0]!.id;
      fireEvent.keyDown(window, { key: "[", code: "BracketLeft", metaKey: true });
      expect(useEditorStore.getState().activeLayerId).toBe(first);
      // The selection clamps at the ends instead of wrapping.
      fireEvent.keyDown(window, { key: "[", code: "BracketLeft", metaKey: true });
      expect(useEditorStore.getState().activeLayerId).toBe(first);
    });

    it("copies the selected annotation, frame instance or layer with ⌘C", () => {
      setCopiedObject(null);
      const demo = makeDemoScene();
      useEditorStore.setState({ scene: demo, activeLayerId: demo.layers[0]!.id, activeFrameInstanceId: null, selectedAnnotationId: null });
      const actions = makeActions();
      render(<Harness actions={actions} />);
      // Nothing selected? The active layer is copyable.
      fireEvent.keyDown(window, { key: "c", code: "KeyC", metaKey: true });
      expect(getCopiedObject()).toEqual({ kind: "layer", id: demo.layers[0]!.id });
      // A selected annotation wins over the frame/layer.
      useEditorStore.setState({ selectedAnnotationId: "ann-1" });
      fireEvent.keyDown(window, { key: "c", code: "KeyC", metaKey: true });
      expect(getCopiedObject()).toEqual({ kind: "annotation", id: "ann-1" });
      useEditorStore.setState({ selectedAnnotationId: null, activeFrameInstanceId: "inst-1" });
      fireEvent.keyDown(window, { key: "c", code: "KeyC", metaKey: true });
      expect(getCopiedObject()).toEqual({ kind: "frameInstance", id: "inst-1" });
      setCopiedObject(null);
    });

    it("adds every annotation type with its ⌘⇧<letter> shortcut", () => {
      const actions = makeActions();
      render(<Harness actions={actions} />);
      fireEvent.keyDown(window, { key: "t", code: "KeyT", metaKey: true, shiftKey: true });
      expect(useEditorStore.getState().scene.annotations[0]!.type).toBe("text");
      fireEvent.keyDown(window, { key: "i", code: "KeyI", metaKey: true, shiftKey: true });
      expect(useEditorStore.getState().scene.annotations[1]!.type).toBe("arrow");
      fireEvent.keyDown(window, { key: "r", code: "KeyR", metaKey: true, shiftKey: true });
      expect(useEditorStore.getState().scene.annotations[2]!.type).toBe("rect");
      fireEvent.keyDown(window, { key: "o", code: "KeyO", metaKey: true, shiftKey: true });
      expect(useEditorStore.getState().scene.annotations[3]!.type).toBe("circle");
      fireEvent.keyDown(window, { key: "b", code: "KeyB", metaKey: true, shiftKey: true });
      expect(useEditorStore.getState().scene.annotations[4]!.type).toBe("blur");
    });

    it("jumps to right-panel tabs with ⌘1/⌘2/⌘3 and exits full-screen", () => {
      useEditorStore.setState({ fullscreenPreview: true, rightTab: "templates" });
      const actions = makeActions();
      render(<Harness actions={actions} />);
      fireEvent.keyDown(window, { key: "1", code: "Digit1", metaKey: true });
      expect(useEditorStore.getState().rightTab).toBe("layers");
      expect(useEditorStore.getState().fullscreenPreview).toBe(false);
      fireEvent.keyDown(window, { key: "2", code: "Digit2", metaKey: true });
      expect(useEditorStore.getState().rightTab).toBe("annotations");
      fireEvent.keyDown(window, { key: "3", code: "Digit3", metaKey: true });
      expect(useEditorStore.getState().rightTab).toBe("history");
    });
  });

  describe("view zoom and frame nudge edges", () => {
    it("zooms the preview in/out with ⌘+ / ⌘− and resets with ⌘0", () => {
      useEditorStore.setState({ previewZoom: 1, previewPan: { x: 0, y: 0 } });
      const actions = makeActions();
      render(<Harness actions={actions} />);
      fireEvent.keyDown(window, { key: "=", code: "Equal", metaKey: true });
      expect(useEditorStore.getState().previewZoom).toBeGreaterThan(1);
      fireEvent.keyDown(window, { key: "-", code: "Minus", metaKey: true });
      expect(useEditorStore.getState().previewZoom).toBeLessThan(1.0001);
      fireEvent.keyDown(window, { key: "0", code: "Digit0", metaKey: true });
      expect(useEditorStore.getState().previewZoom).toBe("fit");
      expect(useEditorStore.getState().previewPan).toEqual({ x: 0, y: 0 });
    });

    it("redoes with ⌘Y", () => {
      useEditorStore.setState({ past: [], future: [], lastHistoryKey: null, lastHistoryAt: 0, scene: { ...initialScene, shadowOpacity: 0.4 } });
      useEditorStore.getState().setScene({ shadowOpacity: 0.5 });
      expect(useEditorStore.getState().past.length).toBeGreaterThanOrEqual(1);
      render(<Harness actions={makeActions()} />);
      fireEvent.keyDown(window, { key: "z", metaKey: true });
      expect(useEditorStore.getState().scene.shadowOpacity).toBeLessThan(0.5);
      fireEvent.keyDown(window, { key: "y", metaKey: true });
      expect(useEditorStore.getState().scene.shadowOpacity).toBe(0.5);
    });

    it("does not zoom the preview while typing", () => {
      useEditorStore.setState({ previewZoom: 1 });
      render(<Harness actions={makeActions()} />);
      const input = document.createElement("input");
      document.body.appendChild(input);
      fireEvent.keyDown(input, { key: "=", code: "Equal", metaKey: true });
      expect(useEditorStore.getState().previewZoom).toBe(1);
      input.remove();
    });

    it("selects the first frame instance when nudging with none selected", () => {
      const demo = makeDemoScene();
      useEditorStore.setState({ scene: demo, activeFrameInstanceId: null });
      const actions = makeActions();
      render(<Harness actions={actions} />);
      const first = useEditorStore.getState().scene.frameInstances[0]!;
      fireEvent.keyDown(window, { key: "ArrowDown" });
      expect(useEditorStore.getState().activeFrameInstanceId).toBe(first.id);
      expect(useEditorStore.getState().scene.frameInstances[0]!.y).toBeCloseTo(first.y + 0.01);
    });

    it("does not nudge a frame while a focused frame instance or annotation owns the arrows", () => {
      const demo = makeDemoScene();
      useEditorStore.setState({ scene: demo });
      const actions = makeActions();
      render(<Harness actions={actions} />);
      const frameEl = document.createElement("div");
      frameEl.setAttribute("data-frame-instance-id", "inst-1");
      document.body.appendChild(frameEl);
      fireEvent.keyDown(frameEl, { key: "ArrowRight" });
      const x = useEditorStore.getState().scene.frameInstances[0]!.x;
      expect(x).toBe(demo.frameInstances[0]!.x);
      frameEl.remove();
      const annEl = document.createElement("div");
      annEl.setAttribute("data-annotation", "");
      document.body.appendChild(annEl);
      fireEvent.keyDown(annEl, { key: "ArrowRight" });
      expect(useEditorStore.getState().scene.frameInstances[0]!.x).toBe(demo.frameInstances[0]!.x);
      annEl.remove();
    });

    it("nudges the frame past the canvas edge and clamps at the overlay bounds", () => {
      const demo = makeDemoScene();
      const inst = demo.frameInstances[0]!;
      useEditorStore.setState({
        scene: { ...demo, frameInstances: [{ ...inst, x: 0, y: 0 }, ...demo.frameInstances.slice(1)] },
        activeFrameInstanceId: inst.id,
      });
      const actions = makeActions();
      render(<Harness actions={actions} />);
      fireEvent.keyDown(window, { key: "ArrowUp" });
      expect(useEditorStore.getState().scene.frameInstances[0]!.y).toBeCloseTo(-0.01);
      // At the lower bound the nudge stops instead of running away.
      useEditorStore.setState({
        scene: { ...demo, frameInstances: [{ ...inst, x: -1, y: -1 }, ...demo.frameInstances.slice(1)] },
        activeFrameInstanceId: inst.id,
      });
      fireEvent.keyDown(window, { key: "ArrowLeft" });
      expect(useEditorStore.getState().scene.frameInstances[0]!.x).toBe(-1);
    });

    it("leaves plain arrows alone in single-frame mode with no frame instances", () => {
      useEditorStore.setState({ scene: { ...makeDemoScene(), frameInstances: [] }, activeFrameInstanceId: null });
      const actions = makeActions();
      render(<Harness actions={actions} />);
      // Must not throw and must not preventDefault (no way to observe, but the
      // store must be untouched).
      expect(() => fireEvent.keyDown(window, { key: "ArrowLeft" })).not.toThrow();
      expect(useEditorStore.getState().activeFrameInstanceId).toBeNull();
    });

    it("ignores R and F while typing", () => {
      const actions = makeActions();
      render(<Harness actions={actions} />);
      const input = document.createElement("input");
      document.body.appendChild(input);
      fireEvent.keyDown(input, { key: "r" });
      fireEvent.keyDown(input, { key: "f" });
      expect(actions.onReset).not.toHaveBeenCalled();
      expect(actions.onToggleFullscreen).not.toHaveBeenCalled();
      input.remove();
    });

    it("ignores Escape when full-screen preview is not active", () => {
      useEditorStore.setState({ fullscreenPreview: false });
      render(<Harness actions={makeActions()} />);
      expect(() => fireEvent.keyDown(window, { key: "Escape" })).not.toThrow();
      expect(useEditorStore.getState().fullscreenPreview).toBe(false);
    });
  });
});
