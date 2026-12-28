# Vendored `@ffmpeg/ffmpeg` 0.12.15 (ESM build)

Verbatim copy of `node_modules/@ffmpeg/ffmpeg/dist/esm/*` from `@ffmpeg/ffmpeg@0.12.15`
(MIT, https://github.com/ffmpegwasm/ffmpeg.wasm), with **two** `turbopackIgnore`
pragmas added (both suggested by Next.js itself):

`classes.js`:
```diff
- new Worker(new URL(classWorkerURL, import.meta.url), {
+ new Worker(new URL(/* turbopackIgnore: true */ classWorkerURL, import.meta.url), {
```

`worker.js`:
```diff
- /* @vite-ignore */ _coreURL
+ /* @vite-ignore */ /* turbopackIgnore: true */ _coreURL
```

## Why

Next.js 16.4+ (Turbopack) fails the production build on `@ffmpeg/ffmpeg@0.12.15`:

```
Module not found: Can't resolve (<dynamic> | 'undefined')
./node_modules/@ffmpeg/ffmpeg/dist/esm/classes.js:105
```

Turbopack statically evaluates `new URL(classWorkerURL, import.meta.url)` and
`await import(_coreURL)` and cannot resolve the dynamic URLs. The `turbopackIgnore`
pragma leaves both expressions for the browser to evaluate at runtime. Neither
branch changes behavior: `load()` is always called without `classWorkerURL`, and
`_coreURL` is the self-hosted `/ffmpeg-core.js` passed by `lib/export/ffmpegLoader.ts`.
Upstream `@ffmpeg/ffmpeg@0.13.0` carries the same `turbopackIgnore` comments.

## How it is wired

`next.config.ts` → `turbopack.resolveAlias["@ffmpeg/ffmpeg"]` points at this
folder, so `import("@ffmpeg/ffmpeg")` in `lib/export/ffmpegLoader.ts` resolves
here under Turbopack. Vitest still mocks the real package name (see
`tests/unit/ffmpegLoader.test.ts`), so tests are unaffected.

## When to remove

Drop this folder and the alias once `@ffmpeg/ffmpeg` is upgraded to a version
that no longer contains the dynamic `new URL` (fixed upstream in 0.13.x, which
also needs the matching `@ffmpeg/core` assets in `public/`).
