---
"storybook-nitroui": minor
---

Quieter output for scripts and agents: `nitro-storybook` colours only a terminal (respecting `NO_COLOR` and `FORCE_COLOR`), `init` writes the install output to `.nitro/storybook-nitroui/install.log` (`--verbose` shows it), `--json` emits a `building` event with the build log before a native build, and the detached Storybook log has no escape codes.
