---
'storybook-nitroui': patch
---

The `AGENTS.md` section `init` writes, the MCP instructions and the `nitroui` toolset's description say that stories also run on phones, and the `AGENTS.md` section says the app hides its own Storybook UI while the web Storybook shows it and every preview has **Device UI** off. It also says `screenshot` doesn't work on physical iPhones or iPads, and that a `--screenshots` run writes missing baselines instead of comparing them. The screenshot tool's description says it doesn't work on physical iPhones or iPads. `nitro-storybook --help` lists the `booted` and `story` JSON events.
