# Research

Notes from the design phase (December 2026), written before most of the code. They explain why the
framework is built the way it is. Paths and line numbers refer to the upstream commits named at the top of
each report, and some proposals changed during implementation: for example, the phone UI ended up as a
full-screen story with bottom sheets rather than a navigation stack. For how the code works today, read
[docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md).

| Report | Covers |
| --- | --- |
| [00-summary.md](00-summary.md) | Findings and the proposed design. Start here |
| [01-core-storybook.md](01-core-storybook.md) | Args, argTypes, controls, channel events, and what of Storybook core runs without a DOM |
| [02-nitro-ui.md](02-nitro-ui.md) | NitroUI's runtime, bundler, dev server, UI inventory and native modules |
| [03-storybook-integration.md](03-storybook-integration.md) | Framework, renderer, builder, indexer, docgen and testing integration points |
| [04-ux-perf-prior-art.md](04-ux-perf-prior-art.md) | Prior art, performance, native layouts and mapping controls to native widgets |
| [05-live-device-video.md](05-live-device-video.md) | Live, interactive simulator and emulator video in the web preview: backends compared, the proof of concept, and the plan |
| [rn-context/react-native-storybook.md](rn-context/react-native-storybook.md) | How React Native Storybook works, as prior art |
