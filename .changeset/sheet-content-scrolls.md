---
"storybook-nitroui-containers": patch
"storybook-nitroui": patch
---

Scroll views inside a `BottomSheet` now scroll at every detent on iOS and Android, instead of raising the sheet to its full height first. At the top of their content, dragging down still lowers the sheet, and the header still drags it up and down.
