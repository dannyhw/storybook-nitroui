# Build plan and shared contracts

Design rationale: `research/00-summary.md`. Target NitroUI version: npm `0.3.0` (local source in
`../margelo-nitro-ui`). Pin `storybook` to one exact version across the repo.

## Packages (bun workspace)

| Path | npm name | Owner (workstream) | What |
|---|---|---|---|
| `packages/storybook-nitroui` | `storybook-nitroui` | A: core | Storybook framework: `/preset`, builder (Node ↔ NitroUI Bun/Rolldown server), virtual modules (index, importFn, argTypes, project annotations), renderer, device preview runtime, channel, manager UI |
| `packages/storybook-nitroui-controls` | `storybook-nitroui-controls` | B: native controls | Nitro native views for controls (iOS + Android) |
| `packages/storybook-nitroui-containers` | `storybook-nitroui-containers` | C: native containers | Non-modal sheet and the story preview container (iOS + Android) |
| `apps/example` | private | A (others may add stories/screens in their own files) | NitroUI app with `.storybook/` and stories |

Rules for parallel work in this one checkout:
- Touch only your own package directory (plus files listed for you here). `apps/example` belongs to A; B and C
  each add a demo screen as their own file under `apps/example/src/demo/<package>.tsx` and ask A in the report
  how it gets mounted, or test inside their own package's example if simpler.
- Commit only your own paths (`git add <your paths>`; never `git add -A` at the root). Small, frequent commits.
  Conventional Commit messages, no AI attribution, no em dashes.
- Root `package.json` / `bun.lock`: A owns them. B and C may run `bun install`; if the lockfile changes, commit
  only the lockfile hunk you caused, or leave it for A.

## Contract: `storybook-nitroui-controls` (B)

React components, controlled (`value` + change callback); all values are plain JS. Each renders the native
platform widget. They size themselves, or take an explicit `layout` style if NitroUI still needs one (#894).

```ts
type Option = { label: string; value: string }

<Switch value={boolean} onValueChange={(v: boolean) => void} disabled? />
<Slider value={number} min={number} max={number} step?={number}
        onValueChange={(v: number) => void} onSlidingComplete?={(v: number) => void} />
<Stepper value={number} min?={number} max?={number} step?={number} onValueChange={(v: number) => void} />
<SegmentedControl options={Option[]} value={string | undefined} onValueChange={(v: string) => void} />
<SelectMenu options={Option[]} value={string | undefined} placeholder?={string}
            onValueChange={(v: string) => void} />            // iOS pull-down UIMenu, Android exposed dropdown
<MultiSelect options={Option[]} value={string[]} onValueChange={(v: string[]) => void}
             presentation?={'menu' | 'chips'} />               // menu with checkmarks / filter chips
<DatePicker value={number /* epoch ms */} mode={'date' | 'time' | 'datetime'}
            onValueChange={(v: number) => void} />             // compact style on iOS
<ColorWell value={string /* #rrggbb or #rrggbbaa */} supportsAlpha?={boolean}
           presets?={string[]} onValueChange={(v: string) => void} />  // Android: our own picker dialog
pickFile(opts: { types?: string[]; multiple?: boolean }): Promise<{ uri: string; name: string; mimeType?: string; size?: number }[]>
```

## Contract: `storybook-nitroui-containers` (C)

```ts
// Non-modal bottom sheet that hosts arbitrary NitroUI children. At 'medium' the content behind stays
// visible and interactive (no dimming); 'large' may dim. iOS: UISheetPresentationController with
// largestUndimmedDetentIdentifier = .medium; Android: M3 standard (non-modal) bottom sheet.
<BottomSheet open={boolean} detents={('collapsed' | 'medium' | 'large')[]}
             detent={'collapsed' | 'medium' | 'large'} onDetentChange={(d) => void}
             onDismiss?={() => void} title?={string}>{children}</BottomSheet>
// Reports the height it covers so the canvas can move the story up:
onCoveredHeightChange?={(px: number) => void}

// Native container that overrides environment for its subtree only.
<PreviewContainer colorScheme?={'light' | 'dark'} layoutDirection?={'ltr' | 'rtl'}
                  contentSizeCategory?={'xs' | 's' | 'm' | 'l' | 'xl' | 'xxl' | 'xxxl' | 'ax1' | 'ax2' | 'ax3' | 'ax4' | 'ax5'}
                  locale?={string} width?={number} height?={number /* viewport; undefined = fill */}>
  {children}
</PreviewContainer>
```

## Contract: device runtime (A), used by the manager UI

```ts
import { Storybook } from 'storybook-nitroui/device'   // root component an app mounts (dev-only entry)
// Internally: PreviewWithSelection subclass, in-process Channel, args store subscribed only by the story root.
```

## Milestones

1. A: `storybook index` + builder + lazy `importFn` + renderer + preview running in `apps/example` on the
   iOS simulator with a minimal manager (plain NitroUI list + story canvas). Measure cold start with 500 stories.
2. B, C: native views with demo screens, iOS and Android.
3. Manager UI (after 1 and 2): split view on tablets, stack + `BottomSheet` on phones, controls panel mapping
   argTypes to B's widgets with web Storybook semantics (`research/01-core-storybook.md` §2), globals menu,
   `PreviewContainer` for theme/RTL/text size/viewport.
4. Remote relay + MCP tools; stories as render-smoke tests through `nitro-ui-harness`.
