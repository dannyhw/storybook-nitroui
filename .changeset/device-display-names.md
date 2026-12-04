---
"storybook-nitroui": patch
---

Show devices by name instead of by simulator UDID or adb serial. When a device connects, Storybook looks up its name ("iPhone 18 Pro", the AVD name or the phone model on Android) and shows it as "iPhone 18 Pro · iOS" in the web preview header and device picker, the `nitroui-list-devices` MCP tool and the `nitro-storybook test` header, with the ID in a tooltip. `GET /storybook-nitroui/api/devices` adds a `name` field, and `label` keeps the ID. `nitro-storybook test --device` also accepts a device name.
