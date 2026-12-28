// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProjectsPanel } from "@/components/editor/ProjectsPanel";
import { useProjectsStore } from "@/lib/state/projectsStore";
import { exportProjectToFile, importProjectFromFile } from "@/lib/state/projectFile";
import { exportProjectBundle, importProjectBundle, isBundleFile } from "@/lib/state/projectBundle";
import { exportTemplateToFile, importTemplateFromFile } from "@/lib/state/templateFile";

vi.mock("@/lib/state/projectFile", () => ({
  exportProjectToFile: vi.fn(),
  importProjectFromFile: vi.fn(),
}));
vi.mock("@/lib/state/projectBundle", () => ({
  exportProjectBundle: vi.fn(() => Promise.resolve()),
  importProjectBundle: vi.fn(),
  isBundleFile: vi.fn(() => false),
}));
vi.mock("@/lib/state/templateFile", () => ({
  exportTemplateToFile: vi.fn(),
  importTemplateFromFile: vi.fn(),
}));

const mockExport = vi.mocked(exportProjectToFile);
const mockImport = vi.mocked(importProjectFromFile);
const mockImportBundle = vi.mocked(importProjectBundle);
const mockIsBundle = vi.mocked(isBundleFile);
const mockExportBundle = vi.mocked(exportProjectBundle);
const mockExportTemplate = vi.mocked(exportTemplateToFile);
const mockImportTemplate = vi.mocked(importTemplateFromFile);

function project(id: string, name: string, updatedAt = Date.now()) {
  return { id, name, scene: null as any, updatedAt };
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  useProjectsStore.setState({ projects: [], activeProjectId: null, hydrated: true });
});

describe("ProjectsPanel", () => {
  it("renders new and import buttons", () => {
    render(<ProjectsPanel />);
    expect(screen.getByText("projects.newProjectBtn")).toBeInTheDocument();
    expect(screen.getByText("projects.import")).toBeInTheDocument();
  });

  it("shows autosave note", () => {
    render(<ProjectsPanel />);
    expect(screen.getByText("projects.autosaveNote")).toBeInTheDocument();
  });

  it("creates a new project on click", async () => {
    render(<ProjectsPanel />);
    await userEvent.click(screen.getByText("projects.newProjectBtn"));
    expect(useProjectsStore.getState().projects.length).toBe(1);
  });

  it("lists existing projects", () => {
    useProjectsStore.setState({
      projects: [
        { id: "p1", name: "My Project", scene: null as any, updatedAt: Date.now() },
        { id: "p2", name: "Other Project", scene: null as any, updatedAt: Date.now() },
      ],
      activeProjectId: "p1",
    });
    render(<ProjectsPanel />);
    expect(screen.getByText("My Project")).toBeInTheDocument();
    expect(screen.getByText("Other Project")).toBeInTheDocument();
  });

  it("switches project on click", async () => {
    useProjectsStore.setState({
      projects: [
        { id: "p1", name: "One", scene: null as any, updatedAt: Date.now() },
        { id: "p2", name: "Two", scene: null as any, updatedAt: Date.now() },
      ],
      activeProjectId: "p1",
    });
    render(<ProjectsPanel />);
    await userEvent.click(screen.getByText("Two"));
    expect(useProjectsStore.getState().activeProjectId).toBe("p2");
  });

  it("switches project on Enter key", async () => {
    useProjectsStore.setState({
      projects: [
        { id: "p1", name: "One", scene: null as any, updatedAt: Date.now() },
        { id: "p2", name: "Two", scene: null as any, updatedAt: Date.now() },
      ],
      activeProjectId: "p1",
    });
    render(<ProjectsPanel />);
    const items = document.querySelectorAll(".project-item");
    const switchBtn = items[1]!.querySelector('[role="button"]') as HTMLElement;
    switchBtn.focus();
    await userEvent.keyboard("{Enter}");
    expect(useProjectsStore.getState().activeProjectId).toBe("p2");
  });

  it("shows active project with is-active class", () => {
    useProjectsStore.setState({
      projects: [
        { id: "p1", name: "Active Project", scene: null as any, updatedAt: Date.now() },
      ],
      activeProjectId: "p1",
    });
    render(<ProjectsPanel />);
    const items = document.querySelectorAll(".project-item");
    expect(items[0]!.className).toContain("is-active");
  });

  it("soft-deletes project via the row menu", async () => {
    useProjectsStore.setState({
      projects: [
        { id: "p1", name: "Project 1", scene: null as any, updatedAt: Date.now() },
        { id: "p2", name: "Project 2", scene: null as any, updatedAt: Date.now() },
      ],
      activeProjectId: "p1",
    });
    render(<ProjectsPanel />);
    const projectItems = document.querySelectorAll(".project-item");
    const firstItem = projectItems[0]!;
    await userEvent.click(firstItem.querySelector('[aria-haspopup="menu"]') as HTMLElement);
    await userEvent.click(screen.getByRole("menuitem", { name: "projects.deleteLabel" }));
    // Soft delete: project stays in store but gets deletedAt timestamp
    expect(useProjectsStore.getState().projects.length).toBe(2);
    expect(useProjectsStore.getState().projects[0]!.deletedAt).toBeDefined();
  });

  it("disables delete in the row menu when only one project remains", async () => {
    useProjectsStore.setState({ projects: [project("p1", "Solo")], activeProjectId: "p1" });
    render(<ProjectsPanel />);
    await userEvent.click(document.querySelector('.project-item [aria-haspopup="menu"]') as HTMLElement);
    expect(screen.getByRole("menuitem", { name: "projects.deleteLabel" })).toBeDisabled();
  });

  it("keeps only rename and menu buttons in the row so the name has room", () => {
    useProjectsStore.setState({ projects: [project("p1", "Solo")], activeProjectId: "p1" });
    render(<ProjectsPanel />);
    const item = document.querySelector(".project-item")!;
    expect(item.querySelectorAll(".btn-icon").length).toBe(2);
  });

  it("offers duplicate, export, bundle and delete in the row menu", async () => {
    useProjectsStore.setState({ projects: [project("p1", "Solo")], activeProjectId: "p1" });
    render(<ProjectsPanel />);
    await userEvent.click(document.querySelector('.project-item [aria-haspopup="menu"]') as HTMLElement);
    for (const name of ["projects.duplicateLabel", "projects.exportLabel", "projects.bundleExportLabel", "projects.deleteLabel"]) {
      expect(screen.getByRole("menuitem", { name })).toBeInTheDocument();
    }
  });

  it("renames a project via the inline editor and Enter", async () => {
    useProjectsStore.setState({ projects: [project("p1", "Old Name")], activeProjectId: "p1" });
    render(<ProjectsPanel />);
    await userEvent.click(screen.getByLabelText("projects.renameLabel"));
    const input = document.querySelector(".project-rename") as HTMLInputElement;
    expect(input).toHaveValue("Old Name");
    await userEvent.clear(input);
    await userEvent.type(input, "New Name");
    await userEvent.keyboard("{Enter}");
    expect(useProjectsStore.getState().projects[0]!.name).toBe("New Name");
  });

  it("cancels renaming on Escape without saving", async () => {
    useProjectsStore.setState({ projects: [project("p1", "Keep Me")], activeProjectId: "p1" });
    render(<ProjectsPanel />);
    await userEvent.click(screen.getByLabelText("projects.renameLabel"));
    const input = document.querySelector(".project-rename") as HTMLInputElement;
    await userEvent.clear(input);
    await userEvent.type(input, "Changed");
    await userEvent.keyboard("{Escape}");
    expect(document.querySelector(".project-rename")).toBeNull();
    expect(useProjectsStore.getState().projects[0]!.name).toBe("Keep Me");
  });

  it("duplicates a project via the row menu", async () => {
    useProjectsStore.setState({ projects: [project("p1", "Source")], activeProjectId: "p1" });
    render(<ProjectsPanel />);
    await userEvent.click(document.querySelector('.project-item [aria-haspopup="menu"]') as HTMLElement);
    await userEvent.click(screen.getByRole("menuitem", { name: "projects.duplicateLabel" }));
    expect(useProjectsStore.getState().projects.length).toBe(2);
  });

  it("exports a project to a file via the row menu", async () => {
    const p = project("p1", "Export Me");
    useProjectsStore.setState({ projects: [p], activeProjectId: "p1" });
    render(<ProjectsPanel />);
    await userEvent.click(document.querySelector('.project-item [aria-haspopup="menu"]') as HTMLElement);
    await userEvent.click(screen.getByRole("menuitem", { name: "projects.exportLabel" }));
    expect(mockExport).toHaveBeenCalledWith(p);
  });

  it("imports a valid project file", async () => {
    mockImport.mockResolvedValue(project("imp1", "Imported"));
    useProjectsStore.setState({ projects: [project("p1", "Existing")], activeProjectId: "p1" });
    render(<ProjectsPanel />);
    const input = document.querySelector('input[accept="application/json,.json,.zip,application/zip,.mocksy.zip"]') as HTMLInputElement;
    await userEvent.upload(input, new File(["{}"], "proj.json", { type: "application/json" }));
    await waitFor(() => expect(useProjectsStore.getState().projects.some((p) => p.name === "Imported")).toBe(true));
    expect(mockImport).toHaveBeenCalledTimes(1);
  });

  it("shows an error when importing an invalid project file", async () => {
    mockImport.mockRejectedValue(new Error("bad file"));
    render(<ProjectsPanel />);
    const input = document.querySelector('input[accept="application/json,.json,.zip,application/zip,.mocksy.zip"]') as HTMLInputElement;
    await userEvent.upload(input, new File(["nope"], "bad.json", { type: "application/json" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("projects.importError");
  });

  it("shows 'just now' for a recent update", () => {
    useProjectsStore.setState({ projects: [project("p1", "Recent")], activeProjectId: null });
    render(<ProjectsPanel />);
    expect(screen.getByText("projects.justNow")).toBeInTheDocument();
  });

  it("shows minutes ago for updates under an hour", () => {
    useProjectsStore.setState({ projects: [project("p1", "Old", Date.now() - 5 * 60000)], activeProjectId: null });
    render(<ProjectsPanel />);
    expect(screen.getByText("projects.minAgo")).toBeInTheDocument();
  });

  it("shows hours ago for updates under a day", () => {
    useProjectsStore.setState({ projects: [project("p1", "Old", Date.now() - 2 * 3600000)], activeProjectId: null });
    render(<ProjectsPanel />);
    expect(screen.getByText("projects.hourAgo")).toBeInTheDocument();
  });

  it("shows days ago for older updates", () => {
    useProjectsStore.setState({ projects: [project("p1", "Old", Date.now() - 3 * 86400000)], activeProjectId: null });
    render(<ProjectsPanel />);
    expect(screen.getByText("projects.dayAgo")).toBeInTheDocument();
  });

  it("shows, restores and empties trashed projects", async () => {
    useProjectsStore.setState({
      projects: [
        project("p1", "Alive"),
        { ...project("p2", "Trashed"), deletedAt: Date.now() },
      ],
      activeProjectId: "p1",
    });
    render(<ProjectsPanel />);
    expect(screen.queryByText("Trashed")).not.toBeInTheDocument();
    await userEvent.click(screen.getByText("projects.showTrash"));
    expect(screen.getByText("Trashed")).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText("projects.restoreLabel"));
    expect(useProjectsStore.getState().projects[1]!.deletedAt).toBeUndefined();
  });

  describe("extras", () => {
    afterEach(() => {
      mockIsBundle.mockReturnValue(false);
    });

    it("shows the empty state when there are no projects", () => {
      useProjectsStore.setState({ projects: [], activeProjectId: null, hydrated: true });
      render(<ProjectsPanel />);
      expect(screen.getByText("projects.noProjects")).toBeInTheDocument();
    });

    it("shows skeletons while the store has not hydrated", () => {
      useProjectsStore.setState({ hydrated: false });
      render(<ProjectsPanel />);
      const busy = screen.getByLabelText("editor.loadingMedia");
      expect(busy).toHaveAttribute("aria-busy", "true");
      expect(busy.querySelectorAll(".skeleton")).toHaveLength(3);
    });

    it("shows the switch confirmation when the editor has undo history", async () => {
      useProjectsStore.setState({
        projects: [project("p1", "One"), project("p2", "Two")],
        activeProjectId: "p1",
      });
      // The real store starts with an empty past; give it undo history.
      const { useEditorStore } = await import("@/lib/state/editorStore");
      useEditorStore.setState({
        scene: useEditorStore.getState().scene,
        past: [useEditorStore.getState().scene],
      });
      render(<ProjectsPanel />);
      await userEvent.click(screen.getByText("Two"));
      expect(screen.getByText("projects.switchConfirmTitle")).toBeInTheDocument();
      // Cancel keeps the active project.
      await userEvent.click(screen.getByText("projects.switchConfirmCancel"));
      expect(useProjectsStore.getState().activeProjectId).toBe("p1");
      // Escape also closes the dialog.
      await userEvent.click(screen.getByText("Two"));
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByText("projects.switchConfirmTitle")).not.toBeInTheDocument();
      // Discard switches.
      await userEvent.click(screen.getByText("Two"));
      await userEvent.click(screen.getByText("projects.switchConfirmDiscard"));
      expect(useProjectsStore.getState().activeProjectId).toBe("p2");
      useEditorStore.setState({ past: [] });
    });

    it("switches immediately when there is no undo history", async () => {
      useProjectsStore.setState({
        projects: [project("p1", "One"), project("p2", "Two")],
        activeProjectId: "p1",
      });
      render(<ProjectsPanel />);
      await userEvent.click(screen.getByText("Two"));
      expect(screen.queryByText("projects.switchConfirmTitle")).not.toBeInTheDocument();
      expect(useProjectsStore.getState().activeProjectId).toBe("p2");
    });

    it("does nothing when clicking the already-active project", async () => {
      useProjectsStore.setState({ projects: [project("p1", "Solo")], activeProjectId: "p1" });
      render(<ProjectsPanel />);
      await userEvent.click(screen.getByText("Solo"));
      expect(useProjectsStore.getState().activeProjectId).toBe("p1");
    });

    it("imports a .mocksy.zip bundle through the bundle path", async () => {
      mockIsBundle.mockReturnValue(true);
      mockImportBundle.mockResolvedValue(project("b1", "FromBundle"));
      render(<ProjectsPanel />);
      const input = document.querySelector('input[accept="application/json,.json,.zip,application/zip,.mocksy.zip"]') as HTMLInputElement;
      await userEvent.upload(input, new File(["PK"], "proj.mocksy.zip", { type: "application/zip" }));
      await waitFor(() => expect(useProjectsStore.getState().projects.some((p) => p.name === "FromBundle")).toBe(true));
      expect(mockImportBundle).toHaveBeenCalledTimes(1);
    });

    it("shows an error when the bundle import fails", async () => {
      mockIsBundle.mockReturnValue(true);
      mockImportBundle.mockRejectedValue(new Error("bad zip"));
      render(<ProjectsPanel />);
      const input = document.querySelector('input[accept="application/json,.json,.zip,application/zip,.mocksy.zip"]') as HTMLInputElement;
      await userEvent.upload(input, new File(["PK"], "bad.mocksy.zip", { type: "application/zip" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("projects.importError");
    });

    it("exports the active project as a bundle and shows an error on failure", async () => {
      const p = project("p1", "Bundled");
      useProjectsStore.setState({ projects: [p], activeProjectId: "p1" });
      render(<ProjectsPanel />);
      await userEvent.click(document.querySelector('.project-item [aria-haspopup="menu"]') as HTMLElement);
      await userEvent.click(screen.getByRole("menuitem", { name: "projects.bundleExportLabel" }));
      await waitFor(() => expect(mockExportBundle).toHaveBeenCalledWith(p));
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();

      mockExportBundle.mockRejectedValueOnce(new Error("no space"));
      await userEvent.click(document.querySelector('.project-item [aria-haspopup="menu"]') as HTMLElement);
      await userEvent.click(screen.getByRole("menuitem", { name: "projects.bundleExportLabel" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("projects.bundleError");
    });

    it("exports the scene as a template named after the active project", async () => {
      useProjectsStore.setState({ projects: [project("p1", "MyBrand")], activeProjectId: "p1" });
      render(<ProjectsPanel />);
      await userEvent.click(screen.getByText("projects.templateExportBtn"));
      expect(mockExportTemplate).toHaveBeenCalledWith(expect.anything(), "MyBrand");
    });

    it("falls back to a generic template name without an active project", async () => {
      useProjectsStore.setState({ projects: [], activeProjectId: null });
      render(<ProjectsPanel />);
      await userEvent.click(screen.getByText("projects.templateExportBtn"));
      expect(mockExportTemplate).toHaveBeenCalledWith(expect.anything(), "mocksy-template");
    });

    it("imports a template file into the editor scene", async () => {
      const { useEditorStore } = await import("@/lib/state/editorStore");
      const scene = { ...useEditorStore.getState().scene, stylePreset: "glass" as const };
      mockImportTemplate.mockResolvedValue(scene as never);
      render(<ProjectsPanel />);
      const input = document.querySelector('input[accept="application/json,.json,.mocksy.json"]') as HTMLInputElement;
      await userEvent.upload(input, new File(["{}"], "tpl.mocksy.json", { type: "application/json" }));
      await waitFor(() => expect(useEditorStore.getState().scene.stylePreset).toBe("glass"));
    });

    it("shows an error when the template import fails", async () => {
      mockImportTemplate.mockRejectedValue(new Error("bad template"));
      render(<ProjectsPanel />);
      const input = document.querySelector('input[accept="application/json,.json,.mocksy.json"]') as HTMLInputElement;
      await userEvent.upload(input, new File(["nope"], "bad.json", { type: "application/json" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("projects.templateError");
    });
  });
});
