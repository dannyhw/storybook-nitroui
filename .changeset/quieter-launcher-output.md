---
"storybook-nitroui": patch
---

Quieter `nitro-storybook ios|android` output. The `storybook dev` it starts, and the `storybook` script `nitro-storybook init` writes, pass `--no-version-updates`, so Storybook no longer suggests upgrading past the pinned version (in an existing app, add `--no-version-updates` to the `storybook` script). The "launch the app with -NitroUIDevServerURL" hint is printed only when `storybook dev` runs without the launcher, folded into the "NitroUI dev server on" line, which shows the network address for `devServer.host: 'lan'`. The launcher spells Storybook's address as `http://127.0.0.1:<port>`, as Storybook does, and stops the app on a simulator or emulator before it builds or installs, so an app left open from an earlier run does not briefly connect to the new Storybook (a failed build leaves it stopped). `nitro-storybook test --start` also passes `--no-version-updates`.
