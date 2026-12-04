---
'storybook-nitroui': patch
---

Resolve story ids before they reach the device. The MCP tools, `POST /api/render`, `GET /api/screenshot` and
`nitro-storybook --story` accept a story id, a `Title/Name` path, a component (its first story) or the end of
one id (`button--primary`), and answer an unknown id with the closest ids (HTTP 404) instead of leaving the
device on core's missing-story error. The device also reads its current story from core's selection store,
so after a missing story, selecting the previous one renders it again instead of reporting "rendered" for
nothing, and args and globals no longer wait 15 s for a story that has left the index.
