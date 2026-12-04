---
'storybook-nitroui': patch
'storybook-nitroui-containers': patch
---

Expose the manager's icon buttons, text buttons and addon tabs to VoiceOver, TalkBack and UI automation, with web Storybook's labels ("Open navigation menu", "Enter full screen", "Open addon panel", "Reset controls", "Tag filters", "Clear search", …) and the tabs' selected state. `storybook-nitroui-containers` adds an `Accessible` view that sets an accessibility label, role and state natively.
