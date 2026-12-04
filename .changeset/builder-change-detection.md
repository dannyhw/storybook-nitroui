---
"storybook-nitroui": patch
---

Support Storybook's change detection. The builder now implements `changeDetectionAdapter`, so `storybook dev` no longer warns "Change detection unavailable: builder does not support change detection", and the web sidebar marks stories whose files or imports changed since the last commit ("Show modified stories").
