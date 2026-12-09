---
"storybook-nitroui": patch
---

The phone manager keeps a closed sheet's content hidden with React's `Activity`, so the sidebar and the addon panel render only when idle while closed: they no longer delay the first story at launch (about 660 ms of rendering before the first story on an Android emulator, now about 300 ms) or a story switch. The addon panel keeps a tab mounted after its first visit, so switching tabs no longer recreates the panel's native views. The story tree's dev-only slow-row warning is skipped for the first, cold bind of every row type, not only the first row.
