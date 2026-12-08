---
'storybook-nitroui': patch
'storybook-nitroui-containers': patch
---

Fix manager layout changes being dropped right after the story canvas laid itself out, which left a `BottomSheet` that was open in its first update with its content at 0 by 0. `BottomSheet` no longer mounts closed and opens on the next tick.
