---
'storybook-nitroui': patch
---

Stories with a `play` function render on the device instead of failing with "Property 'window' doesn't exist". The device skips the play function (core's `autoplay` off, as in web's embed mode), and the render API, MCP tools and `nitro-storybook test` report the skip as a warning (`RenderResult.warnings`).
