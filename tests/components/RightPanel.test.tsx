// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { RightPanel } from "@/components/editor/RightPanel";
import { useEditorStore } from "@/lib/state/editorStore";
import { initialScene } from "@/lib/state/editorStore";

afterEach(() => {
  cleanup();
  useEditorStore.setState({ scene: { ...initialScene } });
});

describe("RightPanel", () => {
  it("renders tabs", () => {
    render(<RightPanel onShareTemplate={async () => {}} />);
    expect(screen.getByText("templates.title")).toBeInTheDocument();
    expect(screen.getByText("editor.layers")).toBeInTheDocument();
    expect(screen.getByText("editor.annotations")).toBeInTheDocument();
    expect(screen.getByText("projects.title")).toBeInTheDocument();
  });

  it("defaults to templates tab", () => {
    render(<RightPanel onShareTemplate={async () => {}} />);
    expect(screen.getByRole("tab", { name: /templates/i })).toHaveAttribute("aria-selected", "true");
  });

  it("switches tab on click", async () => {
    render(<RightPanel onShareTemplate={async () => {}} />);
    await userEvent.click(screen.getByText("templates.title"));
    expect(screen.getByRole("tab", { name: /templates/i })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: /layers/i })).toHaveAttribute("aria-selected", "false");
  });

  it("shows layer count badge", () => {    useEditorStore.setState({
      scene: {
        ...initialScene,
        layers: [
          { id: "l1" } as any,
          { id: "l2" } as any,
          { id: "l3" } as any
        ]
      }
    });
    render(<RightPanel onShareTemplate={async () => {}} />);
    const layersTab = screen.getByRole("tab", { name: /layers/i });
    expect(layersTab.querySelector(".tab-badge")).toHaveTextContent("3");
  });

  it("shows annotation count badge", () => {
    useEditorStore.setState({
      scene: {
        ...initialScene,
        annotations: [
          { id: "a1" } as any,
          { id: "a2" } as any
        ]
      }
    });
    render(<RightPanel onShareTemplate={async () => {}} />);
    const annoTab = screen.getByRole("tab", { name: /annotations/i });
    expect(annoTab.querySelector(".tab-badge")).toHaveTextContent("2");
  });

  it("hides badge when count is 0", () => {
    render(<RightPanel onShareTemplate={async () => {}} />);
    const annoTab = screen.getByRole("tab", { name: /annotations/i });
    expect(annoTab.querySelector(".tab-badge")).toBeNull();
  });

  it("wires tablist ARIA (controls/labelledby, roving tabindex)", () => {
    render(<RightPanel onShareTemplate={async () => {}} />);
    const templatesTab = screen.getByRole("tab", { name: /templates/i });
    expect(templatesTab).toHaveAttribute("aria-controls", "right-panel-content");
    expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", "right-tab-templates");
    // Only the active tab is in the tab sequence.
    expect(templatesTab).toHaveAttribute("tabindex", "0");
    expect(screen.getByRole("tab", { name: /layers/i })).toHaveAttribute("tabindex", "-1");
  });

  it("navigates tabs with arrow keys and moves focus", async () => {
    const user = userEvent.setup();
    render(<RightPanel onShareTemplate={async () => {}} />);
    const templatesTab = screen.getByRole("tab", { name: /templates/i });
    const layersTab = screen.getByRole("tab", { name: /layers/i });
    templatesTab.focus();
    await user.keyboard("{ArrowRight}");
    expect(layersTab).toHaveAttribute("aria-selected", "true");
    expect(layersTab).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(templatesTab).toHaveAttribute("aria-selected", "true");
    expect(templatesTab).toHaveFocus();
  });

  it("jumps to ends with Home/End", async () => {
    const user = userEvent.setup();
    render(<RightPanel onShareTemplate={async () => {}} />);
    const templatesTab = screen.getByRole("tab", { name: /templates/i });
    const projectsTab = screen.getByRole("tab", { name: /projects/i });
    const layersTab = screen.getByRole("tab", { name: /layers/i });
    layersTab.focus();
    await user.keyboard("{End}");
    expect(projectsTab).toHaveAttribute("aria-selected", "true");
    await user.keyboard("{Home}");
    expect(templatesTab).toHaveAttribute("aria-selected", "true");
  });

  it("names tabs explicitly so the compact icon mode stays accessible", () => {
    render(<RightPanel onShareTemplate={async () => {}} />);
    // Explicit names: the visual label hides on narrow panels, so the name
    // must not depend on it. The layers tab carries a count badge, which is
    // folded into the accessible name (see the next test).
    expect(screen.getByRole("tab", { name: "templates.title" })).toHaveAttribute("title", "templates.title");
    expect(screen.getByRole("tab", { name: "editor.layers 1" })).toHaveAttribute("title", "editor.layers");
    expect(screen.getByRole("tab", { name: "history.title" })).toHaveAttribute("title", "history.title");
  });

  it("folds the count badge into the accessible name", () => {
    useEditorStore.setState({
      scene: { ...initialScene, layers: [{ id: "l1" } as any] }
    });
    render(<RightPanel onShareTemplate={async () => {}} />);
    // Visible text inside the tab ("editor.layers1") must be part of its
    // accessible name — WCAG 2.5.3 / axe label-content-name-mismatch.
    const layersTab = screen.getByRole("tab", { name: "editor.layers 1" });
    expect(layersTab.querySelector(".tab-label")).toHaveAttribute("aria-hidden", "true");
    expect(layersTab).not.toHaveAttribute("aria-describedby");
    const badge = layersTab.querySelector(".tab-badge")!;
    expect(badge).not.toHaveAttribute("aria-hidden");
    expect(badge).toHaveTextContent("1");
  });

  it("keeps the bare label when there is no count", () => {
    render(<RightPanel onShareTemplate={async () => {}} />);
    expect(screen.getByRole("tab", { name: "history.title" })).not.toHaveAttribute("aria-describedby");
    expect(screen.getByRole("tab", { name: "editor.annotations" })).toBeInTheDocument();
  });
});
