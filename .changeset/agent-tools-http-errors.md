---
'storybook-nitroui': minor
---

Make the device tools work from Storybook's `storybook tools nitroui <tool>` CLI, so an agent can drive the device without an MCP session. The `nitroui` toolset is now registered from the framework's `services` preset, and when it runs outside `storybook dev` it reaches the device through the HTTP API. The HTTP API lists its routes at `GET /storybook-nitroui/api`, adds `GET /api/state` and `clear=true` on `/api/actions`, and its errors now say what to fix: 400 for a body that isn't JSON or has an unknown field, 404 for a device selector that matches nothing, 409 while tests run, and 503 with the command to run when no device is connected. `nitro-storybook status` prints each Storybook's MCP URL, and the device tools and the MCP instructions name the project root.
