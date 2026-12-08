---
"storybook-nitroui": patch
---

The on-device story now renders in the manager's React root instead of a second NitroUI root. This removes React's "multiple renderers concurrently rendering the same context provider" warning while args change quickly, and `StoryCanvas` now lays the story out in whatever space its `layout` gives it, so a custom manager can place it in a flex cell without `setCanvasInsets`. Stories now see the manager's React contexts.
