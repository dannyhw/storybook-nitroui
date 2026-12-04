---
'storybook-nitroui': minor
---

Resolve story ids before they reach the device. The MCP tools, `POST /api/render`, `GET /api/screenshot` and
`nitro-storybook --story` accept a story id, a `Title/Name` path (export or display name), a component (its
first story) or the end of one id from a component boundary (`eventcard--sold-out`), and answer an unknown
id with the closest ids (HTTP 404) instead of leaving the device on core's missing-story error. While a story
file fails to index, ids resolve against the last good index, and exact ids pass through. The device also
reads its current story from core's selection store, so after a missing story, selecting the previous one
renders it again instead of reporting "rendered" for nothing, and args and globals no longer wait 15 s for a
story that has left the index.

**Behaviour change:** `nitro-storybook --story` no longer matches any part of an id. `--story prim` used to
open the first id containing `prim`; it now fails with the closest ids, before the app is stopped. Pass an
id, `Title/Name`, a component, or the end of an id from `--` (`button--primary`).

A test of a story that is already open no longer passes when the story throws after mounting: the device
resets its args before remounting it, so the remount's errors are the ones reported.

`nitroui-list-stories` and `nitro-storybook test --stories` also match the end of an id from a component
boundary, or of a component id or title, so `eventcard` lists the `components-eventcard--*` stories. Such a
match doesn't run a story that lacks the `test` tag.
