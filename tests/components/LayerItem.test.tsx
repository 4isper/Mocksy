// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { LayerItem } from "@/components/editor/LayerItem";
import type { MediaLayer } from "@/lib/types/editor";

function makeLayer(overrides: Partial<MediaLayer> = {}): MediaLayer {
  return {
    id: "l1",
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
    ...overrides,
  } as MediaLayer;
}

function noop() {}

function renderRow(layer: MediaLayer, overrides: Record<string, unknown> = {}) {
  const handlers = {
    onStartEdit: vi.fn(),
    onCommitEdit: vi.fn(),
    onCancelEdit: vi.fn(),
    onDraftChange: vi.fn(),
    onSelect: vi.fn(),
    onKeyDown: vi.fn(),
    onContext: vi.fn(),
    onDragStart: vi.fn(),
    onDragOver: vi.fn(),
    onDrop: vi.fn(),
    onDragEnd: vi.fn(),
    onGripPointerDown: vi.fn(),
    onGripPointerMove: vi.fn(),
    onGripPointerUp: vi.fn(),
  };
  const utils = render(
    <LayerItem
      layer={layer}
      active={false}
      selected={false}
      isDragging={false}
      editing={false}
      draftName=""
      {...handlers}
      {...overrides}
    />
  );
  return { handlers, ...utils };
}

afterEach(cleanup);

describe("LayerItem", () => {
  it("shows the media name, or the image fallback label when unnamed", () => {
    const named = renderRow(makeLayer({ mediaName: "Cover" }));
    expect(screen.getByText("Cover")).toBeInTheDocument();
    named.unmount();
    renderRow(makeLayer({ mediaType: "image" }));
    expect(screen.getByText("editor.imageLabel")).toBeInTheDocument();
  });

  it("shows the video fallback label for unnamed video layers", () => {
    renderRow(makeLayer({ mediaType: "video", mediaName: null }));
    expect(screen.getByText("editor.videoLabel")).toBeInTheDocument();
    expect(screen.queryByText("editor.imageLabel")).not.toBeInTheDocument();
  });

  it("shows the text content for text layers and falls back to the text label", () => {
    const withText = renderRow(makeLayer({ kind: "text", textContent: "  Big Title  " } as Partial<MediaLayer>));
    expect(screen.getByText("Big Title")).toBeInTheDocument();
    withText.unmount();
    renderRow(makeLayer({ kind: "text", textContent: "   " } as Partial<MediaLayer>));
    expect(screen.getByText("editor.textLabel")).toBeInTheDocument();
  });

  it("highlights the active row and shows the selection border", () => {
    renderRow(makeLayer(), { active: true, selected: true });
    const row = screen.getByRole("option");
    expect(row.className).toContain("is-active");
    expect(row.getAttribute("aria-selected")).toBe("true");
    expect(row.getAttribute("tabindex")).toBe("0");
  });

  it("dims hidden rows and marks dragging with reduced opacity", () => {
    const hidden = renderRow(makeLayer({ hidden: true }));
    const hiddenRow = screen.getByRole("option");
    expect(hiddenRow.style.opacity).toBe("0.5");
    hidden.unmount();
    renderRow(makeLayer(), { isDragging: true });
    expect(screen.getByRole("option").style.opacity).toBe("0.45");
  });

  it("renders the drop indicator on the requested edge", () => {
    renderRow(makeLayer(), { dropIndicator: { inset: "top" } });
    const row = screen.getByRole("option");
    expect(row.style.boxShadow).toContain("inset");
    expect(row.style.boxShadow).toContain("0 -2px");
  });

  it("renders an image thumbnail for image media and a video element for video media", () => {
    const image = renderRow(makeLayer({ mediaUrl: "data:image/png;base64,AAA", mediaType: "image" }));
    expect(document.querySelector(".layer-item img")).not.toBeNull();
    image.unmount();
    renderRow(makeLayer({ mediaUrl: "data:video/mp4;base64,AAA", mediaType: "video" }));
    expect(document.querySelector(".layer-item video")).not.toBeNull();
  });

  it("renders the text badge with the layer text color for text layers", () => {
    renderRow(makeLayer({ kind: "text", textContent: "Hi", textColor: "#ff0000" } as Partial<MediaLayer>));
    const badge = document.querySelector(".layer-item span span") as HTMLElement;
    expect(badge.textContent).toContain("T");
    expect(badge.style.color).toBe("#ff0000");
  });

  it("starts renaming on double-click with the current name", () => {
    const { handlers } = renderRow(makeLayer({ mediaName: "Shot" }));
    fireEvent.doubleClick(screen.getByText("Shot"));
    expect(handlers.onStartEdit).toHaveBeenCalledWith("Shot");
  });

  it("falls back to the computed label when renaming an unnamed layer", () => {
    const { handlers } = renderRow(makeLayer({ mediaType: "video", mediaName: null }));
    fireEvent.doubleClick(screen.getByText("editor.videoLabel"));
    expect(handlers.onStartEdit).toHaveBeenCalledWith("editor.videoLabel");
  });

  it("renders the rename input while editing and wires commit/cancel keys", () => {
    const { handlers } = renderRow(makeLayer({ mediaName: "Old" }), { editing: true, draftName: "Draft" });
    const input = screen.getByLabelText("editor.renameLayer") as HTMLInputElement;
    expect(input.value).toBe("Draft");
    fireEvent.change(input, { target: { value: "New" } });
    expect(handlers.onDraftChange).toHaveBeenCalledWith("New");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(handlers.onCommitEdit).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(input, { key: "Escape" });
    expect(handlers.onCancelEdit).toHaveBeenCalledTimes(1);
    // Clicks inside the input must not select the row.
    fireEvent.click(input);
    expect(handlers.onSelect).not.toHaveBeenCalled();
  });

  it("commits the rename on blur", () => {
    const { handlers } = renderRow(makeLayer(), { editing: true, draftName: "x" });
    const input = screen.getByLabelText("editor.renameLayer");
    fireEvent.blur(input);
    expect(handlers.onCommitEdit).toHaveBeenCalledTimes(1);
  });

  it("delegates select, keyboard, context menu and drag events to the parent", () => {
    const { handlers } = renderRow(makeLayer());
    const row = screen.getByRole("option");
    fireEvent.click(row, { shiftKey: true });
    expect(handlers.onSelect).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(row, { key: "ArrowDown" });
    expect(handlers.onKeyDown).toHaveBeenCalledTimes(1);
    fireEvent.contextMenu(row);
    expect(handlers.onContext).toHaveBeenCalledTimes(1);
    fireEvent.dragStart(row);
    fireEvent.dragOver(row);
    fireEvent.drop(row);
    expect(handlers.onDragStart).toHaveBeenCalledTimes(1);
    expect(handlers.onDragOver).toHaveBeenCalledTimes(1);
    expect(handlers.onDrop).toHaveBeenCalledTimes(1);
    fireEvent.dragEnd(row);
    expect(handlers.onDragEnd).toHaveBeenCalledTimes(1);
  });

  it("marks grouped layers with an accent dot", () => {
    renderRow(makeLayer({ groupId: "g1" } as Partial<MediaLayer>));
    expect(screen.getByTitle("editor.groupedLayer")).toBeInTheDocument();
  });

  it("delegates the grip pointer gestures for touch reorder", () => {
    const { handlers } = renderRow(makeLayer());
    const grip = document.querySelector(".layer-grip") as HTMLElement;
    fireEvent.pointerDown(grip, { pointerId: 1 });
    fireEvent.pointerMove(grip, { pointerId: 1 });
    fireEvent.pointerUp(grip, { pointerId: 1 });
    fireEvent.pointerCancel(grip, { pointerId: 1 });
    expect(handlers.onGripPointerDown).toHaveBeenCalledTimes(1);
    expect(handlers.onGripPointerMove).toHaveBeenCalledTimes(1);
    expect(handlers.onGripPointerUp).toHaveBeenCalledTimes(2);
  });
});
