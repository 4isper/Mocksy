// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { act, useEffect } from "react";
import { useEditorExport, type EditorExportApi } from "@/lib/hooks/useEditorExport";
import { initialScene } from "@/lib/state/editorStore";
import type { EditorScene, ExportSize } from "@/lib/types/editor";

const mockImage = vi.hoisted(() => ({
  exportImage: vi.fn(),
  copyPngToClipboard: vi.fn<(
    scene: EditorScene,
    containerId: string,
    onError?: (m: string) => void,
    onStatus?: (m: string) => void
  ) => Promise<void>>(),
  copyJpegToClipboard: vi.fn<(s: EditorScene, id: string, onError?: (m: string) => void, onStatus?: (m: string) => void) => Promise<void>>(),
  copyWebpToClipboard: vi.fn<(s: EditorScene, id: string, onError?: (m: string) => void, onStatus?: (m: string) => void) => Promise<void>>(),
  exportWebp: vi.fn(),
  exportJpeg: vi.fn(),
  exportAvif: vi.fn(),
}));
const mockSvg = vi.hoisted(() => ({ exportSvg: vi.fn(() => Promise.resolve()), copySvgToClipboard: vi.fn(() => Promise.resolve()) }));
const mockHtml = vi.hoisted(() => ({ exportHtml: vi.fn(() => Promise.resolve()), copyHtmlToClipboard: vi.fn(() => Promise.resolve()) }));
const mockPdf = vi.hoisted(() => ({ exportPdf: vi.fn() }));
const mockBatch = vi.hoisted(() => ({
  exportBatchZip: vi.fn(),
  exportVideoBatchZip: vi.fn(),
}));
const mockVideo = vi.hoisted(() => ({
  exportVideo: vi.fn(),
  exportWebm: vi.fn(),
  exportWebpAnim: vi.fn(),
  exportGif: vi.fn(),
}));
const mockShare = vi.hoisted(() => {
  class ShareUrlTooLarge extends Error {}
  return { sceneToShareUrl: vi.fn(), sceneToTemplateUrl: vi.fn(), ShareUrlTooLarge };
});

vi.mock("@/lib/export/exportImage", () => mockImage);
vi.mock("@/lib/export/exportSvg", () => mockSvg);
vi.mock("@/lib/export/exportHtml", () => mockHtml);
vi.mock("@/lib/export/exportPdf", () => mockPdf);
vi.mock("@/lib/export/exportBatch", () => mockBatch);
vi.mock("@/lib/export/exportVideo", () => mockVideo);
vi.mock("@/lib/state/shareState", () => mockShare);

let api: EditorExportApi;
let closeDialog: () => void;

function Harness({ scene, scale, size }: { scene: EditorScene; scale: number; size: ExportSize | null }) {
  const result = useEditorExport(scene, scale, size, closeDialog, scene.activeLayerId);
  useEffect(() => {
    api = result;
  }, [result]);
  return <div />;
}

function renderHook(scene = initialScene, scale = 2, size: ExportSize | null = null) {
  closeDialog = vi.fn();
  render(<Harness scene={scene} scale={scale} size={size} />);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("useEditorExport", () => {
  it("exports PNG via exportImage with scale and custom size", async () => {
    const size = { width: 1000, height: 800 };
    renderHook(initialScene, 4, size);
    await act(async () => {
      api.handleExportPng();
    });
    expect(mockImage.exportImage).toHaveBeenCalledWith(initialScene, "preview-canvas", "mocksy-export", expect.any(Function), 4, size, initialScene.activeLayerId);
  });

  it("copies PNG to clipboard and surfaces the transient copy status", async () => {
    mockImage.copyPngToClipboard.mockImplementation(
      async (_s: EditorScene, _id: string, _onError?: (m: string) => void, onStatus?: (m: string) => void) => {
        onStatus?.("Copied PNG to clipboard");
      }
    );
    renderHook();
    await act(async () => {
      await api.handleCopyPng();
    });
    expect(mockImage.copyPngToClipboard).toHaveBeenCalledTimes(1);
    expect(api.copyStatus).toBe("Copied PNG to clipboard");
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(api.copyStatus).toBeNull();
  });

  it("exports WebP and closes the dialog via handleExport", async () => {
    renderHook();
    await act(async () => {
      api.handleExport("webp");
    });
    expect(mockImage.exportWebp).toHaveBeenCalledTimes(1);
    expect(closeDialog).toHaveBeenCalledTimes(1);
  });

  it("closes the dialog on video export too (progress lives in the toolbar)", async () => {
    renderHook();
    await act(async () => {
      api.handleExport("mp4");
    });
    expect(mockVideo.exportVideo).toHaveBeenCalledTimes(1);
    expect(closeDialog).toHaveBeenCalledTimes(1);
  });

  it("exports SVG via the lazy module", async () => {
    renderHook();
    await act(async () => {
      await api.handleExportSvg();
    });
    expect(mockSvg.exportSvg).toHaveBeenCalledWith(initialScene, "preview-canvas", "mocksy-export", expect.any(Function), initialScene.activeLayerId);
  });

  it("exports HTML via the lazy module", async () => {
    renderHook();
    await act(async () => {
      await api.handleExportHtml();
    });
    expect(mockHtml.exportHtml).toHaveBeenCalledTimes(1);
  });

  it("exports MP4 and shows video status until cleared", async () => {
    renderHook();
    await act(async () => {
      await api.handleExportMp4();
    });
    expect(mockVideo.exportVideo).toHaveBeenCalledTimes(1);
    expect(api.isExporting).toBe(true);
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(api.videoExportStatus).toBeNull();
    expect(api.isExporting).toBe(false);
  });

  it("exports WebM, animated WebP and GIF", async () => {
    renderHook();
    await act(async () => {
      await api.handleExportWebm();
    });
    expect(mockVideo.exportWebm).toHaveBeenCalledTimes(1);
    await act(async () => {
      await api.handleExportWebpAnim();
    });
    expect(mockVideo.exportWebpAnim).toHaveBeenCalledTimes(1);
    await act(async () => {
      await api.handleExportGif();
    });
    expect(mockVideo.exportGif).toHaveBeenCalledTimes(1);
    expect(api.gifExportStatus).not.toBeNull();
  });

  it("closes the dialog when copying from the dialog", async () => {
    renderHook();
    await act(async () => {
      await api.handleCopyFromDialog();
    });
    expect(closeDialog).toHaveBeenCalledTimes(1);
    expect(mockImage.copyPngToClipboard).toHaveBeenCalledTimes(1);
  });

  it("copies the share URL to the clipboard", async () => {
    mockShare.sceneToShareUrl.mockReturnValue("https://mocksy.test/s/abc");
    const writeText = vi.fn();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderHook();
    await act(async () => {
      await api.copyShareUrl();
    });
    expect(writeText).toHaveBeenCalledWith("https://mocksy.test/s/abc");
    expect(api.exportError).toBeNull();
  });

  it("reports an error when the share URL is too large", async () => {
    mockShare.sceneToShareUrl.mockImplementation(() => {
      throw new mockShare.ShareUrlTooLarge("too big");
    });
    renderHook();
    await act(async () => {
      await api.copyShareUrl();
    });
    expect(api.exportError).toBe("errors.shareUrlTooLarge");
  });

  it("reports a generic share-url error when the clipboard write fails", async () => {
    mockShare.sceneToShareUrl.mockReturnValue("https://mocksy.test/s/abc");
    const writeText = vi.fn().mockRejectedValue(new Error("clipboard denied"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderHook();
    await act(async () => {
      await api.copyShareUrl();
    });
    expect(api.exportError).toBe("clipboard denied");
    act(() => {
      vi.advanceTimersByTime(15000);
    });
    expect(api.exportError).toBeNull();
  });

  it("copies the template url, shows the status and opens the QR dialog", async () => {
    mockShare.sceneToTemplateUrl.mockReturnValue("https://mocksy.test/t/def");
    const writeText = vi.fn();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    renderHook();
    await act(async () => {
      await api.copyTemplateUrl();
    });
    expect(writeText).toHaveBeenCalledWith("https://mocksy.test/t/def");
    expect(api.copyStatus).toBe("editor.templateLinkCopied");
    expect(api.shareQrUrl).toBe("https://mocksy.test/t/def");
    act(() => {
      api.closeShareQr();
    });
    expect(api.shareQrUrl).toBeNull();
  });

  it("reports a too-large template url", async () => {
    mockShare.sceneToTemplateUrl.mockImplementation(() => {
      throw new mockShare.ShareUrlTooLarge("too big");
    });
    renderHook();
    await act(async () => {
      await api.copyTemplateUrl();
    });
    expect(api.exportError).toBe("errors.shareUrlTooLarge");
  });

  it("falls back to a generic message for non-Error template failures", async () => {
    mockShare.sceneToTemplateUrl.mockImplementation(() => {
      throw "not an error";
    });
    renderHook();
    await act(async () => {
      await api.copyTemplateUrl();
    });
    expect(api.exportError).toBe("export.shareLinkFailed");
  });

  it("sets the exported status after successful image exports", async () => {
    mockImage.exportImage.mockResolvedValue(true);
    mockImage.exportJpeg.mockResolvedValue(true);
    mockImage.exportAvif.mockResolvedValue(true);
    renderHook();
    await act(async () => {
      api.handleExportPng();
    });
    expect(api.copyStatus).toBe("editor.exported");
    await act(async () => {
      api.handleExportJpeg();
    });
    expect(mockImage.exportJpeg).toHaveBeenCalledTimes(1);
    await act(async () => {
      api.handleExportAvif();
    });
    expect(mockImage.exportAvif).toHaveBeenCalledTimes(1);
  });

  it("copies JPEG and WebP to the clipboard through the dedicated handlers", async () => {
    renderHook();
    await act(async () => {
      await api.handleCopyJpeg();
    });
    expect(mockImage.copyJpegToClipboard).toHaveBeenCalledTimes(1);
    await act(async () => {
      await api.handleCopyWebp();
    });
    expect(mockImage.copyWebpToClipboard).toHaveBeenCalledTimes(1);
  });

  it("copies SVG and HTML to the clipboard via the lazy modules", async () => {
    renderHook();
    await act(async () => {
      await api.handleCopySvg();
    });
    expect(mockSvg.copySvgToClipboard).toHaveBeenCalledTimes(1);
    await act(async () => {
      await api.handleCopyHtml();
    });
    expect(mockHtml.copyHtmlToClipboard).toHaveBeenCalledTimes(1);
    expect(api.exportError).toBeNull();
  });

  it("reports SVG and HTML copy failures", async () => {
    renderHook();
    mockSvg.copySvgToClipboard.mockRejectedValueOnce(new Error("svg denied"));
    await act(async () => {
      await api.handleCopySvg();
    });
    expect(api.exportError).toBe("svg denied");
    mockHtml.copyHtmlToClipboard.mockRejectedValueOnce(new Error("html denied"));
    await act(async () => {
      await api.handleCopyHtml();
    });
    expect(api.exportError).toBe("html denied");
  });

  it("surfaces SVG and HTML export failures as errors", async () => {
    renderHook();
    mockSvg.exportSvg.mockRejectedValueOnce(new Error("svg boom"));
    await act(async () => {
      await api.handleExportSvg();
    });
    expect(api.exportError).toBe("svg boom");
    mockHtml.exportHtml.mockRejectedValueOnce(new Error("html boom"));
    await act(async () => {
      await api.handleExportHtml();
    });
    expect(api.exportError).toBe("html boom");
  });

  it("exports PDF with a raster warning that auto-dismisses", async () => {
    mockPdf.exportPdf.mockImplementation(
      async (...args: unknown[]) => {
        const onWarning = args[7] as ((key: string) => void) | undefined;
        onWarning?.("export.pdfRasterFallback");
        return true;
      }
    );
    renderHook();
    await act(async () => {
      api.handleExportPdf();
    });
    expect(mockPdf.exportPdf).toHaveBeenCalledTimes(1);
    expect(api.exportWarning).toBe("export.pdfRasterFallback");
    expect(api.copyStatus).toBe("editor.exported");
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(api.exportWarning).toBeNull();
  });

  it("routes every remaining format through handleExport", async () => {
    renderHook();
    await act(async () => {
      api.handleExport("jpeg");
    });
    await act(async () => {
      await api.handleExport("svg");
    });
    await act(async () => {
      await api.handleExport("html");
    });
    await act(async () => {
      api.handleExport("pdf");
    });
    await act(async () => {
      await api.handleExport("zip");
    });
    await act(async () => {
      await api.handleExport("gif");
    });
    await act(async () => {
      await api.handleExport("webpAnim");
    });
    await act(async () => {
      await api.handleExport("zipVideo");
    });
    expect(mockImage.exportJpeg).toHaveBeenCalledTimes(1);
    expect(mockSvg.exportSvg).toHaveBeenCalledTimes(1);
    expect(mockHtml.exportHtml).toHaveBeenCalledTimes(1);
    expect(mockPdf.exportPdf).toHaveBeenCalledTimes(1);
    expect(mockBatch.exportBatchZip).toHaveBeenCalledTimes(1);
    expect(mockVideo.exportGif).toHaveBeenCalledTimes(1);
    expect(mockVideo.exportWebpAnim).toHaveBeenCalledTimes(1);
    expect(mockBatch.exportVideoBatchZip).toHaveBeenCalledTimes(1);
    expect(closeDialog).toHaveBeenCalledTimes(8);
  });

  it("shows zip progress, the exported status and clears them", async () => {
    mockBatch.exportBatchZip.mockImplementation(
      async (...args: unknown[]) => {
        const onProgress = args[6] as ((current: number, total: number) => void) | undefined;
        onProgress?.(1, 4);
        onProgress?.(4, 4);
      }
    );
    renderHook();
    await act(async () => {
      await api.handleExportZip();
    });
    expect(api.videoExportProgress).toBe(100);
    expect(api.copyStatus).toBe("editor.exported");
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(api.videoExportStatus).toBeNull();
    expect(api.videoExportProgress).toBe(0);
  });

  it("swallows aborted zip exports without an error", async () => {
    mockBatch.exportBatchZip.mockRejectedValueOnce(new DOMException("aborted", "AbortError"));
    renderHook();
    await act(async () => {
      await api.handleExportZip();
    });
    expect(api.exportError).toBeNull();
  });

  it("reports non-abort zip failures", async () => {
    mockBatch.exportBatchZip.mockRejectedValueOnce(new Error("zip boom"));
    renderHook();
    await act(async () => {
      await api.handleExportZip();
    });
    expect(api.exportError).toBe("zip boom");
  });

  it("shows zip-video progress via the generic video status", async () => {
    mockBatch.exportVideoBatchZip.mockImplementation(
      async (...args: unknown[]) => {
        const onProgress = args[6] as ((current: number, total: number) => void) | undefined;
        onProgress?.(2, 4);
      }
    );
    renderHook();
    await act(async () => {
      await api.handleExportZipVideo();
    });
    expect(api.videoExportStatus).toBe("export.exportingZip");
    expect(api.videoExportProgress).toBe(50);
  });

  it("routes png/webp/avif/mp4 through handleExport too", async () => {
    mockImage.exportImage.mockResolvedValue(true);
    mockImage.exportWebp.mockResolvedValue(true);
    mockImage.exportAvif.mockResolvedValue(true);
    renderHook();
    await act(async () => {
      api.handleExport("png");
    });
    await act(async () => {
      api.handleExport("webp");
    });
    await act(async () => {
      api.handleExport("avif");
    });
    await act(async () => {
      await api.handleExport("mp4");
    });
    await act(async () => {
      await api.handleExport("webm");
    });
    expect(mockImage.exportImage).toHaveBeenCalledTimes(1);
    expect(mockImage.exportWebp).toHaveBeenCalledTimes(1);
    expect(mockImage.exportAvif).toHaveBeenCalledTimes(1);
    expect(mockVideo.exportVideo).toHaveBeenCalledTimes(1);
    expect(mockVideo.exportWebm).toHaveBeenCalledTimes(1);
  });

  it("aborts the running export signal on cancelExport", async () => {
    const signals: AbortSignal[] = [];
    mockVideo.exportVideo.mockImplementationOnce(
      (...args: unknown[]) => {
        signals.push(args[7] as AbortSignal);
        return new Promise<void>(() => {});
      }
    );
    renderHook();
    await act(async () => {
      void api.handleExportMp4();
    });
    expect(signals).toHaveLength(1);
    expect(api.isExporting).toBe(true);
    act(() => {
      api.cancelExport();
    });
    expect(signals[0]!.aborted).toBe(true);
    expect(api.isExporting).toBe(false);
    expect(api.exportError).toBeNull();
  });

  it("aborts the previous export when a second one starts", async () => {
    const signals: AbortSignal[] = [];
    let releaseFirst: (() => void) | undefined;
    mockVideo.exportVideo.mockImplementationOnce(
      (...args: unknown[]) => {
        signals.push(args[7] as AbortSignal);
        return new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      }
    );
    mockVideo.exportWebm.mockImplementationOnce(
      (...args: unknown[]) => {
        signals.push(args[7] as AbortSignal);
        return Promise.resolve();
      }
    );
    renderHook();
    await act(async () => {
      void api.handleExportMp4();
    });
    await act(async () => {
      await api.handleExportWebm();
    });
    expect(signals).toHaveLength(2);
    expect(signals[0]!.aborted).toBe(true);
    expect(signals[1]!.aborted).toBe(false);
    releaseFirst?.();
  });

  it("clears the gif status after the delay", async () => {
    renderHook();
    await act(async () => {
      await api.handleExportGif();
    });
    expect(api.gifExportStatus).toBe("export.exportingGif");
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(api.gifExportStatus).toBeNull();
    expect(api.gifExportProgress).toBe(0);
  });
});
