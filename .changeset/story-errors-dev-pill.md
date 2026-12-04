---
"storybook-nitroui": patch
---

Keep a story's render errors out of NitroUI's dev error pill. The canvas already shows them, as web Storybook's preview does, so they no longer leave a pill over the bottom bar and the addons sheet, or carry it to later stories. The canvas error card, with its symbolicated stack, is now where they show on device; NitroUI's source card and open-in-editor are no longer offered for them. They still go to the native log, and other console errors and build errors still show in the pill.
