---
'storybook-nitroui': patch
'storybook-nitroui-controls': patch
---

Story errors on the device read like web Storybook's error page. The first line of the message is the heading; below it comes the rest of the message or the stack, so the message no longer appears twice. Stack frames are mapped from the hashed `nitro:///<hash>.js` bundle to source files through the dev server's `/symbolicate`, the endpoint NitroUI's own error sheet uses, and only the project's frames are listed, including source outside the Storybook root in a monorepo, with a count of the framework frames left out. The card scrolls, and its detail is monospace text you can select and copy. The HTTP API (`errors[].stack`), MCP and `nitro-storybook test` get the same mapped frames; the test runner prints up to three under each failure. `CodeEditor` from `storybook-nitroui-controls` has a new `readOnly` prop for selectable text without a keyboard.
