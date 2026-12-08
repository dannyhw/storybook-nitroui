# NitroUI app

Before working on this app, run `bun run nitro-ui upgrade --json` to check whether an SDK upgrade needs native project changes. When migrations are pending, read the skill and guides returned by that command. Apply them within the user's requested scope, or report the pending work. Do not mark migrations complete until their native changes have been validated.

Use the [nitro-ui skill](.agents/skills/nitro-ui/SKILL.md) to find and read the SDK package documentation relevant to the task.

Use [nitro-ui-migrate-react-native](.agents/skills/nitro-ui-migrate-react-native/SKILL.md) when porting an existing React Native or Expo app from source.

Use [nitro-ui-performance](.agents/skills/nitro-ui-performance/SKILL.md) when adding remote images, reviewing a feature for performance, or profiling the app.

`ios/` and `android/` are permanent, user-owned native projects. Native app settings and delegate customizations belong in those projects. Local Nitro modules live in `Modules/`, with their specs, Swift and Kotlin implementations, and native build manifests. `.nitro/` contains disposable build metadata and links to those sources. Run `bun run nitro-ui prepare` after changing module configuration or specs; do not edit generated files in `.nitro/`.

When NitroUI seems to be missing a feature, prop, or API, start with [nitro-ui-missing-api](.agents/skills/nitro-ui-missing-api/SKILL.md). For app-specific native functionality, use [nitro-ui-native-code](.agents/skills/nitro-ui-native-code/SKILL.md) to create or extend an app-local module or native view. The CLI scaffolds modules with `bun run nitro-ui module FeatureName`.

<!-- BEGIN:storybook-nitroui -->
<!-- storybook-nitroui init writes this section. Remove both markers to keep your own edits. -->
## Storybook (storybook-nitroui)

Stories render natively through NitroUI on an iOS simulator, an Android emulator or a phone, not in a browser. While the web Storybook shows a device, and every preview showing it has **Device UI** off, the app hides its default Storybook UI, so a `screen` screenshot shows the story with only the system bars around it (the status bar, and on Android the navigation bar when it shows), and a `canvas` screenshot shows the story alone. A custom `manager` stays on screen: a `canvas` screenshot shows only the area of its `StoryCanvas`, less any parts it reserves with `setCanvasInsets`. `set-device-ui --visible false` shows the story alone (with the default manager) even with no web preview open, `true` shows the app's own Storybook UI, and `null` leaves it to the web previews again. The agent's choice overrides **Device UI** in the previews until it is set to `null` or a person toggles **Device UI** in a preview showing the device.

- Start: `bunx nitro-storybook ios --detach --json` (or `android`) prints one JSON event per line and returns after `ready`, which has the `storybookUrl` and `mcpUrl`. The first native build takes several minutes: give the command a 10-minute timeout or run it in the background, and if it stops mid-build, run it again to resume. `bunx nitro-storybook status` prints the Storybook URL; `bunx nitro-storybook stop` stops it.
- Drive the device with `bunx storybook tools nitroui <tool>` (`list-stories`, `select-story --storyId <id> --args '<json>'`, `set-globals`, `get-state`, `screenshot` (not on physical iPhones or iPads: use a simulator or an Android device), `get-actions`, `wait-for-device` after launching or reloading the app; `bunx storybook tools nitroui` lists them): it finds this project's running Storybook and exits 1 when the render or the request failed; warnings are printed but don't fail it. The same tools are on the MCP server at `<Storybook URL>/storybook-nitroui/mcp`, and `GET <Storybook URL>/storybook-nitroui/api` lists the HTTP API.
- Write stories as `*.stories.tsx` files in CSF, with `Meta` and `StoryObj` from `storybook-nitroui`. Stories and decorators render NitroUI views from `nitro-ui-renderer`, not DOM or React Native elements.
- There is no DOM: a story with a `play` function renders without running it, with a warning that its play function doesn't run on the device, and `canvas` queries, `userEvent` and MSW don't apply. Check behaviour with args, actions (`fn()`) and screenshots instead.
- Test with `bunx nitro-storybook test`: it renders the stories tagged `test` and fails on render errors; `--screenshots` also compares them with baselines; a story without a baseline gets one written instead of compared, so check the new baselines and commit them before relying on the comparison. Screenshots need a simulator or an Android device: pass `--device` when the default device (the web preview's lead, else the most recently connected one) is a physical iPhone or iPad. `@storybook/addon-vitest` and `storybook tools` tests don't apply.
- Core's `npx storybook skills` and its other `storybook tools` toolsets are written for web frameworks. Where they disagree with this section, follow this section.
<!-- END:storybook-nitroui -->
