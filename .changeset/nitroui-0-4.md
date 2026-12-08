---
'storybook-nitroui': minor
---

Targets Storybook 11.0.3 and NitroUI 0.4.0. Update `storybook`, `@storybook/*` and the NitroUI SDK packages together. NitroUI 0.4.0 needs no native project changes.

The device bundles from `storybook dev` and `storybook build` run the Rolldown plugins listed in `app.json` `bundler.plugins` and resolve packages through the `nitro-ui` export condition, as `nitro-ui start` and `nitro-ui bundle` do. Before, they skipped both.

The device's Controls follow changes to a component's props. When core refreshes a component's docgen after an edit to the component or to a file it imports, the device gets the new argTypes, and the story on screen shows them, without a story file edit or a reload.
