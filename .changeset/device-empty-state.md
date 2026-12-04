---
'storybook-nitroui': patch
---

The device says when there is nothing to show, instead of a blank sidebar and canvas. With no stories (the `stories` globs match nothing, or the files export none), the sidebar shows web's "Oh no! Your Storybook is empty" reasons and the canvas says how to add a story, naming the project's own main config file. This also happens when the last story file is deleted while Storybook runs, and the first story added afterwards opens by itself. When the tag filter hides every story, the sidebar says "No stories found" with a "Clear filters" button, as on web, also while searching.
