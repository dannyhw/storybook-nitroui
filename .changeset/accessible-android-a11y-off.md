---
'storybook-nitroui-containers': patch
---

Fix `Accessible` on Android throwing "Accessibility off" (shown as a NitroUI renderer error) when its label or state changes while no accessibility service is running, e.g. after UI automation disconnects. It now sends the content-changed event only while accessibility is enabled.
