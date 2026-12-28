// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { AnnotationItem } from "@/components/editor/AnnotationItem";
import type { Annotation } from "@/lib/types/editor";

// happy-dom lacks pointer capture plumbing; stub it so the drag handlers run.
Element.prototype.setPointerCapture = Element.prototype.setPointerCapture || (() => {});
Element.prototype.hasPointerCapture = Element.prototype.hasPointerCapture || (() => false);
Element.prototype.releasePointerCapture = Element.prototype.releasePointerCapture || (() => {});

function makeAnnotation(overrides: Partial<Annotation> = {}): Annotation {
  return {
    id: "a1",
    type: "rect",
    x: 0.2,
    y: 0.4,
    w: 0.3,
    h: 0.2,
    text: "",
    color: "#fff",
    strokeWidth: 2,
    fontSize: 24,
    ...overrides
  };
}

/** Props shared by every render so the multi-select/guide additions stay
 *  out of each individual test. */
function baseProps(overrides: Record<string, unknown> = {}) {
  return {
    all: [],
    onSelect: () => {},
    onSelectMany: vi.fn(),
    onGuides: vi.fn(),
    onUpdate: vi.fn(),
    ...overrides
  };
}

afterEach(cleanup);

describe("AnnotationItem", () => {
  it("snaps the position to the grid while dragging when snap is enabled", () => {
    const canvas = document.createElement("div");
    Object.defineProperty(canvas, "clientWidth", { value: 1000, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 1000, configurable: true });
    const canvasRef = { current: canvas } as React.RefObject<HTMLDivElement | null>;
    const onUpdate = vi.fn();
    render(
      <AnnotationItem
        annotation={makeAnnotation()}
        selected
        canvasRef={canvasRef}
        snapDivisions={10}
        onSelect={() => {}}
        onUpdate={onUpdate}
        onRemove={vi.fn()}
        all={[]}
        onSelectMany={vi.fn()}
        onGuides={vi.fn()}
      />
    );
    const body = document.body;
    const box = document.querySelector("div[style*='cursor: move']") as HTMLDivElement;

    fireEvent.pointerDown(box, { clientX: 100, clientY: 100, pointerId: 1 });
    // 30px right / 20px down -> raw (0.23, 0.42); grid snaps to (0.2, 0.4).
    fireEvent.pointerMove(box, { clientX: 130, clientY: 120, pointerId: 1 });

    expect(onUpdate).toHaveBeenCalledTimes(1);
    const call = onUpdate.mock.calls[0] as [string, { x: number; y: number }];
    expect(call[0]).toBe("a1");
    expect(call[1].x).toBeCloseTo(0.2, 6);
    expect(call[1].y).toBeCloseTo(0.4, 6);
  });

  it("keeps raw (un-snapped) positions when snapping is disabled", () => {
    const canvas = document.createElement("div");
    Object.defineProperty(canvas, "clientWidth", { value: 1000, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 1000, configurable: true });
    const canvasRef = { current: canvas } as React.RefObject<HTMLDivElement | null>;
    const onUpdate = vi.fn();
    render(
      <AnnotationItem
        annotation={makeAnnotation()}
        selected
        canvasRef={canvasRef}
        snapDivisions={null}
        onSelect={() => {}}
        onUpdate={onUpdate}
        onRemove={vi.fn()}
        all={[]}
        onSelectMany={vi.fn()}
        onGuides={vi.fn()}
      />
    );
    const box = document.querySelector("div[style*='cursor: move']") as HTMLDivElement;

    fireEvent.pointerDown(box, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(box, { clientX: 130, clientY: 120, pointerId: 1 });

    expect(onUpdate).toHaveBeenCalledTimes(1);
    const call = onUpdate.mock.calls[0] as [string, { x: number; y: number }];
    expect(call[0]).toBe("a1");
    expect(call[1].x).toBeCloseTo(0.23, 6);
    expect(call[1].y).toBeCloseTo(0.42, 6);
  });

  it("edits text in place on double click", () => {
    const canvas = document.createElement("div");
    Object.defineProperty(canvas, "clientWidth", { value: 1000, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 1000, configurable: true });
    const canvasRef = { current: canvas } as React.RefObject<HTMLDivElement | null>;
    const onUpdate = vi.fn();
    const annotation = makeAnnotation({ type: "text", text: "Hello" });
    render(
      <AnnotationItem
        annotation={annotation}
        selected
        canvasRef={canvasRef}
        onSelect={() => {}}
        onUpdate={onUpdate}
        onRemove={vi.fn()}
        all={[]}
        onSelectMany={vi.fn()}
        onGuides={vi.fn()}
      />
    );

    const label = screen.getByText("Hello");
    fireEvent.doubleClick(label);

    const editable = document.querySelector('[contenteditable="true"]') as HTMLDivElement;
    expect(editable).toBeTruthy();
    editable.textContent = "Edited";
    fireEvent.input(editable);

    expect(onUpdate).toHaveBeenCalledWith("a1", { text: "Edited" });
  });

  it("resizes the annotation via the resize handle", () => {
    const canvas = document.createElement("div");
    Object.defineProperty(canvas, "clientWidth", { value: 1000, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 1000, configurable: true });
    const canvasRef = { current: canvas } as React.RefObject<HTMLDivElement | null>;
    const onUpdate = vi.fn();
    render(
      <AnnotationItem
        annotation={makeAnnotation()}
        selected
        canvasRef={canvasRef}
        snapDivisions={null}
        onSelect={() => {}}
        onUpdate={onUpdate}
        onRemove={vi.fn()}
        all={[]}
        onSelectMany={vi.fn()}
        onGuides={vi.fn()}
      />
    );
    const handle = screen.getByLabelText("editor.resizeAnnotation");
    fireEvent.pointerDown(handle, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(handle, { clientX: 160, clientY: 140, pointerId: 1 });
    expect(onUpdate).toHaveBeenCalledTimes(1);
    const call = onUpdate.mock.calls[0] as [string, { w: number; h: number }];
    expect(call[0]).toBe("a1");
    expect(call[1].w).toBeCloseTo(0.36, 6);
    expect(call[1].h).toBeCloseTo(0.24, 6);
  });

  it("does not render a resize handle when not selected", () => {
    render(
      <AnnotationItem
        annotation={makeAnnotation()}
        selected={false}
        canvasRef={{ current: null }}
        onSelect={() => {}}
        onUpdate={() => {}}
        onRemove={vi.fn()}
        all={[]}
        onSelectMany={vi.fn()}
        onGuides={vi.fn()}
      />
    );
    expect(screen.queryByLabelText("editor.resizeAnnotation")).not.toBeInTheDocument();
  });

  it("renders an arrow as an SVG overlay", () => {
    const canvas = document.createElement("div");
    Object.defineProperty(canvas, "clientWidth", { value: 1000, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 1000, configurable: true });
    const canvasRef = { current: canvas } as React.RefObject<HTMLDivElement | null>;
    render(
      <AnnotationItem
        annotation={makeAnnotation({ type: "arrow", x: 0.1, y: 0.2, w: 0.4, h: 0.3 })}
        selected
        canvasRef={canvasRef}
        onSelect={() => {}}
        onUpdate={() => {}}
        onRemove={vi.fn()}
        all={[]}
        onSelectMany={vi.fn()}
        onGuides={vi.fn()}
      />
    );
    const svg = document.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg!.querySelector("line")).not.toBeNull();
    expect(svg!.querySelector("polygon")).not.toBeNull();
  });

  it("renders a circle overlay", () => {
    const canvas = document.createElement("div");
    Object.defineProperty(canvas, "clientWidth", { value: 1000, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 1000, configurable: true });
    const canvasRef = { current: canvas } as React.RefObject<HTMLDivElement | null>;
    render(
      <AnnotationItem
        annotation={makeAnnotation({ type: "circle" })}
        selected
        canvasRef={canvasRef}
        onSelect={() => {}}
        onUpdate={() => {}}
        onRemove={vi.fn()}
        all={[]}
        onSelectMany={vi.fn()}
        onGuides={vi.fn()}
      />
    );
    expect(document.querySelector("div[style*='border-radius: 50%']")).not.toBeNull();
  });

  it("selects the annotation on pointer down", () => {
    const canvas = document.createElement("div");
    Object.defineProperty(canvas, "clientWidth", { value: 1000, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 1000, configurable: true });
    const canvasRef = { current: canvas } as React.RefObject<HTMLDivElement | null>;
    const onSelect = vi.fn();
    render(
      <AnnotationItem
        annotation={makeAnnotation()}
        selected={false}
        canvasRef={canvasRef}
        onSelect={onSelect}
        onUpdate={() => {}}
        onRemove={vi.fn()}
        all={[]}
        onSelectMany={vi.fn()}
        onGuides={vi.fn()}
      />
    );
    const box = document.querySelector("div[style*='cursor: move']") as HTMLDivElement;
    fireEvent.pointerDown(box, { clientX: 10, clientY: 10, pointerId: 1 });
    expect(onSelect).toHaveBeenCalledWith("a1", false);
  });

  it("closes the in-place editor on Escape", () => {
    const canvas = document.createElement("div");
    Object.defineProperty(canvas, "clientWidth", { value: 1000, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 1000, configurable: true });
    const canvasRef = { current: canvas } as React.RefObject<HTMLDivElement | null>;
    render(
      <AnnotationItem
        annotation={makeAnnotation({ type: "text", text: "Hello" })}
        selected
        canvasRef={canvasRef}
        onSelect={() => {}}
        onUpdate={() => {}}
        onRemove={vi.fn()}
        all={[]}
        onSelectMany={vi.fn()}
        onGuides={vi.fn()}
      />
    );
    fireEvent.doubleClick(screen.getByText("Hello"));
    const editable = document.querySelector('[contenteditable="true"]') as HTMLDivElement;
    expect(editable).toBeTruthy();
    fireEvent.keyDown(editable, { key: "Escape" });
    expect(document.querySelector('[contenteditable="true"]')).toBeNull();
  });

  describe("keyboard nudging and removal", () => {
    function renderSelected(
      onUpdate: (id: string, patch: Partial<Annotation>) => void,
      onRemove = vi.fn(),
      overrides: Partial<Annotation> = {}
    ) {
      const canvas = document.createElement("div");
      Object.defineProperty(canvas, "clientWidth", { value: 1000, configurable: true });
      Object.defineProperty(canvas, "clientHeight", { value: 1000, configurable: true });
      const canvasRef = { current: canvas } as React.RefObject<HTMLDivElement | null>;
      const onSelect = vi.fn();
      render(
        <AnnotationItem
          annotation={makeAnnotation({ x: 0.2, y: 0.4, w: 0.3, h: 0.2, ...overrides })}
          selected
          canvasRef={canvasRef}
          onSelect={onSelect}
          onUpdate={onUpdate}
          onRemove={onRemove}
          all={[]}
          onSelectMany={vi.fn()}
          onGuides={vi.fn()}
        />
      );
      const box = document.querySelector("div[style*='cursor: move']") as HTMLDivElement;
      return { box, onSelect, onRemove };
    }

    it("nudges with arrow keys by 0.01 and selects the box", () => {
      const onUpdate = vi.fn();
      const { box, onSelect } = renderSelected(onUpdate);
      fireEvent.keyDown(box, { key: "ArrowRight" });
      expect(onUpdate).toHaveBeenCalledWith("a1", { x: expect.closeTo(0.21, 6), y: 0.4 });
      expect(onSelect).toHaveBeenCalledWith("a1");
      fireEvent.keyDown(box, { key: "ArrowLeft" });
      expect(onUpdate).toHaveBeenLastCalledWith("a1", { x: expect.closeTo(0.19, 6), y: 0.4 });
      fireEvent.keyDown(box, { key: "ArrowUp" });
      expect(onUpdate).toHaveBeenLastCalledWith("a1", { x: 0.2, y: expect.closeTo(0.39, 6) });
      fireEvent.keyDown(box, { key: "ArrowDown" });
      expect(onUpdate).toHaveBeenLastCalledWith("a1", { x: 0.2, y: expect.closeTo(0.41, 6) });
    });

    it("nudges twice as far with Shift held", () => {
      const onUpdate = vi.fn();
      const { box } = renderSelected(onUpdate);
      fireEvent.keyDown(box, { key: "ArrowRight", shiftKey: true });
      expect(onUpdate).toHaveBeenCalledWith("a1", { x: expect.closeTo(0.22, 6), y: 0.4 });
    });

    it("grows and shrinks the box with Alt+arrows", () => {
      const onUpdate = vi.fn();
      const { box } = renderSelected(onUpdate);
      fireEvent.keyDown(box, { key: "ArrowRight", altKey: true });
      expect(onUpdate).toHaveBeenCalledWith("a1", { w: expect.closeTo(0.31, 6), h: 0.2 });
      fireEvent.keyDown(box, { key: "ArrowLeft", altKey: true });
      expect(onUpdate).toHaveBeenLastCalledWith("a1", { w: expect.closeTo(0.29, 6), h: 0.2 });
      fireEvent.keyDown(box, { key: "ArrowDown", altKey: true });
      expect(onUpdate).toHaveBeenLastCalledWith("a1", { w: 0.3, h: expect.closeTo(0.21, 6) });
      fireEvent.keyDown(box, { key: "ArrowUp", altKey: true });
      expect(onUpdate).toHaveBeenLastCalledWith("a1", { w: 0.3, h: expect.closeTo(0.19, 6) });
    });

    it("clamps keyboard nudges to the overlay bounds", () => {
      const onUpdate = vi.fn();
      const { box } = renderSelected(onUpdate, vi.fn(), { x: -1, y: 2 });
      fireEvent.keyDown(box, { key: "ArrowLeft" });
      expect(onUpdate).toHaveBeenLastCalledWith("a1", { x: -1, y: 2 });
      fireEvent.keyDown(box, { key: "ArrowDown" });
      expect(onUpdate).toHaveBeenLastCalledWith("a1", { x: -1, y: 2 });
    });

    it("clamps Alt+arrow resizes to the overlay size bounds", () => {
      const onUpdate = vi.fn();
      const { box } = renderSelected(onUpdate, vi.fn(), { w: 2, h: -2 });
      fireEvent.keyDown(box, { key: "ArrowRight", altKey: true });
      expect(onUpdate).toHaveBeenLastCalledWith("a1", { w: 2, h: -2 });
      fireEvent.keyDown(box, { key: "ArrowUp", altKey: true });
      expect(onUpdate).toHaveBeenLastCalledWith("a1", { w: 2, h: -2 });
    });

    it("removes the annotation with Delete and Backspace", () => {
      const onUpdate = vi.fn();
      const onRemove = vi.fn();
      const { box } = renderSelected(onUpdate, onRemove);
      fireEvent.keyDown(box, { key: "Delete" });
      expect(onRemove).toHaveBeenCalledWith("a1");
      fireEvent.keyDown(box, { key: "Backspace" });
      expect(onRemove).toHaveBeenCalledTimes(2);
      expect(onUpdate).not.toHaveBeenCalled();
    });

    it("ignores non-arrow, non-delete keys", () => {
      const onUpdate = vi.fn();
      const onRemove = vi.fn();
      const { box, onSelect } = renderSelected(onUpdate, onRemove);
      fireEvent.keyDown(box, { key: "Enter" });
      fireEvent.keyDown(box, { key: "a" });
      expect(onUpdate).not.toHaveBeenCalled();
      expect(onRemove).not.toHaveBeenCalled();
      expect(onSelect).not.toHaveBeenCalled();
    });
  });

  it("clears the guides and releases capture on pointer up and cancel", () => {
    const canvas = document.createElement("div");
    Object.defineProperty(canvas, "clientWidth", { value: 1000, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 1000, configurable: true });
    const canvasRef = { current: canvas } as React.RefObject<HTMLDivElement | null>;
    const onGuides = vi.fn();
    const onUpdate = vi.fn();
    render(
      <AnnotationItem
        annotation={makeAnnotation()}
        selected
        canvasRef={canvasRef}
        snapDivisions={null}
        onSelect={() => {}}
        onUpdate={onUpdate}
        onRemove={vi.fn()}
        all={[]}
        onSelectMany={vi.fn()}
        onGuides={onGuides}
      />
    );
    const box = document.querySelector("div[style*='cursor: move']") as HTMLDivElement;
    fireEvent.pointerDown(box, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerMove(box, { clientX: 130, clientY: 120, pointerId: 1 });
    expect(onGuides).toHaveBeenCalled();
    onGuides.mockClear();
    fireEvent.pointerUp(box, { pointerId: 1 });
    expect(onGuides).toHaveBeenCalledWith([]);
    // A stale move after release must not update anything.
    onUpdate.mockClear();
    fireEvent.pointerMove(box, { clientX: 200, clientY: 200, pointerId: 1 });
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("ignores moves and resizes that never started", () => {
    const canvas = document.createElement("div");
    Object.defineProperty(canvas, "clientWidth", { value: 1000, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 1000, configurable: true });
    const canvasRef = { current: canvas } as React.RefObject<HTMLDivElement | null>;
    const onUpdate = vi.fn();
    render(
      <AnnotationItem
        annotation={makeAnnotation()}
        selected
        canvasRef={canvasRef}
        onSelect={() => {}}
        onUpdate={onUpdate}
        onRemove={vi.fn()}
        all={[]}
        onSelectMany={vi.fn()}
        onGuides={vi.fn()}
      />
    );
    const box = document.querySelector("div[style*='cursor: move']") as HTMLDivElement;
    fireEvent.pointerMove(box, { clientX: 10, clientY: 10, pointerId: 1 });
    const handle = screen.getByLabelText("editor.resizeAnnotation");
    fireEvent.pointerMove(handle, { clientX: 10, clientY: 10, pointerId: 1 });
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("does nothing on drag when the canvas ref is empty", () => {
    const canvasRef = { current: null } as React.RefObject<HTMLDivElement | null>;
    const onSelect = vi.fn();
    const onUpdate = vi.fn();
    render(
      <AnnotationItem
        annotation={makeAnnotation()}
        selected
        canvasRef={canvasRef}
        onSelect={onSelect}
        onUpdate={onUpdate}
        onRemove={vi.fn()}
        all={[]}
        onSelectMany={vi.fn()}
        onGuides={vi.fn()}
      />
    );
    const box = document.querySelector("div[style*='cursor: move']") as HTMLDivElement;
    fireEvent.pointerDown(box, { clientX: 10, clientY: 10, pointerId: 1 });
    // Selection still happened, but there is no geometry to track.
    expect(onSelect).toHaveBeenCalledWith("a1", false);
    fireEvent.pointerMove(box, { clientX: 50, clientY: 50, pointerId: 1 });
    expect(onUpdate).not.toHaveBeenCalled();
  });

  it("snaps the resize to the grid when snap is enabled", () => {
    const canvas = document.createElement("div");
    Object.defineProperty(canvas, "clientWidth", { value: 1000, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 1000, configurable: true });
    const canvasRef = { current: canvas } as React.RefObject<HTMLDivElement | null>;
    const onUpdate = vi.fn();
    render(
      <AnnotationItem
        annotation={makeAnnotation()}
        selected
        canvasRef={canvasRef}
        snapDivisions={10}
        onSelect={() => {}}
        onUpdate={onUpdate}
        onRemove={vi.fn()}
        all={[]}
        onSelectMany={vi.fn()}
        onGuides={vi.fn()}
      />
    );
    const handle = screen.getByLabelText("editor.resizeAnnotation");
    fireEvent.pointerDown(handle, { clientX: 100, clientY: 100, pointerId: 1 });
    // Raw w/h after 44px/33px: (0.344, 0.233); grid snaps to (0.3, 0.2).
    fireEvent.pointerMove(handle, { clientX: 144, clientY: 133, pointerId: 1 });
    const call = onUpdate.mock.calls[0] as [string, { w: number; h: number }];
    expect(call[1].w).toBeCloseTo(0.3, 6);
    expect(call[1].h).toBeCloseTo(0.2, 6);
  });

  it("releases the resize pointer capture on pointer up", () => {
    const canvas = document.createElement("div");
    Object.defineProperty(canvas, "clientWidth", { value: 1000, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 1000, configurable: true });
    const canvasRef = { current: canvas } as React.RefObject<HTMLDivElement | null>;
    const released: number[] = [];
    const origHas = Element.prototype.hasPointerCapture;
    const origRelease = Element.prototype.releasePointerCapture;
    Element.prototype.hasPointerCapture = () => true;
    Element.prototype.releasePointerCapture = function (id: number) {
      released.push(id);
    };
    try {
      render(
        <AnnotationItem
          annotation={makeAnnotation()}
          selected
          canvasRef={canvasRef}
          onSelect={() => {}}
          onUpdate={() => {}}
          onRemove={vi.fn()}
          all={[]}
          onSelectMany={vi.fn()}
          onGuides={vi.fn()}
        />
      );
      const handle = screen.getByLabelText("editor.resizeAnnotation");
      fireEvent.pointerDown(handle, { clientX: 10, clientY: 10, pointerId: 5 });
      fireEvent.pointerUp(handle, { pointerId: 5 });
      // Both the body's and the handle's pointer-up release the capture
      // (pointerUp bubbles to the box; harmless no-op in the real DOM).
      expect(released).toEqual([5, 5]);
    } finally {
      Element.prototype.hasPointerCapture = origHas;
      Element.prototype.releasePointerCapture = origRelease;
    }
  });

  it("renders text boxes with auto height", () => {
    const canvas = document.createElement("div");
    Object.defineProperty(canvas, "clientWidth", { value: 1000, configurable: true });
    Object.defineProperty(canvas, "clientHeight", { value: 1000, configurable: true });
    const canvasRef = { current: canvas } as React.RefObject<HTMLDivElement | null>;
    render(
      <AnnotationItem
        annotation={makeAnnotation({ type: "text", text: "Hi" })}
        selected={false}
        canvasRef={canvasRef}
        onSelect={() => {}}
        onUpdate={() => {}}
        onRemove={vi.fn()}
        all={[]}
        onSelectMany={vi.fn()}
        onGuides={vi.fn()}
      />
    );
    const box = document.querySelector("div[style*='cursor: move']") as HTMLDivElement;
    expect(box.style.height).toBe("auto");
  });
});