---
'storybook-nitroui': minor
---

`nitroui-screenshot` returns its image to the model in points (dp on Android) instead of device pixels, about a ninth of the image tokens on a 3x iPhone. The saved PNG, the HTTP screenshot and test baselines stay at full resolution.
