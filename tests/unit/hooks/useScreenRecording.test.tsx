// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, act } from "@testing-library/react";
import { useEffect } from "react";
import { useScreenRecording, loadRecordedClip } from "@/lib/hooks/useScreenRecording";
import { useEditorStore } from "@/lib/state/editorStore";

const mockRecorder = vi.hoisted(() => ({
  isScreenRecordingActive: vi.fn(),
  isScreenRecordingSupported: vi.fn(),
  startScreenRecording: vi.fn(),
  stopScreenRecording: vi.fn(),
  cancelScreenRecording: vi.fn(),
  onScreenRecordingChange: vi.fn()
}));

vi.mock("@/lib/media/screenRecording", () => mockRecorder);
vi.mock("@/lib/media/loadFile", () => ({ loadMediaFromFile: vi.fn() }));

import { loadMediaFromFile } from "@/lib/media/loadFile";

let api: ReturnType<typeof useScreenRecording>;

function Harness() {
  const result = useScreenRecording();
  useEffect(() => {
    api = result;
  });
  return <div />;
}

beforeEach(() => {
  vi.clearAllMocks();
  mockRecorder.isScreenRecordingActive.mockReturnValue(false);
  mockRecorder.isScreenRecordingSupported.mockReturnValue(true);
  mockRecorder.startScreenRecording.mockImplementation(() => Promise.resolve());
  mockRecorder.onScreenRecordingChange.mockImplementation(() => () => {});
  useEditorStore.setState({
    scene: useEditorStore.getState().scene,
    mediaUploadError: null,
    scenePalette: null
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("loadRecordedClip", () => {
  it("returns early when the blob is null (permission denied)", async () => {
    await loadRecordedClip(null);
    expect(loadMediaFromFile).not.toHaveBeenCalled();
  });

  it("loads the clip into the active layer with a webm name", async () => {
    const st = useEditorStore.getState();
    st.addLayer("data:image/png;base64,AAA", "image", "anchor");
    const targetLayerId = useEditorStore.getState().activeLayerId;
    vi.mocked(loadMediaFromFile).mockResolvedValueOnce({
      url: "data:video/webm;base64,BBB",
      mediaType: "video" as const,
      mediaName: "clip.webm"
    });
    await loadRecordedClip(new Blob(["x"], { type: "video/webm" }));
    const file = vi.mocked(loadMediaFromFile).mock.calls[0]![0] as File;
    expect(file.name).toBe("Screen recording.webm");
    expect(useEditorStore.getState().mediaUploadError).toBeNull();
    const active = useEditorStore.getState().activeLayerId;
    expect(active).toBe(targetLayerId);
    const layer = useEditorStore.getState().scene.layers.find((l) => l.id === active);
    expect(layer?.mediaType).toBe("video");
  });

  it("names the file .mp4 when the recorder produced mp4 bytes (Safari)", async () => {
    useEditorStore.getState().addLayer("data:image/png;base64,AAA", "image", "anchor");
    vi.mocked(loadMediaFromFile).mockClear();
    vi.mocked(loadMediaFromFile).mockResolvedValueOnce({
      url: "data:video/mp4;base64,CCC",
      mediaType: "video" as const,
      mediaName: "clip.mp4"
    });
    await loadRecordedClip(new Blob(["x"], { type: "video/mp4" }));
    const file = vi.mocked(loadMediaFromFile).mock.calls[0]![0] as File;
    expect(file.name).toBe("Screen recording.mp4");
    expect(file.type).toBe("video/mp4");
  });

  it("keeps a webm fallback name for unknown blob types", async () => {
    useEditorStore.getState().addLayer("data:image/png;base64,AAA", "image", "anchor");
    vi.mocked(loadMediaFromFile).mockClear();
    vi.mocked(loadMediaFromFile).mockResolvedValueOnce({
      url: "data:video/webm;base64,DDD",
      mediaType: "video" as const,
      mediaName: "clip.webm"
    });
    await loadRecordedClip(new Blob(["x"], { type: "" }));
    const file = vi.mocked(loadMediaFromFile).mock.calls[0]![0] as File;
    expect(file.name).toBe("Screen recording.webm");
    expect(file.type).toBe("video/webm");
  });
});

describe("useScreenRecording", () => {
  it("reports supported from the client-side feature detection", () => {
    mockRecorder.isScreenRecordingSupported.mockReturnValue(true);
    render(<Harness />);
    expect(api.supported).toBe(true);
    expect(api.recording).toBe(false);
    expect(api.elapsed).toBe(0);
  });

  it("reports unsupported when the browser lacks getDisplayMedia", () => {
    mockRecorder.isScreenRecordingSupported.mockReturnValue(false);
    render(<Harness />);
    expect(api.supported).toBe(false);
    mockRecorder.isScreenRecordingSupported.mockReturnValue(true);
  });

  it("starts a recording and wires onDone to loadRecordedClip", async () => {
    render(<Harness />);
    api.start();
    expect(mockRecorder.startScreenRecording).toHaveBeenCalledTimes(1);
    const { onDone } = vi.mocked(mockRecorder.startScreenRecording).mock.calls[0]![0]!;
    const blob = new Blob(["x"], { type: "video/webm" });
    vi.mocked(loadMediaFromFile).mockResolvedValueOnce({
      url: "data:video/webm;base64,BBB",
      mediaType: "video" as const,
      mediaName: "clip.webm"
    });
    await act(async () => {
      await onDone(blob);
    });
    expect(loadMediaFromFile).toHaveBeenCalled();
  });

  it("surfaces a translated upload error when loading the clip fails", async () => {
    render(<Harness />);
    api.start();
    const { onDone } = vi.mocked(mockRecorder.startScreenRecording).mock.calls[0]![0]!;
    vi.mocked(loadMediaFromFile).mockRejectedValueOnce(new Error("bad clip"));
    await act(async () => {
      await onDone(new Blob(["x"], { type: "video/webm" }));
    });
    expect(useEditorStore.getState().mediaUploadError).toBe("editor.uploadError");
  });

  it("surfaces the recorder's own error message", () => {
    render(<Harness />);
    api.start();
    const { onError } = vi.mocked(mockRecorder.startScreenRecording).mock.calls[0]![0]!;
    onError("capture failed");
    expect(useEditorStore.getState().mediaUploadError).toBe("capture failed");
  });

  it("falls back to a translated error when the recorder sends an empty message", () => {
    render(<Harness />);
    api.start();
    const { onError } = vi.mocked(mockRecorder.startScreenRecording).mock.calls[0]![0]!;
    onError("");
    expect(useEditorStore.getState().mediaUploadError).toBe("editor.screenRecordError");
  });

  it("does not start twice while busy", () => {
    render(<Harness />);
    // A pending start promise (never resolves) keeps busyRef true.
    mockRecorder.startScreenRecording.mockReturnValueOnce(new Promise<void>(() => {}));
    api.start();
    api.start();
    expect(mockRecorder.startScreenRecording).toHaveBeenCalledTimes(1);
  });

  it("does not start when a recording is already active", () => {
    mockRecorder.isScreenRecordingActive.mockReturnValue(true);
    render(<Harness />);
    api.start();
    expect(mockRecorder.startScreenRecording).not.toHaveBeenCalled();
    mockRecorder.isScreenRecordingActive.mockReturnValue(false);
  });

  it("reports an error when startScreenRecording rejects", async () => {
    render(<Harness />);
    mockRecorder.startScreenRecording.mockRejectedValueOnce(new Error("no capture"));
    api.start();
    await act(async () => {});
    expect(useEditorStore.getState().mediaUploadError).toBe("editor.screenRecordError");
  });

  it("allows starting again after a failed start", async () => {
    render(<Harness />);
    mockRecorder.startScreenRecording.mockRejectedValueOnce(new Error("no capture"));
    api.start();
    await act(async () => {});
    api.start();
    expect(mockRecorder.startScreenRecording).toHaveBeenCalledTimes(2);
  });

  it("stops and cancel delegate to the recording module", () => {
    render(<Harness />);
    api.stop();
    api.cancel();
    expect(mockRecorder.stopScreenRecording).toHaveBeenCalledTimes(1);
    expect(mockRecorder.cancelScreenRecording).toHaveBeenCalledTimes(1);
  });

  it("syncs the recording flag through onScreenRecordingChange", () => {
    let listener: ((active: boolean) => void) | undefined;
    mockRecorder.onScreenRecordingChange.mockImplementation((l: (active: boolean) => void) => {
      listener = l;
      return () => {};
    });
    render(<Harness />);
    expect(listener).toBeDefined();
    act(() => {
      listener!(true);
    });
    expect(api.recording).toBe(true);
    act(() => {
      listener!(false);
    });
    expect(api.recording).toBe(false);
  });

  it("ticks the elapsed seconds while recording", async () => {
    vi.useFakeTimers();
    let listener: ((active: boolean) => void) | undefined;
    mockRecorder.onScreenRecordingChange.mockImplementation((l: (active: boolean) => void) => {
      listener = l;
      return () => {};
    });
    render(<Harness />);
    act(() => {
      listener!(true);
    });
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(api.elapsed).toBeGreaterThanOrEqual(1);
    act(() => {
      listener!(false);
    });
    expect(api.elapsed).toBe(0);
    vi.useRealTimers();
  });
});
