# 03 — nitro-ui as the UI toolkit for nitro-ui-storybook

Research track: nitro-ui. Written 2026-12-02. Research only; nothing in the nitro-ui checkout was changed.

## 0. Read this first: which "nitro-ui"

- **The local checkout is `react-native-nitro-ui`** (`dannyhw/react-native-nitro-ui`): native SwiftUI/UIKit and Compose controls for **React Native**, as Nitro Hybrid Views. This is the library this report covers.
- **`github.com/margelo/nitro-ui` is a different project, not this checkout's upstream.** GitHub reports neither repo as a fork of the other, and the checkout has no `upstream` remote (`git remote -v` lists only `origin`). margelo/nitro-ui (created 2026-09-16, about 1.2k stars) is a complete React renderer and app framework (`nitro-ui-renderer`, `nitro-ui-navigation`, Lynx Starlight or Yoga layout, Static Hermes). It *replaces* React Native and ships an "RN → nitro-ui migration" skill. It cannot render ordinary React Native story components inside an RN app, so it does not fit this project as briefed. I did not research it further. Correct the brief if margelo's project was meant.
- **The checked-out branch is out of date.** `HEAD` is `docs/readme-component-screenshots` at `b531f1fb` (2026-10-31, `package.json` 0.4.1, 9 components). `origin/main` is `bc69ac21` (2026-12-02, 0.9.3 in CHANGELOG, 23 components). **Everything below describes `origin/main`**, which I read from a `git archive` export, not from the working tree. npm `latest` is **0.9.2** (`npm view`). 0.9.3 and the pending changesets (`.changeset/*.md`: navigation-bar containment, Android native-stack re-attach) are not published yet.

Paths below are relative to the nitro-ui repo root at `origin/main`.

## 1. Inventory

### 1.1 What it is built on

- Every control is a **Nitro Hybrid View**, specified in `src/components/<X>/<X>.nitro.ts`. The generated code is committed in `nitrogen/generated/` and the 27 entries are in `nitro.json`. Swift implements iOS and Kotlin implements Android. `NitroUiCore` is a C++ HybridObject (sizing engine, clock) in `cpp/`.
- **iOS:** mostly SwiftUI hosted in a per-control hosting controller (`ios/core/NitroSwiftUIHost.swift`). UIKit is used where SwiftUI falls short: `TextField` (`UITextField`/`UITextView`), `SearchField` (`UISearchTextField`), `BottomSheet` (`UISheetPresentationController`), `Popover` (`UIPopoverPresentationController`), `ContextMenu` (`UIContextMenuInteraction`), dialogs (`UIAlertController`), `Form` (`UICollectionView` `.insetGrouped`) and `ListItem` (`UIListContentView`).
- **Android:** Jetpack Compose with Material 3 1.5.0-beta02 (Expressive theme by default), Compose 1.12. Each control owns its own composition (`android/.../core/NitroComposeHost.kt`) unless it sits inside `<Host>`.
- Layout stays in Yoga. Controls measure themselves through a shared C++ sizing engine and report their size (`docs/architecture/sizing.md`, `docs/architecture/core.md`, `docs/DESIGN.md` §3.6).
- Controlled values go through an "event-count handshake": native paints at once and React stays the source of truth (`docs/DESIGN.md` §3.5).
- The full public API is in `etc/react-native-nitro-ui.api.md` (API Extractor report). The per-control docs, with prop tables, sizes and limits, are in `docs/components/*.md`.

### 1.2 Components (all exported from the package root, `src/index.ts`)

The "Since" column comes from the CHANGELOG. The README table still says "next" for 0.9.0 components, which is stale.

| Component | Key props / events | iOS | Android | Since | Parity notes |
|---|---|---|---|---|---|
| `Switch` | `value`/`defaultValue`, `onValueChange`, `disabled`, `tintColor` | SwiftUI `Toggle` (switch) | M3 `Switch` | 0.1 | full |
| `Slider` | `value`/`defaultValue`, `minimumValue`, `maximumValue`, `step`, `onValueChange` (≤1/frame), `onSlidingStart`, `onSlidingComplete`, `tintColor` | SwiftUI `Slider` | M3 `Slider` | 0.1 | iOS drags must start on the thumb; Android infers `onSlidingStart`; `fillWidth` |
| `Progress` | `value` (null = indeterminate), `variant` linear/circular/loading, `appearance` flat/wavy, `contained`, `tintColor`, `trackColor` | `ProgressView` | M3 progress/loading | 0.1 | iOS determinate circular spins; `trackColor`/wavy are Android-only |
| `Button` | `title`, `onPress`, `variant` filled/tonal/outlined/text/elevated, `size` small…xxlarge, `shape`, `systemImage` (iOS), `androidIcon` (Android), `tintColor`, `disabled` | SwiftUI `Button` + styles | the five M3 buttons | 0.1 | looks deliberately differ |
| `IconButton` | `accessibilityLabel` (required), `systemImage`/`androidIcon`, `variant` standard/filled/tonal/outlined, `size`, `width` (Android), `checked`/`defaultChecked`/`onCheckedChange`, `onPress` | icon-only `Button` / `Toggle(.button)` | M3 icon buttons / toggle forms | 0.9 | `width` is Android-only |
| `ButtonGroup` | `items: {id,title,systemImage,androidIcon,disabled,toggle,checked,defaultChecked}[]`, `onPress(id)`, `onCheckedChange(id,checked)`, `appearance` standard/connected, `labelStyle`, `overflowAccessibilityLabel` | bordered row / `ControlGroup` | M3 `ButtonGroup` + overflow | 0.9 | overflow needs iOS 16; connected iOS ignores variant/size/tint |
| `Stepper` | `value`/`defaultValue`, min/max/`step`, `onValueChange` | SwiftUI `Stepper` (hold-to-repeat) | two M3 tonal icon buttons | 0.9 | **no hold-to-repeat on Android**; draws no number |
| `SegmentedControl` | `options: string[]`, `selectedIndex`/`defaultSelectedIndex`, `onChange({index,value})`, `tintColor` | segmented `Picker` | connected M3 button group | 0.1 | iOS ignores `tintColor`; strings only |
| `Picker` | `options: string[]`, `selectedIndex`/default, `onChange({index,value})`, `variant` menu/wheel/radio, `label` | `Picker` `.menu`/`.wheel` | `ExposedDropdownMenuBox` / `ScrollField` / radio group | 0.1 | **`radio` falls back to a menu on iOS**; `label` is drawn only on Android; 280 dp Android field floor; no empty selection (junk index → first option) |
| `DatePicker` | `value`/`defaultValue: Date`, `onChange(Date)`, `mode` date/time/datetime, `variant` compact/inline/wheel, min/max, `tintColor` | SwiftUI `DatePicker` | M3 `DatePicker`/`TimePicker` + dialogs | 0.1 | Android `datetime` is two dialogs; no date wheel on Android; no locale/timeZone props |
| `Menu` | `title`, `group: {actions, sections}` (rows: `id,title,subtitle,checked,destructive,disabled,systemImage,androidIcon`; one submenu level), `onSelect(id)`, `primaryAction`, `onOpen`/`onClose` | SwiftUI `Menu` | `DropdownMenuPopup`, split button | 0.4 | **`onOpen`/`onClose` Android-only**; submenus are inline on Android |
| `ContextMenu` | wraps RN `children`; `group`, `onSelect`, `onOpen`, `onClose`, `title`, `disabled` | `UIContextMenuInteraction` | M3 menu at the finger | 0.7 | iOS lifts the view as the preview |
| `Chip` | `label`, `variant` filter/assist, `selected`/`defaultSelected`/`onSelectedChange`, `onPress`, icons | `Toggle(.button)` / capsule `Button` | M3 `FilterChip`/`AssistChip` | 0.6 | no `tintColor`; Android adds a check mark |
| `Checkbox` | `checked`/`defaultChecked`/`onCheckedChange`, `indeterminate`, `label`, `iosStyle` circle/square/switch | `Toggle` drawing SF Symbols | M3 `Checkbox`/`TriStateCheckbox` | 0.7 | iOS has no native checkbox |
| `AlertDialog`, `ConfirmationDialog` | `isPresented`, `onIsPresentedChange`, `title`, `message`, `actions: {id,title,role,disabled}[]`, `onAction`, `dismissible` | `UIAlertController` alert/actionSheet | M3 `AlertDialog` / `ModalBottomSheet` rows | 0.5 | strings only, no slot content |
| `TextField` | RN `TextInput` names: `value`/`defaultValue`, `onChangeText`, `onSubmitEditing`, `onFocus`/`onBlur`, `placeholder`, `multiline`, `secureTextEntry`, `keyboardType`, `returnKeyType`, `autoCapitalize`, `autoCorrect`, `maxLength`, `editable`; ref `focus`/`blur` | `UITextField`/`UITextView` | `BasicTextField(TextFieldState)` | 0.6 | **no font, colour, textAlign or autoFocus props**; undecorated |
| `SearchField` | same subset as `TextField` (no multiline/secure/returnKeyType) | `UISearchTextField` | M3 `SearchBarDefaults.InputField` | 0.7 | different heights (28 pt vs 56 dp) |
| `BottomSheet` | RN `children`; `isPresented`, `onIsPresentedChange`, `detents` (`fit`/`medium`/`large`/`{height}`/`{fraction}`), `onDetentChange` (drag only), `onDismiss`, `dismissible`, `showsGrabber`, `cornerRadius`, `containerColor`; no `style` | `UISheetPresentationController` `.pageSheet` | M3 `ModalBottomSheet` + RN root | 0.6 | **always modal and dimmed**; Android has 2 rest positions; iOS 15 treats `fit`/custom detents as `large` |
| `Tooltip` | anchor `children`, `isPresented`, `message`, `title`, ≤2 `actions`, `placement` | popover with SwiftUI content | M3 `TooltipBox` | 0.7 | no trigger, no timeout |
| `Popover` | `anchor` (RN), `children` (RN), `isPresented`, `onIsPresentedChange`, `onDismiss`, `maxWidth` (default 320) | `UIPopoverPresentationController` (own window) | Compose `Popup` + M3 `Surface` | 0.9 | does not follow an anchor that moves; Android keyboard handling only on API 30+ |
| `Form`, `Form.Section`, `Form.Row` | RN rows; Section `title`/`footer` (strings); Row `onPress`, `accessory` none/disclosure/checkmark, `selected`; Form `keyboardAvoidance` | `UICollectionView` `.insetGrouped` | RN `ScrollView` + Compose layer per section | 0.9 | **not virtualised**; no collapsible sections, swipe actions or reordering; on iOS a pressable row is several a11y elements |
| `ListItem` | `title`, `subtitle`, `value`, `accessory` none/disclosure, `systemImage`/`androidIcon`, `onPress`, `disabled` | `UIListContentView` | M3 `ListItem` content | 0.9 | one line per slot; `fillWidth`; recycles in FlashList/FlatList |
| `Host` | `children` (nitro-ui controls only) | plain `View` | one shared composition | 0.1 | Android-only optimisation; refuses RN views, `Chip`, `TextField`, `Checkbox`, `SearchField`, `IconButton` and the containers |

Non-components: `setMaterialTheme('expressive'|'baseline')` (Android, process-wide), `prewarm(names)`, `nitroUiCore` diagnostics (`src/index.ts`, `src/MaterialTheme.ts`).

Deliberately **not** provided (`docs/DESIGN.md` §5, D38: "never draw an imitation, which is why there is no toast"): toast/snackbar, colour picker, tabs/tab bar, navigation or toolbar container, split view/sidebar, outline/disclosure tree, virtualised list, file picker.

## 2. Mapping Storybook controls to components

| SB control | nitro-ui component | Fit | Gap / work |
|---|---|---|---|
| `boolean` | `Switch` (or `Checkbox`) | ✅ | none |
| `number` (min/max/step) | `TextField keyboardType="decimal-pad"/"numeric"` + optional `Stepper` | ⚠️ | No numeric field: parse and validate in JS. iOS `decimal-pad` has no minus key (iOS behaviour, not checked in nitro-ui); `numeric` maps to `.numbersAndPunctuation` (`ios/components/TextField/NitroUiTextEditing.swift:14`). `Stepper` shows no number and has no hold-to-repeat on Android. |
| `range` | `Slider` (+ an RN `Text` for the value) | ✅ | `step` is quantised natively; drag events ≤1/frame. Good match. |
| `text` | `TextField` | ✅ | Undecorated, so we draw the border. No `autoFocus` (issue #146). |
| multiline `text` | `TextField multiline` | ⚠️ | Grows with its text. Open issue #156: iOS centres text vertically in a tall box, and Android ignores `paddingHorizontal`. |
| `select` | `Picker` (menu) | ⚠️ | Takes `string[]` plus an index: map labels to values in JS. **No "no selection" state** (`docs/components/picker.md` ~l.84): add a "—" sentinel row for `undefined`. The Android field is ≥280 dp wide. |
| `multi-select` | — | ❌ | No multi-select. Options: `Menu` with `checked` rows (it closes after each pick), a `Chip` filter group, a `Checkbox` list, or a sheet with `Form.Row accessory="checkmark"` rows. |
| `radio` | `Picker variant="radio"` (Android) / `Form.Row accessory="checkmark"` (both) | ⚠️ | `radio` **renders a menu on iOS**. Checkmark rows in a Form give a consistent "radio" list on both platforms. |
| `inline-radio` | `SegmentedControl` | ⚠️ | Only fits about 2–5 short options (an over-wide row ellipsises on Android). Fall back to a `Chip` row or a `Picker`. |
| `check` | `Checkbox` list | ✅ | Labels are one line. |
| `inline-check` | `Chip` filter row (RN `flexWrap`) | ✅ | Chips are self-sized, so wrapping works (guess: not tested in the repo). |
| `color` (+ `presetColors`) | — | ❌ | No colour picker. iOS has `UIColorPickerViewController` / SwiftUI `ColorPicker`, so it could be added upstream for iOS. Android has no Material colour picker, and D38 implies upstream would refuse a drawn one. Build swatches and a hex/rgba `TextField` in RN, optionally iOS-native via a small local Nitro view. |
| `date` | `DatePicker mode="date"/"datetime"` | ✅/⚠️ | SB `date` stores a timestamp, so convert `Date` ↔ number. Android `datetime` is a date dialog then a time dialog. There is no "unset" date state. |
| time | `DatePicker mode="time"` | ✅ | — |
| `object` / JSON | `TextField multiline` + `JSON.parse` | ❌/⚠️ | **No monospace font prop** (`docs/components/text-field.md` Limits). There is no tree editor; web SB's JSON tree editor would have to be RN-built. Raw RN `TextInput` may be the better fit here. |
| `file` | — | ❌ | Not in scope for nitro-ui; would need expo-document-picker or similar. Low priority on device. |

UI chrome:

| Need | Component | Fit / gap |
|---|---|---|
| Story tree (hierarchical) + search | `SearchField` + `ListItem` rows (`accessory="disclosure"`, `value` for counts) in **FlashList/FlatList**; or `Form`/`Form.Section` per component group | ⚠️ No outline/tree or collapsible-section component (`docs/components/form.md` Limits: "no collapsible sections"). Expand/collapse and indentation are JS (indent with a wrapping `View` padding). `Form` is not virtualised (D45), so large story sets need FlashList + `ListItem`. ListItem is one line per slot (issue #147 asks for multi-line). |
| Addon-panel tabs | `SegmentedControl` | ⚠️ Fine for 2–4 tabs. More addons → `Picker`/`Menu`. No real tab bar. |
| Toolbar / globals (theme, backgrounds, viewport, locale) | `Menu` (sections, `checked` rows, `primaryAction`), `ButtonGroup` (toggles + overflow), `IconButton` | ✅ Good fit. Menu items are data, not views. On iOS `onOpen`/`onClose` never fire. Header-bar placement (react-native-screens `headerRight`) only works from the **unreleased** fix (`.changeset/navigation-bar-containment.md`), with issue #149 still open for iOS 27. |
| Toasts | — | ❌ By design (D38). `Tooltip` is anchored and app-opened; a toast must be RN-drawn. |
| Full-screen / detent bottom sheet hosting a panel | `BottomSheet detents={['medium','large']}` | ⚠️ Hosts arbitrary RN content (§3). **Always modal**: the story behind is dimmed and not interactive (`largestUndimmedDetentIdentifier = nil`, `ios/components/BottomSheet/HybridNitroUiBottomSheet.swift:337`; Android `ModalBottomSheet`). The current detent cannot be set from JS (reported only). |
| Dialogs (reset args, confirm) | `AlertDialog`, `ConfirmationDialog` | ✅ |
| Keyboard handling | `Form keyboardAvoidance` (default on) | ⚠️ Inside `Form` only. `BottomSheet` has no keyboard code on either platform (grep for keyboard/ime in its sources finds nothing). `TextField` is invisible to `TextInput.State`, so `Keyboard.dismiss()`, `keyboardShouldPersistTaps` and `keyboardDismissMode` do not affect it (text-field.md Limits). |

## 3. Composition

- **Native chrome around a normal RN story: yes.** Every nitro-ui control is an ordinary RN child; there is no native root or navigation container. The story preview is just an RN view the app lays out. The native parts are either leaf controls placed by Yoga or *presented* surfaces (sheet, popover, menu, dialog) in their own controller or window.
- **Native containers hosting RN children: yes, but only for specific components.**
  - A generated Nitro Hybrid View is a **leaf**. Children support is hand-built per component: on iOS `scripts/patch-nitrogen.mjs` (`CONTENT_CHILDREN_VIEWS` = BottomSheet, Popover, Form, FormSection, ~l.385) patches the generated `.mm` to mount children into a `contentView`. On Android there are hand-written `ViewGroupManager`s (`NitroUiBottomSheetViewManager.kt`, `NitroUiPopoverViewManager.kt`, `NitroUiContextMenuViewManager.kt`, `NitroUiHostViewManager.kt`). See `docs/DESIGN.md` §3.9.
  - RN-children containers: `BottomSheet`, `Popover` (anchor and content), `ContextMenu`, `Tooltip` (anchor), `Form`/`Section`/`Row`. Any new container we need (e.g. a non-modal sheet, a sidebar) needs the same patch and ViewGroupManager work, so it belongs upstream.
  - `Host` refuses RN children by design (`src/components/Host/HostChildren.ts`). It holds nitro-ui leaf controls only.
  - React context passes through, because children stay in the same React tree: on iOS the sheet adopts the Fabric content view, and on Android `NitroUiSheetRootView` is "React Native's `Modal` root, copied" (`docs/components/bottom-sheet.md`, Platform mapping).
- **Reverse (RN wrapping native): trivially yes.** Controls are Yoga leaves. Note D16: a measured size means a parent's `alignItems: 'stretch'` does not stretch a control, so use `alignSelf: 'stretch'`.
- **Gestures.** The sheet has its own touch root (iOS `NitroUiTouchRoot` / `RCTSurfaceTouchHandler`; Android its own `JSTouchDispatcher`/`JSPointerDispatcher`). `Form.Row onPress` yields taps that land on nitro-ui controls, but RN `Pressable`/`TextInput` inside a pressing row fire both (form.md). Android wheels (`Picker`/`DatePicker` `wheel`) take the vertical drag inside scrollers. **react-native-gesture-handler inside a sheet is untested** (guess: like RN `Modal` on Android, it needs its own `GestureHandlerRootView`). Third-party addon panels using RNGH or Reanimated are a risk. There is an open flaky report of a worklets-runtime SIGSEGV during BottomSheet/Popover suites (`docs/tasks/FOLLOWUPS.md` l.24).
- **Safe areas.** On iOS the sheet lays its content out inside the sheet's safe area (`viewDidLayoutSubviews`, `HybridNitroUiBottomSheet.swift:270-290`), so content does not reach under the home indicator. Whether `react-native-safe-area-context` reports 0 insets inside it is unverified (guess: yes). Android follows M3 `ModalBottomSheet` defaults.
- **Nested scrolling.** Android wires `rememberNestedScrollInteropConnection()` (`HybridNitroUiBottomSheet.kt:569-583`), so an RN `ScrollView` with `nestedScrollEnabled` hands its top-edge drag to the sheet. iOS sets `prefersScrollingExpandsWhenScrolledToEdge = true`. Harness test: "gives a ScrollView inside the sheet the sheet box" (`example/__tests__/BottomSheet.harness.tsx:503`). FlashList/`Form` inside a sheet is not explicitly tested (guess from grep).
- **Keyboard avoidance.** `Form` handles it on both platforms. `Popover` handles it (Android API 30+). `BottomSheet` does nothing; UIKit's own sheet behaviour applies on iOS (unverified). A Controls panel with text fields in a sheet must handle the keyboard itself, or nest a `Form` in the sheet (unverified combination).
- **Presentation conflicts.** On iOS an RN `Modal` on the *same screen* as an open sheet is refused by UIKit (bottom-sheet.md, "Where iOS presents from"). A story that opens an RN `Modal` while our panel sheet is up will not show it. The panel must close the sheet first. A push or a full-screen `Modal` over the sheet's anchor closes the sheet.

## 4. Requirements and consumer cost

- **React Native ≥ 0.88, New Architecture only**; Expo **SDK 58** dev builds. **Expo Go is not supported.** No config plugin is needed; autolinking does it (`README.md` Requirements/Installation; peers in `package.json`).
- `react-native-nitro-modules ^0.37.1`, which in practice means <0.38 (DESIGN §3.13). Nitro 0.37.1 needs a local patch for dropped Android ViewProps (`docs/upstream.md` N1, `cpp/NitroUiPropsCompat.hpp`).
- **iOS:** RN's `min_ios_version_supported` (15.1 on RN 0.88, `NitroUi.podspec`). Several features need iOS 16 (`fit`/custom detents, ButtonGroup overflow) and fall back on iOS 15.
- **Android:** minSdk 24, **compileSdk 37, AGP ≥ 9.1**. Compose compiler plugin = the app's Kotlin version (`android/build.gradle:2-15`). **Forces `material3:1.5.0-beta02` into the app's dependency graph**, which upgrades the app's own Material 3 to a beta (README Requirements).
- **Build-time and size cost: not measured anywhere in the repo** (no numbers in `CONTRIBUTING.md`, `docs/performance.md` or the X6 report). Guess: the Compose runtime and Material 3 add a few MB to an APK that does not already use Compose, plus a noticeable Kotlin/Compose compile step; on iOS it is about 23 Swift components with C++ interop. The consumer smoke matrix (Expo 58 / RN CLI 0.88, both platforms) was last ticked for the **0.1.0** tarball only (`CONTRIBUTING.md` "Consumer smoke tests" → Results).
- **Runtime cost:** Android, one Compose composition per control, 1.1–2.8× the memory of @expo/ui's shared host per instance (README Performance). That does not matter for a panel of ~10–30 controls.
- **Dev-only / optional dependency:**
  - JS side: `@storybook/react-native`'s `withStorybook` + `STORYBOOK_ENABLED` already strips Storybook JS from production bundles. nitro-ui is only imported from the Storybook UI.
  - Native side: **autolinking links nitro-ui into every build, including Release**, whether it is in `dependencies` or `devDependencies` (guess, from RN CLI behaviour). To keep it out of production, the app must opt out per platform: RN CLI `react-native.config.js` `dependencies['react-native-nitro-ui'].platforms.ios.configurations: ['Debug']` / `android.buildTypes: ['debug']`, or Expo autolinking `exclude` per build profile. This is unverified with Nitro's own registration (nitrogen autolinking, no RN `codegenConfig`). Guess: safe as long as no Release JS ever requires the package. It needs a spike.
  - **The compileSdk 37 / AGP 9.1 / Material 3 beta / RN 0.88 floor applies to the whole Android build even when the library is "dev only"**, because Gradle resolves one dependency graph. Excluding it via `buildTypes` would still affect debug builds.
  - A `peerDependency` with `peerDependenciesMeta.optional: true` plus a lazy `require` and a pure-RN fallback UI is the only way to make it truly opt-in for Storybook users.

## 5. Maturity

- **Tests are very thorough for its age.** About 708 on-device harness cases in 39 files (`example/__tests__/*.harness.tsx`), a conformance suite across all components, OS-level real-input e2e per control (`example/e2e/real-input/*.e2e.ts`), 29 Jest files (`src/__tests__`), native unit tests (`scripts/native-tests/`, sizing engine under ASan), render-count perf gates, and API Extractor checks. **Zero `TODO`/`FIXME` in `src/`, `ios/`, `android/src`, `cpp/`.**
- **Churn is high and the project is young.** First release 2026-10-26; 0.1 → 0.9.x in about 5 weeks, 3,558 commits on main. API breaks ship in minors while it is 0.x (D39). Bus factor is one maintainer (5 stars).
- **Known bugs and open items relevant to us:**
  - Issues: #156 (multiline TextField layout), #149 (iOS 27 bar-item menus presented from a detached VC), #146 (no `autoFocus`), #147 (ListItem single-line).
  - Fixed only on main, unreleased: Android controls going **blank and untappable on react-native-screens native-stack screens after push/pop** (FIX42 #151, FIX45 #148), and an **iOS crash for Menu/Picker/DatePicker/ButtonGroup in a navigation-bar header** (FIX41 #150) (`docs/tasks/STATUS.md`). Both matter if Storybook sits inside a navigator.
  - Long flaky/quarantine list (`docs/tasks/FOLLOWUPS.md` "Flaky tests"/"Quarantined"), including BottomSheet suite crashes on hosted CI and a quarantined Android Form keyboard-opt-out e2e with unknown cause.
  - DESIGN §7 open questions: BottomSheet's iOS presentation strategy is unsettled, there is no UI-thread path for high-frequency values, and Android hybrid views cannot draw border/radius (N4).
- **Its own Storybook use is a ready testbed.** nitro-ui's example app already runs `@storybook/react-native` 10.7 with on-device controls/actions/backgrounds and 23 `*.stories.tsx` files that define `argTypes` (`example/.rnstorybook/main.ts`, `example/src/stories/`). It hit a `ondeviceBackgrounds` feature-flag crash on RN 0.88 Metro (comment in `main.ts`).

**What we would have to add.** "Upstream" means it fits nitro-ui's principles; "local" means build it in our package.

| Need | Where |
|---|---|
| Non-modal / undimmed sheet (`largestUndimmedDetentIdentifier`, i.e. interact with the story while editing args) | Upstream for iOS. Android needs a non-modal `BottomSheetScaffold`/standard sheet, which is a large piece of work. |
| Programmatic detent (`selectedDetent` controlled) | Upstream |
| Keyboard avoidance in `BottomSheet` | Upstream (or nest `Form`) |
| Multi-select control | Local (Menu/Chip/Form-checkmark composition). Upstream unlikely. |
| Colour picker | iOS-native upstream candidate (`ColorPicker`); Android/local RN swatches + hex field |
| JSON/object editor, monospace text | Local (RN `TextInput`); upstream: font props on `TextField` |
| Numeric field with validation, negative numbers | Local wrapper over `TextField` |
| Story tree with collapsible groups / outline disclosure | Local (FlashList + `ListItem`); upstream candidate: collapsible `Form.Section` or an outline accessory |
| Tabs beyond about 4 | Local |
| Toast | Local RN (upstream refuses, D38) |
| `autoFocus`, `Keyboard.dismiss()` integration for TextField/SearchField | Upstream (#146; `TextInput.State`) |
| "Unset" state for Picker/DatePicker (SB args can be `undefined`) | Local sentinel; upstream nice-to-have |
| RNGH/Reanimated inside sheet content verified | Spike, then upstream tests |

## 6. Recommendation

**Feasible for a polished iOS/Android Controls panel and globals toolbar, provided we accept a very new version floor and build several controls ourselves. I do not recommend making nitro-ui a hard dependency of the Storybook package.** Biggest risks first:

1. **Adoption floor.** RN ≥ 0.88 + New Arch, Expo SDK 58 dev builds only, compileSdk 37 / AGP 9.1, and Material 3 **beta** forced into the app's graph. That excludes most current RN apps, and Storybook is a tool people add to existing apps. Mitigation: optional peer + lazy require + a pure-RN fallback UI. Spike the dev-only native linking (§4).
2. **The panel sheet is modal.** Web Storybook's core loop is "edit an arg, watch the canvas". A dimmed, non-interactive story behind a `medium` sheet is acceptable but not great. Fixing it needs upstream work, and on Android a different Material component. Alternative layout: the story in the top half and the controls in a plain RN `ScrollView` below (no sheet), using nitro-ui only for the controls.
3. **Control coverage gaps.** color, multi-select, object/JSON, file and inline-radio beyond a few options have no native control. Number needs a validated wrapper, and Picker/DatePicker have no "unset" state. About a third of SB's control types will be RN-drawn or composed, so "native UI" will be partial.
4. **Keyboard and focus.** There is no keyboard handling in `BottomSheet`, and `TextField` is invisible to RN's `TextInput.State`. Text, number and JSON controls inside a sheet need our own avoidance and dismissal logic, or a `Form` wrapper (untested in a sheet).
5. **Young, single-maintainer library with fast churn.** Critical navigation bugs (blank Android controls after a native-stack pop, iOS header crash) were fixed only on 2026-12-01/02 and are unreleased. Pin exact versions and test inside react-native-screens/expo-router.
6. **Third-party addon panels.** Panels rendered inside the sheet that use RNGH or Reanimated are untested there. There is an open worklets crash sighting in sheet/popover suites.

Feasibility tiers:
- **Recommended now:** native `Switch`, `Slider`, `Stepper`, `Picker`, `SegmentedControl`, `DatePicker`, `Checkbox`, `Chip`, `TextField` (text), `SearchField` (story search), `Menu`/`ButtonGroup`/`IconButton` (globals toolbar), `ListItem` in FlashList (story list), dialogs.
- **Prototype:** `BottomSheet` as the panel host, measured against an RN-layout panel.
- **RN-built:** color, object, file, multi-select, toast and the tree's expand/collapse logic.

Dogfood in nitro-ui's own example app, which already has 23 SB stories with argTypes.
