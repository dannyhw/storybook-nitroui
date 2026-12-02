# Startup performance

Question: with 500 story files, how long does the app take from launch to the first rendered story,
and is only the selected story file evaluated?

## Setup

- iPhone 17 simulator (iOS 27.0) on an Apple silicon Mac, `apps/example` Debug launcher build.
- `bun run perf:generate` writes 500 files to `apps/example/perf/` (`perf/TileNNN.stories.tsx`),
  each with two stories (1000 stories, 503 files with the example stories). Each file increments
  `globalThis.__SB_PERF_EVALUATED__` at module top level, so the count shows how many story files ran.
- The app opens straight on a story with `SB_INITIAL_STORY=perf-group-00-tile-000--default`.
- The device runtime logs one line on the first `STORY_RENDERED`:
  `[storybook-nitroui] first story <id> rendered at <N> ms of JS time (<M> ms after the Storybook runtime loaded); <a>/<b> story files loaded, <c> evaluated`.
- Process start to first story is the os_log timestamp of the first `NitroUI` process line to that log line
  (`log show --debug --info`), so it includes native launch, fetching the dev bundle and evaluating it.
- Five cold launches per row (the app is terminated before each).

```sh
cd apps/example
bun run perf:generate
SB_PERF=1 SB_INITIAL_STORY=perf-group-00-tile-000--default bun run storybook             # lazy (default)
SB_PERF=1 SB_EAGER=1 SB_INITIAL_STORY=perf-group-00-tile-000--default bun run storybook  # every file imported at startup
```

## Results

| Run | Process start to first story | JS time to first story | Runtime loaded to first story | Story files evaluated |
| --- | --- | --- | --- | --- |
| Lazy, 500 files (dev server) | 2095 to 2342 ms | 622 to 771 ms | 335 to 448 ms | 1 of 503 |
| Eager, 500 files (dev server) | 2449 to 2564 ms | 839 to 954 ms | 499 to 566 ms | 500 of 503 |
| Baseline, 3 example files (dev server) | 1893 to 2410 ms | 489 to 753 ms | n/a | n/a |
| Static build, 500 files (`storybook-nitroui serve`) | 1822 to 2044 ms | 351 to 442 ms | 279 to 354 ms | 1 of 503 |

Bundles and node side:

| | Size | Notes |
| --- | --- | --- |
| Dev bundle, lazy, 500 files | 4.36 MB | fetched in 0.12 s over localhost |
| Dev bundle, eager, 500 files | 4.18 MB | |
| Dev bundle, 3 example files | 2.78 MB | |
| Static bundle, 500 files | 1.83 MB | minified, built in about 194 ms per platform; `storybook build` 5 s total |

- `storybook dev` with 500 files is ready in about 3 s ("246 ms for manager and 628 ms for preview").
- Docgen (TypeScript 6 via `@storybook/react`) for the 3 components: 619 ms warm, 2.9 s cold.

## Why only one file runs

The generated importer map (`.nitro/storybook/importers.js`) is

```js
export const importers = {
  "./perf/Tile000.stories.tsx": () => require("/abs/path/apps/example/perf/Tile000.stories.tsx"),
  // ...
}
```

Rolldown bundles a module that is reached only through `require()` as a lazy `__esmMin` initializer, so the
file's code is in the bundle but its top level runs only when `importFn` calls the loader. The single
bundle keeps NitroUI's one-file dev protocol (no code splitting) and still evaluates only the selected
file. The table confirms it: the lazy run evaluates 1 file, the eager run 500.

Comparing the fastest runs, the lazy cost of 500 extra files is the bundle parse (about 130 ms of JS time over the baseline). Eager
evaluation adds another 200 ms. Startup is otherwise dominated by native launch and the Hermes dev
bundle, which the static flow shrinks by minifying and dropping the HMR and refresh runtime.

## Android

The example runs on an Android 15 emulator (arm64 debug APK, `adb reverse tcp:8082 tcp:8082`, launched with
`--es NitroUIDevServerURL http://localhost:8082`). Story list, story canvas and arg edits work. Startup
timing was not measured on Android.
