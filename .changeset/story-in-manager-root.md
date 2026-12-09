---
"storybook-nitroui": minor
---

The on-device story now renders in the manager's React root instead of a second NitroUI root. This removes React's "multiple renderers concurrently rendering the same context provider" warning while args change quickly. `StoryCanvas` lays the story out in whatever space its `layout` gives it, so a custom manager can place it anywhere, a flex cell included. Stories now see the manager's React contexts.

Breaking: `setCanvasInsets`, `setCanvasBottomInset`, `setCanvasHorizontalInsets`, `canvasInsets` and `CanvasInsets` are removed; give `StoryCanvas` a `layout` instead. On phones the sheets now slide over the story instead of pushing it up.
