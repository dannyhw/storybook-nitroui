# storybook-nitroui-containers

Native container views for [storybook-nitroui](../../README.md), built as a NitroUI native module package
(Nitro view specs with Swift and Kotlin implementations, React components on top):

- **`BottomSheet`**: a non-modal sheet with collapsed, medium and large detents that hosts any NitroUI children.
  The screen behind it stays visible and interactive at collapsed and medium.
- **`PreviewContainer`**: overrides the environment (color scheme, layout direction, text size, locale, viewport)
  for its subtree only, like Xcode Previews variants or Compose `@Preview`.
- **`Accessible`**: a view with an accessibility label, role (button, tab, tab list) and state, for icon-only
  buttons and tabs that VoiceOver, TalkBack and UI automation should see. NitroUI's `View` has no such props yet.
- **`VectorIcon`**: draws SVG paths natively (`CAShapeLayer` on iOS, `Path` on Android), for icon sets such as
  `@storybook/icons`.

Targets NitroUI `0.4.0` (`nitro-ui-renderer`, `nitro-core` pinned by `nitro-ui-cli`).

## Install

Add the package to the app's **`dependencies`** (NitroUI only links native modules that are direct dependencies),
then let `nitro-ui prepare` (run by `bun install`) generate the bindings and link the native code:

```jsonc
// app package.json
"dependencies": { "storybook-nitroui-containers": "workspace:*" }
```

No Info.plist, manifest or Gradle changes are needed. On Android the Kotlin sources compile into NitroUI's runtime
library, which already depends on Material Components 1.14.

## `BottomSheet`

```tsx
import { BottomSheet, type SheetDetent } from 'storybook-nitroui-containers'

const [detent, setDetent] = useState<SheetDetent>('medium')
const [covered, setCovered] = useState(0)

<View layout={{ flex: 1 }}>
  <View layout={{ flex: 1, paddingBottom: covered }}>{/* story canvas */}</View>
  <BottomSheet
    open={open}
    detents={['collapsed', 'medium', 'large']}
    detent={detent}
    onDetentChange={setDetent}
    onDismiss={() => setOpen(false)}   // optional; without it the sheet cannot be dragged away
    title="Controls"
    onCoveredHeightChange={setCovered}
  >
    <ScrollView layout={{ flex: 1 }}>…</ScrollView>
  </BottomSheet>
</View>
```

- The sheet **fills its parent** (absolute, all edges 0), so render it as the last child of a full-size container.
  Touches outside the sheet panel pass through to the views behind it.
- `detent` is controlled: changing it animates the sheet; a drag reports the new detent through `onDetentChange`.
  If the prop does not change, the sheet stays where the user dragged it.
- `dismissOnDimTap` (with `onDismiss`): tapping the dimmed area behind the large detent closes the sheet instead
  of lowering it. Android sheets have no dimmed area.
- `mediumFraction` (default 0.5, clamped to 0.2 to 0.9): the medium detent's height as a fraction of the parent.
- `backgroundColor`: the panel's color, instead of the platform's sheet background.
- `onCoveredHeightChange(points)` reports how much of the parent's bottom the sheet covers, including the keyboard
  when a text input inside the sheet has focus; 0 when closed. Use it as the canvas's bottom inset.
- Children are laid out at the content area's size (below the header, above the home indicator or keyboard).
  The content grows before the sheet rises and shrinks after it settles lower, so no gap shows while it moves.
  Scroll views inside the content scroll at every detent, and at the top of their content dragging down lowers
  the sheet. The header and content that doesn't scroll drag the sheet up and down.
- While a text input inside the sheet has focus, a tap or a drag anywhere else (elsewhere in the sheet, on the
  views behind it) hides the keyboard, and so do dragging, collapsing and closing the sheet. Single-line inputs
  show a Done return key that hides it. Touches on a text input move the caret or the focus instead.
  TODO: NitroUI 0.4 has no `keyboardDismissMode`, return-key event or return key type for `TextInput`, so the
  sheet does this natively for its own inputs.
- The native sheet mounts closed and applies `open` right after its first layout.
  TODO: the children of a sheet that is open in its first update are laid out before the sheet has a size, and
  that layout does not recover. It is not yet known whether NitroUI or the native sheet causes it (#64).

| | iOS | Android |
|---|---|---|
| Implementation | Embedded `UIView` sheet (`BottomSheetView`): spring animations, rubber banding, velocity projection, grabber, `.systemBackground` | Material 3 **standard** (non-modal) bottom sheet: `CoordinatorLayout` + `BottomSheetBehavior` (`fitToContents = false`, `halfExpandedRatio = 0.5`), `BottomSheetDragHandleView`, `colorSurfaceContainerLow` |
| collapsed / medium / large | header + 30pt + home indicator / 50% of the parent / safe area top + 10pt | `peekHeight` / `STATE_HALF_EXPANDED` / `STATE_EXPANDED` at the status bar + 8dp |
| Behind the sheet | Interactive at collapsed and medium. Large dims it (25% black); tapping the dim lowers the sheet | Never dimmed, always interactive (M3 standard sheets have no scrim) |
| Keyboard | Lifts the sheet when an input **inside** it has focus, with the keyboard's curve | Same, from the IME window inset (NitroUI activities are edge to edge). While such an input has focus the window uses `adjustResize`, so Android does not also pan it, and Material's own IME callback on the sheet is removed |
| Keyboard dismissal | Window-level tap and pan recognizers that never cancel other touches | The sheet layout fills the screen above the content behind it and watches touches in `dispatchTouchEvent` |
| `onCoveredHeightChange` timing | When the sheet starts moving to a new resting height | When a drag settles (Material does not expose the target state); immediately for prop changes |
| Excluded detents | Not reachable | Material always has three positions; settling on an excluded one snaps to the nearest allowed one |

### Why not NitroUI's own sheet or `UISheetPresentationController`

- NitroUI's sheets are stack routes with `presentation: 'modal'`: a presented page sheet on iOS
  (`HybridNavigationScreen`, no `largestUndimmedDetentIdentifier`) and a `BottomSheetDialogFragment` with a scrim on
  Android (`ModalSheet.kt`). They are always modal and dimmed and only exist as navigation routes (nitro-ui#896),
  so there is nothing to wrap.
- A presented `UISheetPresentationController` with `largestUndimmedDetentIdentifier = .medium` would work for
  touches, but it occupies the window's single presentation slot: any story that presents a NitroUI modal screen,
  an alert or the dev error sheet while the controls sheet is open would fail to present, and React children
  would live in a different view controller outside the host view's subtree. An embedded sheet keeps renderer-owned
  children as plain subviews of the host (the same ownership model as `nitro-ui-glass`), works identically on
  both platforms, and leaves presentation to the story.

## `Accessible`

```tsx
import { Accessible } from 'storybook-nitroui-containers'

<Accessible
  accessibilityLabel="Enter full screen"
  accessibilityRole="button"
  gestureRecognizers={tap}
  layout={{ width: 36, height: 36, alignItems: 'center', justifyContent: 'center' }}
>
  <VectorIcon paths={…} />
</Accessible>
```

- With an `accessibilityLabel` the view is one element (`isAccessibilityElement` on iOS, a focusable node with a
  `contentDescription` on Android) and its children are hidden from assistive technologies. Without one it is a
  plain container.
- `accessibilityRole`: `'button'` (`.button` trait, `android.widget.Button`), `'tab'` (`.button` trait inside a tab
  list, `ActionBar.Tab` like Material's `TabLayout`), or `'tabList'` for the tabs' container (`.tabBar` trait,
  `TabWidget`), so VoiceOver reads "Tab, 1 of 3".
- `accessibilityState={{ selected, disabled }}` and `accessibilityValue` (read after the label; Android's
  `stateDescription`).
- Activation goes through the view's tap recognizer: VoiceOver taps the element's centre, and on Android NitroUI's
  tap recognizer makes the view clickable, which TalkBack's double-tap uses.
- It takes the shared view props (`layout`, `style` without `boxShadow`, `gestureRecognizers`).

## `VectorIcon`

```tsx
import { VectorIcon } from 'storybook-nitroui-containers'

<VectorIcon
  viewBox={[0, 0, 14, 14]}
  paths={[{ d: 'M1 2h12v1H1zM1 6.5h12v1H1zM1 11h12v1H1z' }]}
  color={0x2e3438ff}
  size={14}
/>
```

- `paths` take SVG path data with every command, arcs included. `normalizeSvgPath` turns them into absolute
  `M`, `L`, `C` and `Z` commands in JavaScript once per string, so the native side only parses those.
- A path can have its own `color`, `fillRule` (`'nonzero'` or `'evenodd'`) and `clipTo` (the index of an earlier
  path to clip to), which is enough for multi-color logos.
- The paths are scaled uniformly to fit the view, keeping the `viewBox` aspect ratio. The view does not take
  touches, so it can sit inside any button.

## `PreviewContainer`

```tsx
import { PreviewContainer, usePreviewEnvironment } from 'storybook-nitroui-containers'

<PreviewContainer colorScheme="dark" layoutDirection="rtl" contentSizeCategory="ax2" locale="ar-EG"
                  width={375} height={667}>
  <Story />
</PreviewContainer>

function Story() {
  const { colorScheme, layoutDirection, fontScale, locale } = usePreviewEnvironment()
  …
}
```

- Each prop left unset inherits from the enclosing `PreviewContainer`, or from the app outside one.
- `width` / `height` set a fixed viewport, centred in the container and clipped by both the viewport and the
  container. Unset fills the container. `style` styles the container (canvas background), `viewportStyle` the viewport.
- `usePreviewEnvironment()` returns the resolved values (`colorScheme`, `layoutDirection`, `contentSizeCategory`,
  `fontScale` relative to iOS body text at `'l'`, `locale`). It is how NitroUI content adapts, because NitroUI's own
  views ignore most native overrides (below). Outside a container it returns the app's color scheme and defaults.

### Native mechanism

| Override | iOS | Android |
|---|---|---|
| Color scheme | `overrideUserInterfaceStyle` on the container | Override `Configuration.uiMode` night bits, kept on the container |
| Layout direction | `semanticContentAttribute` + `traitOverrides.layoutDirection` (iOS 17+) | `View.layoutDirection` on the container; children inherit it |
| Text size | `traitOverrides.preferredContentSizeCategory` (iOS 17+) | Override `Configuration.fontScale`, kept on the container |
| Locale | No per-view trait exists; JS context only | Override `Configuration` locale, kept on the container |
| Viewport | Fixed-size child view, centred, `clipsToBounds` | Same |

Android has no per-subtree `Configuration`: a view's `Context` is fixed when it is created, and NitroUI creates
every view with the activity context (`AndroidHost.context`) before React attaches it to a parent. So the container
keeps an override `Configuration` that native views can opt into:

```kotlin
// In a native view inside a PreviewContainer, e.g. on attach:
val context = PreviewEnvironment.configurationContext(view) // createConfigurationContext with the overrides
val unsubscribe = PreviewEnvironment.addListener { container -> restyle() }
```

### What NitroUI's own views honour

Checked with the demo on the iOS 27 simulator (iPhone 17) and the Android 15 emulator, plus the renderer source
(`HybridLabel`, `HybridTextInput`, `LayoutPropSetters`).

| | Color scheme | Layout direction | Text size | Locale |
|---|---|---|---|---|
| UIKit-backed views that use dynamic system colors (e.g. `nitro-ui-glass` `LiquidGlassView` with `colorScheme: 'system'`, any UIKit control such as `storybook-nitroui-controls`) | **iOS: yes** | iOS: UIKit's own mirroring only | iOS: if the view uses Dynamic Type | no |
| NitroUI `Text` | no: default color is a fixed black `0x000000ff` | no | no: fixed point size | no |
| NitroUI `View` colors (`style.background`, borders) | no: fixed RGBA values | no | n/a | n/a |
| NitroUI layout (flex rows, absolute offsets) | n/a | no: frames are always computed left to right | n/a | n/a |
| NitroUI `TextInput` | iOS: system text and placeholder colors follow it | no | no | no |
| Android views created by NitroUI | no (see above) | they inherit `View.layoutDirection`, but NitroUI positions them left to right | no | no |

Where NitroUI ignores an override, it is because it reads global state or bakes values in at creation. Upstream
changes that would fix each:

- **Colors** (nitro-ui#895): accept semantic/dynamic colors (`'label'`, `'systemBackground'`, Android theme
  attributes) in `processColor` and make `Text`'s default color dynamic (`UIColor.label` / `?android:textColorPrimary`).
  `overrideUserInterfaceStyle` would then reach NitroUI content without JS.
- **`useColorScheme`** reads the process-wide `Appearance`. A `ColorSchemeContext` (or reading the nearest host
  view's trait) would let `PreviewContainer` feed it per subtree.
- **Dynamic Type** (nitro-ui#893, #945): scale `Text`/`TextInput` fonts with `UIFontMetrics` and set
  `adjustsFontForContentSizeCategory`; on Android resolve `sp` against the view's own context.
- **RTL** (nitro-ui#879): a `direction` input to the layout engine (Yoga's `YGDirection`; Starlight has none),
  `start`/`end` layout props, and resolving direction from the nearest container's
  `effectiveUserInterfaceLayoutDirection` / `View.layoutDirection`.
- **Android Context**: let view factories receive the parent's `Context` (or keep a context stack while React
  creates a subtree) so views inside a container are created with a `ContextThemeWrapper` carrying the override
  `Configuration`. Until then night mode, font scale and locale cannot reach NitroUI-created Android views.
- **Locale**: no platform has a per-view locale for UIKit/Android views; format with `Intl` and the context's `locale`.

## Demo

`storybook-nitroui-containers/demo` exports `ContainersDemo`: a live screen (a tap counter and a `PreviewContainer`
around sample content) behind a `BottomSheet` whose content toggles dark mode, RTL, AX2 text and a 260 x 220
viewport, plus a text field for the keyboard and enough rows to scroll.

```tsx
import { ContainersDemo } from 'storybook-nitroui-containers/demo'
```

`example/` is a minimal NitroUI app that renders it. It shares this package's `node_modules` so the app and the
package resolve a single `nitro-ui-renderer`:

```sh
bun install                      # at the repo root
cd packages/storybook-nitroui-containers/example
sh scripts/link.sh               # links node_modules and the package itself
NITRO_DEV_SERVER_URL=http://localhost:8093 bun run nitro-ui start
NITRO_DEV_SERVER_URL=http://localhost:8093 bun run nitro-ui ios --device <simulator UDID>
adb reverse tcp:8093 tcp:8093 && NITRO_DEV_SERVER_URL=http://localhost:8093 bun run nitro-ui android --device <serial>
```

## Layout

```
src/specs/*.nitro.ts      Nitro view specs (NativeBottomSheet, NativePreviewContainer, NativeVectorIcon)
src/*.tsx                 React components and usePreviewEnvironment
src/svgPath.ts            SVG path normalization for VectorIcon
ios/                      Swift: BottomSheetView, VectorIconView, hybrid views
android/src/main/java/…   Kotlin: BottomSheetLayout (CoordinatorLayout), PreviewContainerLayout, VectorIconView, hybrid views
example/                  Minimal NitroUI app for manual verification
```

`nitrogen/generated/` is produced by `nitro-ui prepare` (or `bun run specs`) and is not committed.
