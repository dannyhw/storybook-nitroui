---
'storybook-nitroui': minor
---

Agents can control more of the device. Two new tools: `wait-for-device` waits for the app to connect after a launch or reload, and `set-device-ui` shows the app's own Storybook UI, shows the story alone (with the default manager), or leaves the choice to the web previews again (`POST /device-ui` in the HTTP API). `select-story`, `set-args` and `screenshot` take `remount` and `timeoutMs`, `screenshot` also takes `resetArgs`, and `set-globals` takes `timeoutMs`. `get-state` and `GET /state` report `deviceUi`. `set-device-ui` true also leaves a saved fullscreen in the default layouts, without changing it.
