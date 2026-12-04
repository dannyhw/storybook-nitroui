---
'storybook-nitroui': patch
---

Type-check `.storybook/` and files that import `storybook-nitroui/device` under the app's NitroUI tsconfig: the device sources no longer use `.ts` import extensions or Node globals, and `StorybookConfig` now includes core's `main.ts` fields (`stories`, `addons`, ...). `nitro-storybook init` adds `.storybook/**/*` to the app's tsconfig `include`.
