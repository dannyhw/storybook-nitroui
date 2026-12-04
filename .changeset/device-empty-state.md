---
'storybook-nitroui': patch
---

The device says when there is nothing to show, instead of a blank sidebar and canvas. With no stories (the `stories` globs match nothing, or the files export none), the sidebar shows web's "Oh no! Your Storybook is empty" reasons and the canvas says how to add a story, also when the last story file is deleted while Storybook runs. When the tag filter hides every story, the sidebar says "No stories found" with a "Clear filters" button, as on web. Core's `showNoPreview()` now shows a "No preview" message instead of a blank canvas.
