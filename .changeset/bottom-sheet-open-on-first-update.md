---
"storybook-nitroui-containers": patch
---

`BottomSheet` now opens in its first update instead of mounting closed and opening right after its first layout. The sheet's content was laid out at 0 by 0 when it opened in its first update because the story rendered in a second NitroUI root inside the manager's layout tree; the story now renders in the manager's root, so that no longer happens.
