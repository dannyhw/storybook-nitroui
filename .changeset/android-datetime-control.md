---
'storybook-nitroui-controls': patch
---

Android: the date control is one tonal button ("May 12, 2024, 10:00 AM") instead of separate date and time buttons, whose time label wrapped over three lines in the Controls panel. In date-and-time mode a tap opens the Material date picker and then the time picker, seeded with the current time; cancelling the time step keeps the picked date with the old time. The label never wraps: in a narrow column the button drops its icon, then falls back to the short date format.
