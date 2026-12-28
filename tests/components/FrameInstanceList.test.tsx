// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FrameInstanceList } from "@/components/editor/FrameInstanceList";
import type { EditorScene } from "@/lib/types/editor";
import { initialScene } from "@/lib/state/editorStore";

function makeScene(): EditorScene {
  return {
    ...initialScene,
    layers: [
      {
        id: "l1",
        mediaUrl: "data:image/png;base64,AAAA",
        mediaType: "image",
        mediaName: "Shot 1",
        zoom: 1,
        mediaOffsetX: 0,
        mediaOffsetY: 0,
        animationPreset: "none",
        mediaFit: "cover",
        hidden: false,
        videoDuration: 0,
        videoTrimStart: 0,
        videoTrimEnd: 0,
        videoMuted: false,
        videoLoop: false,
        videoAutoplay: false,
        videoPosterTime: 0,
        videoQuality: "medium",
      },
      {
        id: "l2",
        mediaUrl: null,
        mediaType: "none",
        mediaName: null,
        zoom: 1,
        mediaOffsetX: 0,
        mediaOffsetY: 0,
        animationPreset: "none",
        mediaFit: "cover",
        hidden: false,
        videoDuration: 0,
        videoTrimStart: 0,
        videoTrimEnd: 0,
        videoMuted: false,
        videoLoop: false,
        videoAutoplay: false,
        videoPosterTime: 0,
        videoQuality: "medium",
      },
    ],
    frameInstances: [
      { id: "f1", frame: "iphone", x: 0.1, y: 0.2, scale: 1, layerId: "l1" },
      { id: "f2", frame: "desktop", x: 0.5, y: 0.5, scale: 1.5, layerId: null },
    ],
  };
}

function renderList(selectedFrameIds: string[] = []) {
  const selectFrameInstance = vi.fn();
  const selectFrameIds = vi.fn();
  const toggleFrameSelected = vi.fn();
  const setFrameInstances = vi.fn();
  const updateFrameInstance = vi.fn();
  const removeFrameInstance = vi.fn();
  const addFrameInstance = vi.fn();
  const reorderFrameInstances = vi.fn();
  const setExpandedFrameId = vi.fn();
  const utils = render(
    <FrameInstanceList
      scene={makeScene()}
      expandedFrameId={null}
      setExpandedFrameId={setExpandedFrameId}
      selectFrameInstance={selectFrameInstance}
      selectFrameIds={selectFrameIds}
      toggleFrameSelected={toggleFrameSelected}
      selectedFrameIds={selectedFrameIds}
      setFrameInstances={setFrameInstances}
      updateFrameInstance={updateFrameInstance}
      removeFrameInstance={removeFrameInstance}
      addFrameInstance={addFrameInstance}
      reorderFrameInstances={reorderFrameInstances}
    />
  );
  return { selectFrameInstance, selectFrameIds, toggleFrameSelected, setFrameInstances, updateFrameInstance, removeFrameInstance, addFrameInstance, reorderFrameInstances, setExpandedFrameId, ...utils };
}

afterEach(() => {
  cleanup();
});

describe("FrameInstanceList", () => {
  it("always shows the Add frame button even without frame instances", () => {
    render(
      <FrameInstanceList
        scene={{ ...initialScene, frameInstances: [] }}
        expandedFrameId={null}
        setExpandedFrameId={vi.fn()}
        selectFrameInstance={vi.fn()}
        selectFrameIds={vi.fn()}
        toggleFrameSelected={vi.fn()}
        selectedFrameIds={[]}
        setFrameInstances={vi.fn()}
        updateFrameInstance={vi.fn()}
        removeFrameInstance={vi.fn()}
        addFrameInstance={vi.fn()}
        reorderFrameInstances={vi.fn()}
      />
    );
    expect(screen.getByRole("button", { name: "editor.addFrame" })).toBeInTheDocument();
  });

  it("lists frame instances with device selects", () => {
    renderList();
    expect(screen.getAllByRole("combobox")).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "editor.moveUp" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "editor.removeFrame" })).toHaveLength(2);
  });

  it("shows a placeholder for layers without media", () => {
    renderList();
    expect(screen.getAllByText("—")).toHaveLength(1);
  });

  it("expands a frame and selects the instance", async () => {
    const { setExpandedFrameId, selectFrameInstance } = renderList();
    await userEvent.click(screen.getAllByRole("button", { name: "editor.expand" })[0]!);
    expect(setExpandedFrameId).toHaveBeenCalledWith("f1");
    expect(selectFrameInstance).toHaveBeenCalledWith("f1");
  });

  it("collapses an expanded frame and deselects", async () => {
    const { setExpandedFrameId, selectFrameInstance } = renderList();
    render(
      <FrameInstanceList
        scene={makeScene()}
        expandedFrameId="f1"
        setExpandedFrameId={setExpandedFrameId}
        selectFrameInstance={selectFrameInstance}
        selectFrameIds={vi.fn()}
        toggleFrameSelected={vi.fn()}
        selectedFrameIds={[]}
        setFrameInstances={vi.fn()}
        updateFrameInstance={vi.fn()}
        removeFrameInstance={vi.fn()}
        addFrameInstance={vi.fn()}
        reorderFrameInstances={vi.fn()}
      />
    );
    await userEvent.click(screen.getAllByRole("button", { name: "editor.collapse" })[0]!);
    expect(setExpandedFrameId).toHaveBeenCalledWith(null);
    expect(selectFrameInstance).toHaveBeenCalledWith(null);
  });

  it("moves a frame up", async () => {
    const { setFrameInstances } = renderList();
    await userEvent.click(screen.getAllByRole("button", { name: "editor.moveUp" })[1]!);
    const instances = setFrameInstances.mock.calls[0]![0] as EditorScene["frameInstances"];
    expect(instances[0]!.id).toBe("f2");
    expect(instances[1]!.id).toBe("f1");
  });

  it("moves a frame down", async () => {
    const { setFrameInstances } = renderList();
    await userEvent.click(screen.getAllByRole("button", { name: "editor.moveDown" })[0]!);
    const instances = setFrameInstances.mock.calls[0]![0] as EditorScene["frameInstances"];
    expect(instances[0]!.id).toBe("f2");
    expect(instances[1]!.id).toBe("f1");
  });

  it("disables move up for the first frame and move down for the last", () => {
    renderList();
    expect(screen.getAllByRole("button", { name: "editor.moveUp" })[0]).toBeDisabled();
    expect(screen.getAllByRole("button", { name: "editor.moveDown" })[1]).toBeDisabled();
  });

  it("updates the device frame", () => {
    const { updateFrameInstance } = renderList();
    fireEvent.change(screen.getAllByRole("combobox")[0]!, { target: { value: "macbook" } });
    expect(updateFrameInstance).toHaveBeenCalledWith("f1", { frame: "macbook" });
  });

  it("removes a frame instance", async () => {
    const { removeFrameInstance } = renderList();
    await userEvent.click(screen.getAllByRole("button", { name: "editor.removeFrame" })[0]!);
    expect(removeFrameInstance).toHaveBeenCalledWith("f1");
  });

  it("updates x, y and scale sliders when expanded", () => {
    const { updateFrameInstance } = renderList();
    render(
      <FrameInstanceList
        scene={makeScene()}
        expandedFrameId="f1"
        setExpandedFrameId={vi.fn()}
        selectFrameInstance={vi.fn()}
        selectFrameIds={vi.fn()}
        toggleFrameSelected={vi.fn()}
        selectedFrameIds={[]}
        setFrameInstances={vi.fn()}
        updateFrameInstance={updateFrameInstance}
        removeFrameInstance={vi.fn()}
        addFrameInstance={vi.fn()}
        reorderFrameInstances={vi.fn()}
      />
    );
    const xSlider = screen.getByRole("slider", { name: "editor.frameX" });
    const ySlider = screen.getByRole("slider", { name: "editor.frameY" });
    const scaleSlider = screen.getByRole("slider", { name: "editor.frameScale" });
    // Frame positions share the overlay bounds (objects may leave the canvas).
    expect(xSlider).toHaveAttribute("min", "-1");
    expect(xSlider).toHaveAttribute("max", "2");
    expect(ySlider).toHaveAttribute("min", "-1");
    expect(ySlider).toHaveAttribute("max", "2");
    // Scale matches the drag-resize and normalization range.
    expect(scaleSlider).toHaveAttribute("min", "0.1");
    expect(scaleSlider).toHaveAttribute("max", "3");
    fireEvent.change(xSlider, { target: { value: "0.4" } });
    expect(updateFrameInstance).toHaveBeenCalledWith("f1", { x: 0.4 }, "frameSlider:f1:x");
    fireEvent.change(ySlider, { target: { value: "0.6" } });
    expect(updateFrameInstance).toHaveBeenCalledWith("f1", { y: 0.6 }, "frameSlider:f1:y");
    fireEvent.change(scaleSlider, { target: { value: "2" } });
    expect(updateFrameInstance).toHaveBeenCalledWith("f1", { scale: 2 }, "frameSlider:f1:scale");
  });

  it("shows percentage values next to sliders", () => {
    render(
      <FrameInstanceList
        scene={makeScene()}
        expandedFrameId="f1"
        setExpandedFrameId={vi.fn()}
        selectFrameInstance={vi.fn()}
        selectFrameIds={vi.fn()}
        toggleFrameSelected={vi.fn()}
        selectedFrameIds={[]}
        setFrameInstances={vi.fn()}
        updateFrameInstance={vi.fn()}
        removeFrameInstance={vi.fn()}
        addFrameInstance={vi.fn()}
        reorderFrameInstances={vi.fn()}
      />
    );
    expect(screen.getByText("10%")).toBeInTheDocument();
    expect(screen.getByText("20%")).toBeInTheDocument();
    expect(screen.getByText("100%")).toBeInTheDocument();
  });

  it("updates the layer for a frame instance", () => {
    const { updateFrameInstance } = renderList();
    render(
      <FrameInstanceList
        scene={makeScene()}
        expandedFrameId="f2"
        setExpandedFrameId={vi.fn()}
        selectFrameInstance={vi.fn()}
        selectFrameIds={vi.fn()}
        toggleFrameSelected={vi.fn()}
        selectedFrameIds={[]}
        setFrameInstances={vi.fn()}
        updateFrameInstance={updateFrameInstance}
        removeFrameInstance={vi.fn()}
        addFrameInstance={vi.fn()}
        reorderFrameInstances={vi.fn()}
      />
    );
    fireEvent.change(screen.getByRole("combobox", { name: "editor.frameLayer" }), { target: { value: "l2" } });
    expect(updateFrameInstance).toHaveBeenCalledWith("f2", { layerId: "l2" });
  });

  it("reorders frames via native drag-and-drop", () => {
    const { reorderFrameInstances } = renderList();
    const cards = screen.getAllByRole("button", { name: "editor.expand" });
    // Each card is draggable; simulate dragging the first onto the second.
    fireEvent.dragStart(cards[0]!);
    fireEvent.dragOver(cards[1]!);
    fireEvent.drop(cards[1]!);
    expect(reorderFrameInstances).toHaveBeenCalledTimes(1);
    const ordered = reorderFrameInstances.mock.calls[0]![0] as string[];
    // f1 moved to where f2 was → f2, f1.
    expect(ordered).toEqual(["f2", "f1"]);
  });

  it("ignores a self-drop and a drop without a drag source", () => {
    const { reorderFrameInstances } = renderList();
    const cards = screen.getAllByRole("button", { name: "editor.expand" });
    // Drop with no prior dragStart: no reorder.
    fireEvent.drop(cards[1]!);
    expect(reorderFrameInstances).not.toHaveBeenCalled();
    // Self-drop: no reorder either.
    fireEvent.dragStart(cards[0]!);
    fireEvent.dragOver(cards[0]!);
    fireEvent.drop(cards[0]!);
    expect(reorderFrameInstances).not.toHaveBeenCalled();
  });

  it("marks the card as drag-over while hovering", () => {
    const { reorderFrameInstances } = renderList();
    const cards = screen.getAllByRole("button", { name: "editor.expand" });
    const f1Card = cards[0]!.closest(".frame-card") as HTMLElement;
    const f2Card = cards[1]!.closest(".frame-card") as HTMLElement;
    fireEvent.dragStart(f1Card);
    fireEvent.dragOver(f2Card);
    expect(f2Card.dataset.dragOver).toBe("true");
    expect(f1Card.dataset.dragging).toBeUndefined();
    fireEvent.dragEnd(f1Card);
    expect(f2Card.dataset.dragOver).toBeUndefined();
    void reorderFrameInstances;
  });

  it("reorders with Alt+ArrowUp and Alt+ArrowDown and ignores plain arrows", () => {
    const { reorderFrameInstances } = renderList();
    const cards = screen.getAllByRole("button", { name: "editor.expand" });
    const f1Card = cards[0]!.closest(".frame-card") as HTMLElement;
    const f2Card = cards[1]!.closest(".frame-card") as HTMLElement;
    // Plain arrows are ignored.
    fireEvent.keyDown(f2Card, { key: "ArrowUp" });
    expect(reorderFrameInstances).not.toHaveBeenCalled();
    fireEvent.keyDown(f2Card, { key: "ArrowUp", altKey: true });
    let ordered = reorderFrameInstances.mock.calls[0]![0] as string[];
    expect(ordered).toEqual(["f2", "f1"]);
    fireEvent.keyDown(f1Card, { key: "ArrowDown", altKey: true });
    ordered = reorderFrameInstances.mock.calls[1]![0] as string[];
    expect(ordered).toEqual(["f2", "f1"]);
  });

  it("clamps Alt+arrow reorder at the ends", () => {
    const { reorderFrameInstances } = renderList();
    const cards = screen.getAllByRole("button", { name: "editor.expand" });
    const f1Card = cards[0]!.closest(".frame-card") as HTMLElement;
    const f2Card = cards[1]!.closest(".frame-card") as HTMLElement;
    fireEvent.keyDown(f1Card, { key: "ArrowUp", altKey: true });
    expect(reorderFrameInstances).not.toHaveBeenCalled();
    fireEvent.keyDown(f2Card, { key: "ArrowDown", altKey: true });
    expect(reorderFrameInstances).not.toHaveBeenCalled();
  });

  it("toggles selection with the checkbox", async () => {
    const { toggleFrameSelected } = renderList(["f1"]);
    const checkboxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(checkboxes[0]!.checked).toBe(true);
    expect(checkboxes[1]!.checked).toBe(false);
    await userEvent.click(checkboxes[1]!);
    expect(toggleFrameSelected).toHaveBeenCalledWith("f2");
  });

  it("reorders by dragging the grip with a touch pointer", () => {
    const { reorderFrameInstances } = renderList();
    vi.spyOn(HTMLElement.prototype, "setPointerCapture").mockImplementation(() => {});
    vi.spyOn(HTMLElement.prototype, "releasePointerCapture").mockImplementation(() => {});
    vi.spyOn(HTMLElement.prototype, "hasPointerCapture").mockReturnValue(true);
    const grips = document.querySelectorAll(".frame-grip");
    const grip1 = grips[0] as HTMLElement;
    const card2 = document.querySelector('[data-reorder-id="f2"]') as HTMLElement;
    fireEvent.pointerDown(grip1, { pointerType: "touch", pointerId: 1, clientX: 10, clientY: 10 });
    // Zero-height rects in happy-dom put any positive Y below the midpoint.
    vi.spyOn(document, "elementFromPoint").mockReturnValue(card2);
    fireEvent.pointerMove(grip1, { pointerType: "touch", pointerId: 1, clientX: 10, clientY: 40 });
    expect(reorderFrameInstances).toHaveBeenCalledWith(["f2", "f1"], true);
    expect(card2.dataset.dragOver).toBe("true");
    expect((document.querySelector('[data-reorder-id="f1"]') as HTMLElement).dataset.dragging).toBe("true");
    fireEvent.pointerUp(grip1, { pointerType: "touch", pointerId: 1, clientX: 10, clientY: 40 });
    expect(card2.dataset.dragOver).toBeUndefined();
  });

  it("shows a thumbnail for frames whose layer has media", () => {
    renderList();
    const img = document.querySelector(".frame-thumb img") as HTMLImageElement;
    expect(img).not.toBeNull();
    expect(img.src).toContain("data:image/png");
  });

  it("renders frame indices", () => {
    renderList();
    expect(screen.getAllByText(/^1$/)[0]).toBeInTheDocument();
    expect(screen.getAllByText(/^2$/)[0]).toBeInTheDocument();
  });
});
