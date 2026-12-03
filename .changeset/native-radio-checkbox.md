---
'storybook-nitroui-controls': minor
'storybook-nitroui': minor
---

Radio and check controls use native widgets. `storybook-nitroui-controls` adds `RadioGroup` and `CheckboxGroup`: Material 3 radio buttons and checkboxes on Android, and rows with SF Symbol radio and checkbox marks on iOS, which has neither widget. The `radio` and `check` controls use them instead of the trailing-checkmark rows on iOS and text glyphs on Android. Apps need a native rebuild.
