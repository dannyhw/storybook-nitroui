# Example app

A NitroUI 0.3.0 app (from `create-nitro-ui`) with Storybook set up. The framework is developed against it.

```sh
bun install                    # at the repository root
cd apps/example
bun run storybook:ios          # or storybook:android
```

## Stories

| File | Shows |
| --- | --- |
| `src/components/Button.stories.tsx`, `Badge.stories.tsx`, `EventCard.stories.tsx` | Basic components and args |
| `src/components/ProfileCard.stories.tsx` | Every control type and the Controls panel rules (categories, `if`, `mapping`, labels, actions). `Dark RTL` pins the device environment |
| `src/components/PlayFunction.stories.tsx` | Stories with a `play` function: they render on the device without running it, with a warning |
| `src/components/TestRunner.stories.tsx` | Deliberately failing stories for `nitro-storybook test --tags failing-demo`. They are tagged `!test`, so a default run stays green |

## Files

- `.storybook/main.ts`, `preview.tsx`: the Storybook config and project annotations, including a `Spacing`
  toolbar global.
- `.storybook/index.tsx`: the dev-only entry. Storybook bundles it instead of `src/index.tsx`, so the app's
  own bundle never contains Storybook.
- `src/App.tsx`: the app itself, untouched by Storybook.

## Scripts

| Script | What |
| --- | --- |
| `storybook:ios`, `storybook:android` | Storybook on a device (`nitro-storybook ios|android`) |
| `storybook` | `storybook dev` only; launch the app yourself |
| `build-storybook`, `storybook:serve` | A static Storybook, served to devices on 8083 |
| `perf:generate` | Writes 500 story files to `perf/` for [the startup benchmark](../../docs/perf.md) (`SB_PERF=1`) |
| `ios`, `android`, `start` | The app without Storybook (`nitro-ui`) |

`main.ts` reads a few switches for benchmarking: `SB_PERF=1` adds the generated stories, `SB_EAGER=1` imports
every story file at startup, and `SB_INITIAL_STORY=<id>` opens a story at launch. `SB_LIVE_VIDEO=0` turns off the
live device video in the web preview, to see its screenshot fallback.
