---
"storybook-nitroui-containers": patch
"storybook-nitroui": patch
---

On Android, dragging a dismissible `BottomSheet` without a collapsed detent more than halfway below its lowest detent now dismisses it, as on iOS, instead of snapping back. The Android drag handle is 22dp tall, like iOS's header, instead of Material's 48dp, so the content starts closer to the top. In the phone manager, the whole bottom bar up to the right-hand buttons opens the navigation sheet, not just the story name.
