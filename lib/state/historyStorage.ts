"use client";

import { useEditorStore } from "@/lib/state/editorStore";
import { normalizeScene } from "@/lib/state/normalizeScene";
import { encodeSceneMedia, decodeSceneMedia, visitSceneMedia } from "@/lib/state/mediaPersistence";
import { putMediaBlob, MEDIA_REF_PREFIX, INLINE_MEDIA_LIMIT } from "@/lib/media/idbMediaStore";
import { HISTORY_STORAGE_KEY } from "@/lib/state/storageKeys";
import type { EditorScene } from "@/lib/types/editor";

const STORAGE_KEY = HISTORY_STORAGE_KEY;
/** Debounce before writing the undo stack to storage, matching the scene
 *  autosave so slider drags don't hit storage on every pixel. */
const PERSIST_DELAY = 500;
/** Serialized size cap for the persisted undo stack. Even with media offloaded
 *  to IndexedDB, a pathological 100-entry history of huge custom-frame SVGs
 *  could still exceed the localStorage quota, so the JSON itself stays capped
 *  and degrades gracefully. */
const SIZE_BUDGET = 1_500_000;

export type PersistedHistory = {
  past: EditorScene[];
  future: EditorScene[];
};

/** Serialized form of each snapshot. Snapshots are immutable, so each scene is
 *  stringified exactly once per persist and the result is reused for both size
 *  accounting (across every trim iteration) and the final write — instead of
 *  re-stringifying the whole multi-megabyte stack O(log n) times. */
function sceneStrings(scenes: EditorScene[]): string[] {
  return scenes.map((s) => JSON.stringify(s));
}

/** Exact serialized size of `JSON.stringify({ past, future })` for the given
 *  pre-serialized entries: `{"past":[` (9) + entries + `],"future":[` (12) +
 *  entries + `]}` (2), with a comma only *between* entries of each array. */
function joinedSize(past: string[], future: string[]): number {
  let size = 23;
  if (past.length > 1) size += past.length - 1;
  if (future.length > 1) size += future.length - 1;
  for (const s of past) size += s.length;
  for (const s of future) size += s.length;
  return size;
}

/** Assembles the storage payload from pre-serialized snapshots. Byte-identical
 *  to `JSON.stringify({ past, future })` of the same scenes. */
function joinedPayload(past: string[], future: string[]): string {
  return `{"past":[${past.join(",")}],"future":[${future.join(",")}]}`;
}

/** Trims pre-serialized undo/redo stacks to fit `budget` bytes. The redo stack
 *  is dropped before any undo entries (it's cheap to rebuild and after a reload
 *  the user most often wants to walk backwards); then the oldest undo entries
 *  are dropped in halving passes. Returns null when even a single snapshot
 *  cannot fit, in which case nothing is persisted and the in-memory history
 *  keeps working for the session. */
function trimSerialized(past: string[], future: string[], budget: number): { past: string[]; future: string[] } | null {
  if (joinedSize(past, future) <= budget) return { past, future };
  let p = past;
  let f = future;
  // Redo is dropped before any undo entries: after a reload the user most often
  // wants to walk backwards, and the redo stack is cheap to rebuild.
  while (f.length > 0 && joinedSize(p, f) > budget) f = f.slice(0, -1);
  // Drop the oldest half of undo entries each pass so the trim stays O(log n)
  // even for very large payloads. Stop at a single snapshot — dropping it too
  // would lose the undo stack entirely.
  while (p.length > 1 && joinedSize(p, f) > budget) p = p.slice(Math.floor(p.length / 2));
  if (joinedSize(p, f) > budget) {
    // Keep at least one snapshot so the user always has a minimal undo after
    // reload, even if it alone exceeds the budget.
    if (p.length > 1) p = p.slice(-1);
    if (joinedSize(p, f) > budget) return null;
  }
  return { past: p, future: f };
}

/** Trims the undo/redo stacks to fit `budget` serialized bytes. The trim keeps
 *  the newest tail of the undo stack and the oldest head of the redo stack,
 *  mirroring how the stacks are consumed, so survivors can be sliced off the
 *  original scene arrays without re-parsing. */
export function trimHistoryForStorage(
  past: EditorScene[],
  future: EditorScene[],
  budget = SIZE_BUDGET
): PersistedHistory | null {
  const trimmed = trimSerialized(sceneStrings(past), sceneStrings(future), budget);
  if (!trimmed) return null;
  return {
    past: past.slice(past.length - trimmed.past.length),
    future: future.slice(0, trimmed.future.length)
  };
}

/** Serializes a size-trimmed copy of the undo stack. Best-effort: returns null
 *  when nothing fits — callers then skip the write entirely. */
function serializeTrimmedHistory(past: EditorScene[], future: EditorScene[]): string | null {
  const trimmed = trimSerialized(sceneStrings(past), sceneStrings(future), SIZE_BUDGET);
  if (!trimmed) return null;
  return joinedPayload(trimmed.past, trimmed.future);
}

/** Fast pre-check so the common history (no large media) keeps its fully
 *  synchronous write and never depends on IndexedDB availability. */
function stacksNeedMediaOffload(past: EditorScene[], future: EditorScene[]): boolean {
  let found = false;
  const scan = (scene: EditorScene) =>
    visitSceneMedia(scene, (holder, prop) => {
      const value = holder[prop];
      if (
        !found &&
        typeof value === "string" &&
        value.startsWith("data:") &&
        value.length > INLINE_MEDIA_LIMIT
      ) {
        found = true;
      }
    });
  for (const scene of past) {
    scan(scene);
    if (found) return true;
  }
  for (const scene of future) {
    scan(scene);
    if (found) return true;
  }
  return found;
}

/** Writes a size-trimmed copy of the undo stack to storage. Media offload: big
 *  data: URLs are swapped for `@idb:<hash>` placeholders with the blobs in
 *  IndexedDB (deduped against project media by content hash), so a media-heavy
 *  history no longer blows the localStorage quota and gets silently dropped —
 *  the size trim only ever sees small placeholder JSON. Best-effort: any
 *  failure (no IndexedDB, quota, conversion) falls back to the legacy inline
 *  write or skips the write entirely; unlike the project autosave there is no
 *  "Saved" indicator to warn about, and editing must never break over it. The
 *  in-memory history is unaffected. */
export function persistHistory(past: EditorScene[], future: EditorScene[]): void {
  if (typeof window === "undefined") return;
  // Fast path: nothing to offload → the exact legacy synchronous write.
  if (!stacksNeedMediaOffload(past, future)) {
    const json = serializeTrimmedHistory(past, future);
    if (!json) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, json);
    } catch {
      // Best-effort persistence: quota errors are non-actionable here.
    }
    return;
  }
  void persistHistoryOffloaded(past, future);
}

/** Offload path: swap large data: URLs for `@idb:` placeholders, put the blobs
 *  into IndexedDB (deduped by content hash), then write the small JSON. The
 *  encoder clones holders before mutating, so live scene objects shared with
 *  the editor stay untouched. */
async function persistHistoryOffloaded(past: EditorScene[], future: EditorScene[]): Promise<void> {
  let json: string | null = null;
  try {
    const sink = new Map<string, Blob>();
    const [encodedPast, encodedFuture] = await Promise.all([
      Promise.all(past.map((scene) => encodeSceneMedia(scene, sink))),
      Promise.all(future.map((scene) => encodeSceneMedia(scene, sink)))
    ]);
    if (sink.size > 0) {
      const puts = await Promise.all([...sink.entries()].map(([key, blob]) => putMediaBlob(key, blob)));
      // A single failed put would strand its placeholder → fall back to the
      // legacy inline write instead of persisting dead references.
      if (!puts.every(Boolean)) return writeLegacyFallback(past, future);
    }
    json = serializeTrimmedHistory(encodedPast, encodedFuture);
    if (!json) return;
    window.localStorage.setItem(STORAGE_KEY, json);
  } catch {
    // Best-effort persistence: quota/IDB failures degrade to the legacy write.
    writeLegacyFallback(past, future);
  }
}

/** Legacy inline write, used when offloading is impossible (no IndexedDB, no
 *  secure context). The size trim keeps it quota-safe, exactly as before v2. */
function writeLegacyFallback(past: EditorScene[], future: EditorScene[]): void {
  const json = serializeTrimmedHistory(past, future);
  if (!json) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, json);
  } catch {
    // Best-effort persistence: quota errors are non-actionable here.
  }
}

/** Reads and validates the persisted undo stack (synchronous, fully-inline
 *  payloads). Used as the fallback when no decode is needed; every snapshot
 *  goes through normalizeScene so a corrupted or tampered payload can never
 *  crash the editor, mirroring how projects/share URLs are treated. */
export function readHistory(): PersistedHistory | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { past?: unknown; future?: unknown };
    if (!Array.isArray(parsed.past) || !Array.isArray(parsed.future)) return null;
    return {
      past: parsed.past.map((scene) => normalizeScene(scene)),
      future: parsed.future.map((scene) => normalizeScene(scene))
    };
  } catch {
    return null;
  }
}

/** Async variant of readHistory that also resolves `@idb:` media placeholders.
 *  A missing blob degrades that field to null media instead of a dead
 *  reference — the same contract as project decode. Payloads without
 *  placeholders (the common case, and all pre-existing v1 data) take the
 *  synchronous path unchanged. */
export async function readHistoryDecoded(): Promise<PersistedHistory | null> {
  let raw: string | null = null;
  if (typeof window !== "undefined") {
    try {
      raw = window.localStorage.getItem(STORAGE_KEY);
    } catch {
      raw = null;
    }
  }
  if (!raw) return null;
  if (!raw.includes(MEDIA_REF_PREFIX)) return readHistory();
  try {
    const parsed = JSON.parse(raw) as { past?: unknown; future?: unknown };
    if (!Array.isArray(parsed.past) || !Array.isArray(parsed.future)) return null;
    const [past, future] = await Promise.all([
      Promise.all(parsed.past.map((s) => decodeSceneMedia(s as Record<string, unknown>))),
      Promise.all(parsed.future.map((s) => decodeSceneMedia(s as Record<string, unknown>)))
    ]);
    return {
      past: past.map((scene) => normalizeScene(scene as unknown as EditorScene)),
      future: future.map((scene) => normalizeScene(scene as unknown as EditorScene))
    };
  } catch {
    return null;
  }
}

/** Restores the persisted undo stack into the store. Called once during
 *  bootstrap, right after the scene itself is hydrated, so Ctrl+Z works again
 *  immediately after a reload. Async: awaits media placeholder resolution, but
 *  the editor is already usable — the stack lands a moment later. */
export async function restoreHistory(): Promise<void> {
  const stored = await readHistoryDecoded();
  if (!stored) return;
  useEditorStore.setState({
    past: stored.past,
    future: stored.future,
    lastHistoryKey: null,
    lastHistoryAt: 0
  });
}

/** Drops the persisted undo stack. Used when bootstrap replaces the scene with
 *  an unrelated one (a share/template link): the stored stack belongs to a
 *  different scene, so restoring it later would let one ⌘Z revert into that
 *  scene and the autosave would persist it over the newly-opened one. */
export function clearPersistedHistory(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Best-effort persistence: storage failures are non-actionable here.
  }
}

/** Watches the editor store for undo/redo-stack changes and writes a trimmed,
 *  debounced copy to storage. Flushes on pagehide so a quick tab close doesn't
 *  lose the most recent undo steps. Returns an unsubscribe. */
export function initHistoryPersistence(): () => void {
  if (typeof window === "undefined") return () => {};
  let timer: ReturnType<typeof setTimeout> | null = null;
  // persistHistory awaits IndexedDB, so flushes are chained: overlapping
  // writes would otherwise interleave and land out of order (an older capture
  // clobbering a newer one after its await resolves).
  let writeQueue: Promise<void> = Promise.resolve();

  const flush = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    const { past, future } = useEditorStore.getState();
    writeQueue = writeQueue.then(() => persistHistory(past, future)).catch(() => undefined);
  };

  const unsubscribe = useEditorStore.subscribe((state, prev) => {
    if (state.past === prev.past && state.future === prev.future) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(flush, PERSIST_DELAY);
  });

  window.addEventListener("pagehide", flush);

  return () => {
    unsubscribe();
    window.removeEventListener("pagehide", flush);
    // Flush instead of dropping: an SPA unmount (locale switch remounts the
    // editor) must not lose the pending write, or the next mount's
    // restoreHistory would resurrect a stale stack over newer history.
    flush();
  };
}
