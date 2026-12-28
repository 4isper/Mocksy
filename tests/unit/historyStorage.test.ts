import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initialScene, makeDemoScene, useEditorStore } from "@/lib/state/editorStore";
import {
  clearPersistedHistory,
  initHistoryPersistence,
  persistHistory,
  readHistory,
  readHistoryDecoded,
  restoreHistory,
  trimHistoryForStorage
} from "@/lib/state/historyStorage";
import type { EditorScene } from "@/lib/types/editor";
import { createFakeIndexedDB, FakeFileReader, type FakeIdbHandle } from "./helpers/fakeIdb";

const ORIGINAL_WINDOW = globalThis.window;
const ORIGINAL_FILE_READER = globalThis.FileReader;

function makeStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
    clear: () => map.clear(),
    raw: map
  };
}

function stubWindow(storage: ReturnType<typeof makeStorage>, extra: Record<string, unknown> = {}) {
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { localStorage: storage, addEventListener: vi.fn(), removeEventListener: vi.fn(), ...extra }
  });
}

function restoreRealWindow() {
  Object.defineProperty(globalThis, "window", { configurable: true, value: ORIGINAL_WINDOW });
  globalThis.FileReader = ORIGINAL_FILE_READER;
}

/** A valid scene with a controllable-size media payload. */
function scene(seed: string, mediaSize = 200): EditorScene {
  const demo = makeDemoScene();
  return {
    ...demo,
    activeLayerId: "l-1",
    layers: [
      {
        ...demo.layers[0]!,
        id: "l-1",
        mediaUrl: `data:image/svg+xml;base64,${"A".repeat(mediaSize)}`,
        mediaName: `scene-${seed}`
      }
    ]
  };
}

describe("trimHistoryForStorage", () => {
  it("keeps history that fits the budget intact", () => {
    const past = [scene("a"), scene("b")];
    const future = [scene("c")];
    expect(trimHistoryForStorage(past, future, 100_000)).toEqual({ past, future });
  });

  it("drops the redo stack before any undo entries", () => {
    const past = [scene("a")];
    const future = [scene("f1"), scene("f2")];
    const budget = JSON.stringify({ past: [past[0]], future: [] }).length;
    const result = trimHistoryForStorage(past, future, budget);
    expect(result).not.toBeNull();
    expect(result!.past).toEqual(past);
    expect(result!.future).toEqual([]);
  });

  it("drops oldest undo entries, keeping the most recent", () => {
    const past = [scene("old"), scene("mid"), scene("new")];
    const budget = JSON.stringify({ past: [past[1], past[2]], future: [] }).length;
    const result = trimHistoryForStorage(past, [], budget);
    expect(result).not.toBeNull();
    expect(result!.past.length).toBeLessThan(3);
    expect(result!.past[result!.past.length - 1]).toEqual(past[2]);
  });

  it("returns null when a single snapshot cannot fit", () => {
    const big = scene("big", 5_000);
    expect(trimHistoryForStorage([big], [], 100)).toBeNull();
  });

  it("handles empty stacks", () => {
    expect(trimHistoryForStorage([], [], 1000)).toEqual({ past: [], future: [] });
  });

  it("measures the payload byte-identically to JSON.stringify", () => {
    const past = [scene("a"), scene("b")];
    const future = [scene("c"), scene("d")];
    // The budget equals the exact serialized size of the full payload: the
    // trim must keep every snapshot (and not one fewer).
    const budget = JSON.stringify({ past, future }).length;
    expect(trimHistoryForStorage(past, future, budget)).toEqual({ past, future });
    // One byte tighter must drop redo entries first (each snapshot is far
    // larger than one byte), not the oldest undo snapshot.
    const trimmed = trimHistoryForStorage(past, future, budget - 1);
    expect(trimmed!.past).toEqual(past);
    expect(trimmed!.future).toEqual([future[0]]);
  });
});

describe("persistHistory / readHistory", () => {
  let storage: ReturnType<typeof makeStorage>;

  /** The offload path awaits real async I/O (crypto hashing, fetch, IDB), so a
   *  fixed number of microtask awaits isn't enough — poll until the write
   *  lands (or the deadline passes for tests asserting no write). */
  async function waitForHistoryWrite(maxMs = 500): Promise<string | undefined> {
    const deadline = Date.now() + maxMs;
    for (;;) {
      const raw = storage.raw.get("mocksy-history");
      if (raw !== undefined) return raw;
      if (Date.now() > deadline) return undefined;
      await new Promise((resolve) => setTimeout(resolve, 2));
    }
  }

  beforeEach(() => {
    storage = makeStorage();
    stubWindow(storage);
  });

  afterEach(() => {
    restoreRealWindow();
    vi.unstubAllGlobals();
  });

  it("round-trips the undo stack through localStorage", () => {
    const past = [scene("a"), scene("b")];
    const future = [scene("c")];
    persistHistory(past, future);
    const restored = readHistory();
    expect(restored?.past.map((s) => s.layers[0]?.mediaName)).toEqual(["scene-a", "scene-b"]);
    expect(restored?.future.map((s) => s.layers[0]?.mediaName)).toEqual(["scene-c"]);
  });

  it("stores a payload byte-identical to JSON.stringify({past, future})", () => {
    const past = [scene("a")];
    const future = [scene("c")];
    persistHistory(past, future);
    // persistHistory assembles the payload from pre-serialized snapshots; the
    // written bytes must stay exactly what JSON.stringify would produce.
    expect(storage.raw.get("mocksy-history")).toBe(JSON.stringify({ past, future }));
  });

  describe("media offload (v2)", () => {
    let idb: FakeIdbHandle;

    beforeEach(() => {
      idb = createFakeIndexedDB();
      globalThis.FileReader = FakeFileReader as unknown as typeof FileReader;
      stubWindow(storage, { indexedDB: idb });
    });

    function bigScene(seed: string, kb = 96): EditorScene {
      const bytes = new Uint8Array(kb * 1024).fill(seed.charCodeAt(0));
      return {
        ...scene(seed, 1),
        layers: [
          {
            ...scene(seed, 1).layers[0]!,
            mediaUrl: `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`
          }
        ]
      };
    }

    it("offloads large media so a media-heavy history survives a reload", async () => {
      const bigA = bigScene("a");
      const bigB = bigScene("b");
      const bigC = bigScene("c");
      persistHistory([bigA, bigB], [bigC]);

      // The stored JSON carries placeholders, not megabytes of media…
      const raw = (await waitForHistoryWrite())!;
      expect(raw).toContain("@idb:");
      expect(raw.length).toBeLessThan(bigA.layers[0]!.mediaUrl!.length);
      // …and the blobs landed in IndexedDB (deduped per distinct media).
      expect(idb._store.size).toBe(3);

      // restoreHistory resolves placeholders back into data: URLs.
      useEditorStore.setState({ past: [], future: [] });
      await restoreHistory();
      const state = useEditorStore.getState();
      expect(state.past.map((s) => s.layers[0]?.mediaName)).toEqual(["scene-a", "scene-b"]);
      expect(state.past[0]!.layers[0]!.mediaUrl).toBe(bigA.layers[0]!.mediaUrl);
      expect(state.future[0]!.layers[0]!.mediaUrl).toBe(bigC.layers[0]!.mediaUrl);
    });

    it("degrades a missing blob to null media instead of a dead reference", async () => {
      const big = bigScene("a");
      persistHistory([big], []);
      expect((await waitForHistoryWrite())!).toContain("@idb:");
      // Simulate manual IndexedDB eviction between sessions.
      idb._store.clear();

      const decoded = await readHistoryDecoded();
      expect(decoded?.past[0]?.layers[0]?.mediaUrl).toBeNull();
      expect(decoded?.past[0]?.layers[0]?.mediaName).toBe("scene-a");
    });

    it("falls back to the inline write when IndexedDB is unavailable", async () => {
      stubWindow(storage); // no indexedDB
      const big = bigScene("a", 70); // > 64KB inline limit, fits the 1.5MB budget inline
      persistHistory([big], []);
      const raw = (await waitForHistoryWrite())!;
      // Legacy v1 behavior preserved: inline payload, no placeholders.
      expect(raw).not.toContain("@idb:");
      expect(raw).toContain(big.layers[0]!.mediaUrl!.slice(0, 100));
    });

    it("skips the v2 write entirely when even one inline snapshot cannot fit", async () => {
      stubWindow(storage); // no indexedDB
      const huge = bigScene("huge", 2_000);
      persistHistory([huge], []);
      // Give the async fallback a real chance to (not) write.
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(storage.raw.has("mocksy-history")).toBe(false);
    });
  });

  it("returns null when nothing was stored", () => {
    expect(readHistory()).toBeNull();
  });

  it("returns null for a corrupted payload", () => {
    storage.setItem("mocksy-history", "not json");
    expect(readHistory()).toBeNull();
    storage.setItem("mocksy-history", JSON.stringify({ past: "nope", future: [] }));
    expect(readHistory()).toBeNull();
  });

  it("normalizes tampered snapshots on read", () => {
    storage.setItem(
      "mocksy-history",
      JSON.stringify({ past: [{ ...scene("a"), frame: "not-a-frame" }], future: [] })
    );
    const restored = readHistory();
    expect(restored?.past[0]?.frame).toBe("iphone");
  });

  it("swallows quota errors without throwing", () => {
    storage.setItem = () => {
      throw new DOMException("full", "QuotaExceededError");
    };
    expect(() => persistHistory([scene("a")], [])).not.toThrow();
  });

  it("skips writing when snapshots exceed the size budget", () => {
    const huge = scene("huge", 2_000_000);
    persistHistory([huge], []);
    expect(storage.raw.has("mocksy-history")).toBe(false);
  });

  it("restoreHistory fills the store's undo stack", async () => {
    persistHistory([scene("a"), scene("b")], [scene("c")]);
    useEditorStore.setState({ past: [], future: [] });
    await restoreHistory();
    const state = useEditorStore.getState();
    expect(state.past.map((s) => s.layers[0]?.mediaName)).toEqual(["scene-a", "scene-b"]);
    expect(state.future.map((s) => s.layers[0]?.mediaName)).toEqual(["scene-c"]);
  });

  it("clearPersistedHistory drops the stored stack so it can't be restored later", () => {
    persistHistory([scene("a")], []);
    expect(readHistory()?.past).toHaveLength(1);
    clearPersistedHistory();
    expect(readHistory()).toBeNull();
  });

  it("clearPersistedHistory is a no-op when nothing was stored", () => {
    expect(() => clearPersistedHistory()).not.toThrow();
    expect(readHistory()).toBeNull();
  });

  it("initHistoryPersistence debounces writes on stack changes", async () => {
    vi.useFakeTimers();
    const dispose = initHistoryPersistence();
    try {
      useEditorStore.setState({ past: [], future: [], scene: { ...initialScene } });
      useEditorStore.getState().setScene({ backgroundColor: "#112233" });
      expect(storage.raw.has("mocksy-history")).toBe(false);
      vi.advanceTimersByTime(600);
      // The debounce fires the flush; let pending microtasks settle.
      await Promise.resolve();
      await Promise.resolve();
      const stored = JSON.parse(storage.raw.get("mocksy-history")!) as { past: EditorScene[] };
      expect(stored.past).toHaveLength(1);
      expect(stored.past[0]!.backgroundColor).toBe("#111827");
    } finally {
      dispose();
      vi.useRealTimers();
    }
  });

  it("flushes the pending write on dispose and stops watching afterwards", async () => {
    vi.useFakeTimers();
    const dispose = initHistoryPersistence();
    useEditorStore.setState({ past: [], future: [], scene: { ...initialScene } });
    useEditorStore.getState().setScene({ backgroundColor: "#112233" });
    // Disposing before the debounce elapses must FLUSH the pending write, not
    // drop it — an SPA unmount would otherwise lose the latest undo steps and
    // the next mount would restore a stale stack.
    dispose();
    await Promise.resolve();
    await Promise.resolve();
    expect(storage.raw.has("mocksy-history")).toBe(true);
    const stored = JSON.parse(storage.raw.get("mocksy-history")!) as { past: EditorScene[] };
    expect(stored.past[0]!.backgroundColor).toBe("#111827");
    // After dispose, further stack changes are no longer persisted.
    useEditorStore.getState().setScene({ backgroundColor: "#223344" });
    vi.advanceTimersByTime(1000);
    await Promise.resolve();
    await Promise.resolve();
    const after = JSON.parse(storage.raw.get("mocksy-history")!) as { past: EditorScene[] };
    expect(after).toEqual(stored);
    vi.useRealTimers();
  });
});
