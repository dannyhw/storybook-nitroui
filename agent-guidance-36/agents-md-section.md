<!-- BEGIN:storybook-nitroui -->
<!-- storybook-nitroui init writes this section. Remove both markers to keep your own edits. -->
## Storybook (storybook-nitroui)

Stories render natively on an iOS simulator or Android emulator through NitroUI, not in a browser.

- Start: `bunx nitro-storybook ios --detach --json` (or `android`). It returns once the app shows Storybook; the first native build takes a few minutes. `bunx nitro-storybook status` prints the Storybook URL; `bunx nitro-storybook stop` stops it.
- Drive the device through the MCP server at `<Storybook URL>/storybook-nitroui/mcp` (`nitroui-select-story`, `nitroui-set-args`, `nitroui-get-state`, `nitroui-screenshot`, `nitroui-get-actions`), or the HTTP API: `POST <Storybook URL>/storybook-nitroui/api/render` with `{ "storyId", "args", "globals" }`, `GET <Storybook URL>/storybook-nitroui/api/screenshot?storyId=<id>` and `GET <Storybook URL>/storybook-nitroui/api/actions`.
- Write stories as `*.stories.tsx` files in CSF, with `Meta` and `StoryObj` from `storybook-nitroui`. Stories and decorators render NitroUI views from `nitro-ui-renderer`, not DOM or React Native elements.
- There is no DOM: `play` functions don't run on the device, and `canvas` queries, `userEvent` and MSW don't apply. Check behaviour with args, actions (`fn()`) and screenshots instead.
- Test with `bunx nitro-storybook test`: it renders the stories tagged `test` and fails on render errors; `--screenshots` also compares them with baselines. `@storybook/addon-vitest` and `storybook tools` tests don't apply.
- Core's `npx storybook skills` and `storybook tools` are written for web frameworks. Where they disagree with this section, follow this section.
<!-- END:storybook-nitroui -->
