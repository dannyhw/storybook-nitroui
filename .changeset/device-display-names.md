---
"storybook-nitroui": patch
---

Show devices by name instead of by simulator UDID or adb serial. When a device connects, Storybook looks up its name ("iPhone 18 Pro", the AVD name or the phone model on Android) and shows it as "iPhone 18 Pro · iOS" in the web preview header and device picker, the `nitroui-list-devices` MCP tool and the `nitro-storybook test` header, with the ID in a tooltip. A device shows its ID while the lookup runs, or when the lookup fails or cannot tell which device it is, such as a phone launched from Xcode without a UDID in its server URL. `GET /storybook-nitroui/api/devices` adds a `name` field, and `label` keeps the ID. `nitro-storybook test --device` also accepts a device name, as long as only one connected device has it.
