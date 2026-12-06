---
'storybook-nitroui': minor
---

The web preview shows every connected device side by side. One device leads and answers the web manager; the others follow its story, args and globals. While a browser views a device, the app hides its own Storybook UI (the **Device UI** toggle brings it back).

Each simulator, emulator and Android phone tile has a **Live video** button that turns its screenshot into live, interactive video. The preview remembers the choice per device. The video stays connected across story changes, and a reload shows it again in about a second. Screen shows the whole device and Canvas crops the same video to the story.

Live video uses Expo's device hub (`expo-device-hub`, a new optional dependency) on Apple Silicon Macs, started only when a video is turned on, and is offered only to a browser on this computer; Android also needs `ffmpeg` with libx264. The new `liveVideo: false` framework option turns the button off, `STORYBOOK_NITROUI_HUB_ARGS` passes extra flags to the hub (such as `--max-dimension 0` for full-resolution Android video), and `STORYBOOK_NITROUI_HUB_LOG=1` writes its output to a log.
