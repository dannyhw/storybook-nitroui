# Contributing

Issues and pull requests are welcome. The project is experimental and follows NitroUI and Storybook closely,
so expect breaking changes.

## Setup

You need macOS with [Bun](https://bun.sh), Node.js 22 or newer, and Xcode with an iOS Simulator runtime or
the Android SDK with an emulator.

```sh
bun install                    # also runs `nitro-ui prepare` in the example app
cd apps/example
bun run storybook:ios          # or storybook:android
```

## Repository layout

- `packages/storybook-nitroui`: the framework. Its parts:
  - Node: `preset.ts`, `builder/`, `server/` (with `server/stream/` for the live video hub) and `mcp/`.
  - Device: `device/`, `renderer/` and `remote/`.
  - Browser: `preview-web/`, the web preview page (a React app with its own tsconfig, which `typecheck`
    covers).
  - The CLI: `cli.ts`, `launch/` and `test-runner/`.

  [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how they fit together.
- `packages/storybook-nitroui-controls` and `packages/storybook-nitroui-containers`: Nitro native views.
  - Specs are in `src/specs/*.nitro.ts`; after changing one, run `bun run specs` in the package to
    regenerate `nitrogen/generated`.
  - Swift is in `ios/`, Kotlin in `android/`.
  - Each package has a small example app in `example/`.
- `apps/example`: the NitroUI app the framework is developed against.

## Checks

```sh
bun run typecheck                                  # every package
bun run build:types                                # the declarations each package publishes
bun run check:types                                # ...type-checked as an app reads them
cd apps/example
bunx nitro-storybook ios --detach                  # Storybook on a simulator, returns when ready
bunx nitro-storybook test                          # stories tagged `test`, rendered on the device
bunx nitro-storybook test --screenshots            # also compare with .storybook/screenshots
bunx nitro-storybook stop
```

Native changes need a rebuild. `nitro-storybook` rebuilds by itself when native sources change;
`--rebuild` forces one.

## Pull requests

- Add a changeset when a change affects a published package: `bunx changeset`, then pick the bump and
  write a line for the changelog. See [.changeset/README.md](.changeset/README.md).
- Keep changes focused, and use [Conventional Commits](https://www.conventionalcommits.org) for messages,
  for example `fix(storybook-nitroui): ...` or `feat(controls): ...`.
- For UI changes, describe what you checked on iOS and Android (phone and tablet), and include screenshots.
- Prefer Storybook core behaviour over new behaviour: if web Storybook does something, the device should
  do the same.
- Device code (`src/device`, `src/renderer`, `src/remote` and the type entry `src/index.ts`) ships as
  TypeScript source that NitroUI's bundler compiles, and its published declarations are emitted from it
  under `nitro-ui-cli/tsconfig.json`: import it without `.ts` extensions and use only NitroUI's globals.
  `tsconfig.device.json` checks this in `bun run typecheck`. Node code keeps the `.ts` extensions.
- Each package publishes declarations for the entries apps import (`bun run build:types` writes them to the
  package's ignored `types/` folder; `prepack` runs it). Their `exports` list three conditions:
  `storybook-nitroui-source` (the `.ts` source), `types` (the declarations) and `default` (the `.ts` source,
  which NitroUI's bundler, Bun and Node load). The workspace tsconfigs, including `apps/example`, set
  `"customConditions": ["storybook-nitroui-source"]`, so they read the sources and need no build. An exported
  function whose return type TypeScript can't name in a declaration fails `build:types` (CI runs it); give it
  an explicit return type. The builder's virtual modules and the device runtime's globals are declared in
  `src/device/virtual.d.ts`, which the files using them reference, so they stay out of the declarations.
  `bun run check:types` (in CI and before a release) fails if a declaration mentions a `virtual:` module, adds
  globals or keeps a `/// <reference>`, and type-checks `packages/storybook-nitroui/test/types` against the
  declarations under NitroUI's base config with strict extras and no `skipLibCheck`.
- Storybook's docs (component descriptions read from declarations) resolve packages through the `types`
  condition and ignore `customConditions`, so in the workspace they can't find this repo's packages until
  `bun run build:types` has run. Run it if docs for components from these packages go missing.
- When working around a missing NitroUI API, mark it with a `// TODO:` and list it under "NitroUI
  workarounds" in [packages/storybook-nitroui/README.md](packages/storybook-nitroui/README.md).

## Releasing

Releases are automated with [Changesets](https://github.com/changesets/changesets):

1. Changesets merged into `main` make the release workflow open a "chore: version packages" pull request.
   It bumps the versions and updates each package's `CHANGELOG.md`.
2. Merging that pull request publishes every package whose version is not on npm yet. It publishes from
   GitHub Actions with npm trusted publishing and provenance, then tags and creates GitHub releases.

`storybook-nitroui`, `storybook-nitroui-controls` and `storybook-nitroui-containers` always share a version.
`bun run release --dry-run` shows what would be published. Packing runs each package's `prepack`, which
builds its declarations (and, for `storybook-nitroui`, the web preview page's `dist/preview-web.js`), and the release stops if a tarball lacks any `types` file its `exports` name.
