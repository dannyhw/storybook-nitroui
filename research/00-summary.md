# Phase 1 summary: is a nitro-ui Storybook feasible?

**Yes**, with caveats. Details are in `01-core-storybook.md`, `02-react-native-storybook.md` and `03-nitro-ui.md`.

## Which "nitro-ui"

`margelo/nitro-ui` is a different project: a renderer that replaces React Native, so it can't host
React Native story content. This project targets `react-native-nitro-ui` (`dannyhw/react-native-nitro-ui`, 0.9.x):
23 native components built as Nitro HybridViews, using SwiftUI/UIKit on iOS and Compose with Material 3 on Android.
The local `../nitro-ui` checkout is on a stale branch (0.4.1). Use `origin/main`.

## Proposed architecture

```
user app
 └─ @storybook/react-native (kept as-is: PreviewWithSelection subclass, Metro withStorybook,
    storybook.requires, websocket channel; liteMode on)
     └─ CustomUIComponent = storybook-nitroui
         ├─ chrome: story list + search (ListItem/FlashList), globals toolbar (menus),
         │          BottomSheet / Popover hosting addon panels
         ├─ controls addon: rewritten for parity with web (same channel events)
         └─ story view: plain RN view, rendered by RN Storybook's StoryView
```

- Core args logic needs no browser and is reused unchanged: StoryStore, ArgsStore, GlobalsStore, prepareStory,
  inferControls, `include`/`exclude`, `mapping`, `if`.
- What's ours: the UI shell, a controls panel that matches web, a globals toolbar, and native
  backgrounds/viewport.
- nitro-ui should be an **optional peer**, with a pure-RN fallback for apps below its version floor.

## Controls: what to match vs what nitro-ui has

| Web control | Web behaviour to match | nitro-ui |
|---|---|---|
| boolean | switch; "Set" button when undefined | native |
| number | clamps to min/max, step | needs work |
| range | slider with min/max/step | native |
| text | debounced | native |
| text, multiline | | needs work |
| select / radio / inline-radio | labels record; JS key order | native / iOS shows radio as a menu |
| check / inline-check | | native |
| multi-select | | **gap** |
| date | returns epoch ms (RN Storybook wrongly sends a Date) | native |
| color | presetColors, 200 ms debounce | **gap**: build swatches, or upstream a ColorPicker |
| object | tree view + raw JSON | **gap**: build in RN |
| file | blob URLs | **gap**: likely out of scope on device |

Also ship CLI-template defaults that core doesn't provide: matchers for `/(background|color)$/i` and `/Date$/i`.

## Gaps in RN Storybook we'd fix

- Globals and the toolbar UI (`globalTypes`)
- `if` conditions on globals
- Per-arg reset
- Description and default columns
- Debouncing
- Number min/max outside sliders
- Radio labels given as a record
- Hooks like `useArgs`/`useGlobals` inside panels

## Main risks (biggest first)

1. **nitro-ui's version floor:** RN ≥ 0.88 with the New Architecture, Expo SDK 58 dev builds only, Android
   compileSdk 37 / AGP 9.1, and Material 3 beta forced onto the whole app. This applies even if Storybook is
   meant to be dev-only.
2. **Excluding it from Release builds:** autolinking puts it in Release unless the app opts out per platform.
   Needs a spike.
3. **Modal BottomSheet:** it always dims the story, its detent can't be set from JS, and it has no keyboard
   handling. Live editing with the story visible may need upstream changes, or a non-modal panel.
4. **Control gaps:** color, multi-select and object (see the table).
5. **Semi-internal Storybook APIs:** pin `storybook` to an exact version. Argument inference depends on a Metro
   docgen plugin. A play function's `{ mount }` argument is detected through `Function.toString()`, which may
   not return source on Hermes.
6. **nitro-ui is young:** five weeks old, one maintainer, with navigation fixes from Dec 1–2 still unreleased.

## Suggested next steps

1. **Spike in nitro-ui's `example/` app:** it already runs on-device Storybook with 23 stories. Swap in a minimal
   `CustomUIComponent` built from nitro-ui (list + sheet + a few controls) to prove composition, sheet UX and
   the keyboard.
2. **Spike excluding nitro-ui from Release builds:** dev-only autolinking on iOS and Android.
3. **Decide the controls panel UX:** sheet with detents vs split view vs Popover, so the story stays visible
   while editing.
4. **Write the controls spec:** derive it from `01-core-storybook.md` §2 as the parity checklist.
