---
'storybook-nitroui': patch
'storybook-nitroui-controls': patch
---

Name the boolean and range controls after their arg for VoiceOver, TalkBack and UI automation, as web Storybook does, so the switch reads "disabled, off" instead of "0". `Switch` and `Slider` take an `accessibilityLabel`.
