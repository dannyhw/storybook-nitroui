---
"storybook-nitroui-controls": patch
---

Fix the Android segmented control truncating its labels. Its equal-width segments now share the full width they are offered, and the Material buttons' 24dp side padding shrinks to fit the widest label. If a label still can't fit, it wraps onto a second line instead of being ellipsized.
