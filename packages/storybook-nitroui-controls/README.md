# storybook-nitroui-controls

Native controls for [NitroUI](https://nitro-ui.com) apps: switch, slider, stepper, segmented control,
select menu, multi-select, radio and checkbox groups, date picker, color well, a monospace code editor and a file picker. Each component renders the platform
widget (UIKit on iOS, Material 3 on Android) as a Nitro view, and sizes itself.

Storybook for NitroUI uses them in its controls panel, but they work in any NitroUI 0.3.0 app.

## Install

The package is a NitroUI native module (`nitro.json`, `Package.swift`, `android/`). It must be a direct
`dependency` of the app (NitroUI does not link `devDependencies` or transitive dependencies).

```sh
bun add storybook-nitroui-controls
bun run nitro-ui prepare   # regenerates bindings and links the native code
```

Then rebuild the native app. Peer dependencies: `nitro-ui-renderer@0.3.0`, `react@19.3.0`, and the
`nitro-core` version that NitroUI 0.3.0 pins.

## API

All components are controlled: pass `value` and update it in the change callback. The widget keeps the
user's value while the owner answers, so an owner that updates `value` asynchronously (Storybook's args
update after the story re-renders) does not make it jump back first. If the owner does not accept a change
(`value` still differs 1 s after the last user change), the native widget is set back to `value`, like a
controlled React DOM input. All values are plain JS values. Every component also accepts the shared NitroUI
view props (`layout`, `style`, `gestureRecognizers`) and `disabled`. `Switch` and `Slider` take an
`accessibilityLabel` for VoiceOver, TalkBack and UI automation, since nothing else names them.

```ts
type Option = { label: string; value: string }

<Switch value={boolean} onValueChange={(v: boolean) => void} disabled? accessibilityLabel?={string} />

<Slider value={number} min={number} max={number} step?={number}
        onValueChange={(v: number) => void} onSlidingComplete?={(v: number) => void} accessibilityLabel?={string} />

<Stepper value={number} min?={number} max?={number} step?={number} onValueChange={(v: number) => void} />

<SegmentedControl options={Option[]} value={string | undefined} onValueChange={(v: string) => void} />

<SelectMenu options={Option[]} value={string | undefined} placeholder?={string}
            onValueChange={(v: string) => void} />

<MultiSelect options={Option[]} value={string[]} onValueChange={(v: string[]) => void}
             presentation?={'menu' | 'chips'} placeholder?={string} />

<RadioGroup options={Option[]} value={string | undefined} onValueChange={(v: string) => void} />

<CheckboxGroup options={Option[]} value={string[]} onValueChange={(v: string[]) => void} />

<DatePicker value={number /* epoch ms */} mode={'date' | 'time' | 'datetime'}
            onValueChange={(v: number) => void} />

<ColorWell value={string /* #rrggbb or #rrggbbaa */} supportsAlpha?={boolean}
           presets?={string[]} onValueChange={(v: string) => void} />

<CodeEditor text={string} onTextChange={(v: string) => void} textColor?={number /* 0xRRGGBBAA */}
            fontSize?={number} disabled? readOnly? />

pickFile(opts?: { types?: string[]; multiple?: boolean }):
  Promise<{ uri: string; name: string; mimeType?: string; size?: number }[]>
```

```tsx
import { useState } from 'react'
import { Slider, Switch } from 'storybook-nitroui-controls'

function Example() {
  const [on, setOn] = useState(false)
  const [volume, setVolume] = useState(40)
  return (
    <>
      <Switch value={on} onValueChange={setOn} accessibilityLabel="Notifications" />
      <Slider value={volume} min={0} max={100} step={5} onValueChange={setVolume} accessibilityLabel="Volume" />
    </>
  )
}
```

Details:

- `Slider`: `onValueChange` fires while dragging, at most once per distinct (snapped) value.
  `onSlidingComplete` fires when the finger lifts. Without `step` the slider is continuous.
- `Stepper`: the buttons add or subtract `step` (default 1) and repeat while held; typed values are
  clamped to `min`/`max` but not snapped to `step`, like web Storybook's number control.
  `min`/`max` default to unbounded.
- `SegmentedControl`, `SelectMenu`: a `value` that matches no option shows no selection (segmented) or the
  placeholder (select). The callback always receives an option's `value`.
- `MultiSelect`, `CheckboxGroup`: the callback receives values in option order. Values that match no
  option are dropped.
- `RadioGroup`: a `value` that matches no option selects nothing. Tapping the selected option keeps it.
- `DatePicker`: the value is a timestamp in milliseconds, like web Storybook's date control. Editing the
  date keeps the time of day and editing the time keeps the date, in the device time zone.
- `ColorWell`: accepts `#rgb`, `#rgba`, `#rrggbb` and `#rrggbbaa`. The callback returns `#rrggbb` when
  the picked color is opaque and the current value has no alpha digits, otherwise `#rrggbbaa`. Without
  `supportsAlpha`, picked colors are made opaque. Preset swatches select a color on tap.
- `CodeEditor`: a multiline editor for JSON and code, with autocorrection, suggestions and smart
  punctuation off. It has no background or border, so draw the frame around it. `text` is applied while
  the editor is not focused; `onTextChange` reports user edits only. `readOnly` shows text to read,
  select and copy, at full opacity and without a keyboard (Cut and Paste are left out of the menu).
- `pickFile`: resolves with an empty array when the user cancels.

## Sizing

Every control sizes itself; no explicit `layout` width or height is needed. NitroUI 0.3.0 has no public
API for module views to report an intrinsic size (nitro-ui#894), so this package works around it:

- iOS: `LayoutNode(measure:)` is internal to the renderer, so each view installs a measure callback on its
  node through the public NitroLayout C API (`NLSetMeasureCallback`) and marks it dirty
  (`NLMarkDirty`) when its content changes. See `ios/LayoutMeasurer.swift`.
- Android: `ViewState(view, measure)` is public, so views pass a `LayoutNode.Measure`
  (`android/.../ContentMeasure.kt`).

Sizes:

| Control | Width | Height |
|---|---|---|
| Switch, Stepper, DatePicker | intrinsic | intrinsic |
| SegmentedControl, SelectMenu | intrinsic, up to the offered width | intrinsic |
| Slider | the offered width (200 when unconstrained) | intrinsic |
| MultiSelect, ColorWell | the offered width; chips and swatches wrap | grows with the rows |
| RadioGroup, CheckboxGroup | the offered width | one row per option |
| CodeEditor | the offered width | grows with the text; set `maxHeight` to cap it, and it scrolls inside |

Like any NitroUI view, a control in a column with the default `alignItems: 'stretch'` is stretched to the
column's width. Put it in a row, or set `alignSelf`, to keep the intrinsic width.

If a future NitroUI release changes these internals and controls collapse to zero size, give them an
explicit `layout={{ width, height }}` until this package is updated.

## Platform differences

| Control | iOS | Android |
|---|---|---|
| Switch | `UISwitch` | M3 `MaterialSwitch` |
| Slider | `UISlider` (selection haptic per step) | M3 `Slider` with a floating value label (haptic tick per step) |
| Stepper | decimal-pad `UITextField` (keyboard toolbar with +/- and Done) and `UIStepper` | outlined `TextInputLayout` between filled tonal - and + buttons |
| SegmentedControl | `UISegmentedControl` | M3 segmented buttons (`MaterialButtonToggleGroup`, outlined, single selection) |
| SelectMenu | gray `UIButton` with a pull-down `UIMenu` (single selection, checkmark) | M3 exposed dropdown menu (outlined, read-only) |
| MultiSelect `menu` | `UIMenu` whose items keep the menu open (`keepsMenuPresented`, iOS 16+) | exposed dropdown field opening a checkable `ListPopupWindow` that stays open |
| MultiSelect `chips` | capsule `UIButton`s (gray, tinted with a checkmark when on); iOS has no chip | M3 filter `Chip`s in a `ChipGroup` |
| RadioGroup | plain `UIButton` rows with an SF Symbol mark (`circle`, `circle.inset.filled` when selected); iOS has no radio button | M3 `MaterialRadioButton`s |
| CheckboxGroup | plain `UIButton` rows with an SF Symbol mark (`square`, `checkmark.square.fill` when checked); iOS has no checkbox | M3 `MaterialCheckBox`es |
| DatePicker | `UIDatePicker`, compact style (calendar or time wheel in a popover) | tonal buttons with the date and time, opening `MaterialDatePicker` and `MaterialTimePicker` |
| ColorWell | `UIColorWell` (system picker: grid, spectrum, sliders, hex, eyedropper, opacity) plus preset swatches | our own picker in a `MaterialAlertDialog` (saturation and brightness square, hue and alpha tracks, hex field, presets) plus preset swatches; Android has no system color picker |
| CodeEditor | `UITextView` in Menlo | `EditText` in the `monospace` typeface |
| pickFile | `PHPickerViewController` when every type is `image/*` or `video/*`, otherwise `UIDocumentPickerViewController`. Files are copied into the temporary directory and returned as `file://` URLs | Photo Picker for image or video types, otherwise the system document picker (`OpenDocument`). Returns `content://` URIs and takes a persistable read grant when the provider allows it |

Other notes:

- Neither platform needs a permission or an Info.plist or manifest entry: PHPicker and the Android Photo
  Picker run out of process.
- `pickFile` types accept MIME types (`application/pdf`), wildcards (`image/*`) and extensions (`.json`).
- Android widgets live inside a small `FrameLayout`, because NitroUI's `ViewState` replaces the root view's
  background drawable. Tonal buttons are built from theme colors because a module compiled into the NitroUI
  runtime library cannot ship its own style resources. The app theme must be a Material 3 theme (the
  NitroUI template's `Theme.Material3.DayNight.NoActionBar` is).
- There are no accessibility props in NitroUI yet (nitro-ui#838). The native widgets keep their own
  accessibility (labels, traits, values).

## Demo

`storybook-nitroui-controls/demo` exports `ControlsDemo`, a screen with every control and its live value.
Mount it as any screen:

```tsx
import { ControlsDemo } from 'storybook-nitroui-controls/demo'
registerApp(ControlsDemo)
```

`example/` is a minimal NitroUI app that shows it. It is not a workspace member; it resolves NitroUI and
React through this package's `node_modules`:

```sh
bun install                    # at the repository root
cd packages/storybook-nitroui-controls/example
./link.sh                      # links node_modules/storybook-nitroui-controls -> ../..
export NITRO_DEV_SERVER_URL=http://localhost:8091   # optional: another port than the default 8081
../node_modules/.bin/nitro-ui start                 # dev server; press i or a
../node_modules/.bin/nitro-ui ios --device <simulator UDID>
../node_modules/.bin/nitro-ui android --device <adb serial>
```

## Development

Specs live in `src/specs/*.nitro.ts`. After changing one, run `bun run specs` (Nitrogen) or
`nitro-ui prepare` in an app, then update `ios/Hybrid*.swift` and `android/.../Hybrid*.kt`.
