---
'storybook-nitroui': minor
'storybook-nitroui-controls': minor
'storybook-nitroui-containers': minor
---

Publish declaration files for the entries apps import (`storybook-nitroui`, `storybook-nitroui/device`, `storybook-nitroui/entry-preview`, and the controls' and containers' main and `/demo` entries). An app's TypeScript now reads them instead of the packages' `.ts` sources, so stricter compiler options such as `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and `noPropertyAccessFromIndexSignature` no longer report errors inside these packages. NitroUI's bundler and Storybook still load the sources at runtime.
