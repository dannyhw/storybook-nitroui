import { useMemo, type ReactNode } from 'react'
import { Text, View } from 'nitro-ui-renderer'
import { SegmentedControl, SelectMenu, Switch, type Option } from 'storybook-nitroui-controls'
import { GLOBALS_UPDATED } from 'storybook/internal/core-events'
import type { Globals, GlobalTypes, InputType } from 'storybook/internal/types'
import { useGlobals, useGlobalTypes, useParameter, useStorybookApi } from '../../hooks.ts'
import { getStorybook } from '../../runtime.ts'
import { Store, useStore } from '../../Store.ts'
import { useRenderCount } from '../perf.ts'
import {
  backgroundOptions,
  contentSizeCategories,
  environmentGlobalNames,
  locales,
  viewportOptions,
} from '../preview/environment.ts'
import { Section, SectionHeader, Separator, TextButton } from '../primitives.tsx'
import { deepEqual } from '../session.ts'
import { isIOS, useTheme } from '../theme.ts'

/** Globals the story pins (`globals` in CSF); the toolbar shows them locked, like web Storybook 9+. */
const storyGlobalsStore = new Store<{ storyGlobals: Globals; initialGlobals: Globals }>({ storyGlobals: {}, initialGlobals: {} })
let listening = false
/** Starts tracking story globals; `<Storybook>` calls it at startup so no update is missed. */
export function installStoryGlobals() {
  if (listening) return
  listening = true
  getStorybook().channel.on(GLOBALS_UPDATED, ({ storyGlobals, initialGlobals }: { storyGlobals?: Globals; initialGlobals?: Globals }) => {
    storyGlobalsStore.set({ storyGlobals: storyGlobals ?? {}, initialGlobals: initialGlobals ?? {} })
  })
}
function useStoryGlobals() {
  return useStore(storyGlobalsStore, (state) => state)
}

type ToolbarItem = { value?: unknown; title?: string; right?: string; type?: string }
type Toolbar = { title?: string; items?: (string | ToolbarItem)[]; dynamicTitle?: boolean }

const NONE = '__none__'

/**
 * Globals: the built-in environment (theme, direction, text size, locale, viewport, background),
 * applied natively around the story by `PreviewContainer`, and a menu per `globalTypes` entry with a
 * `toolbar`, like web Storybook's toolbar.
 */
export function GlobalsPanel() {
  useRenderCount('GlobalsPanel')
  const theme = useTheme()
  const [globals, updateGlobals] = useGlobals()
  const globalTypes = useGlobalTypes()
  const { storyGlobals, initialGlobals } = useStoryGlobals()
  const backgrounds = useParameter<{ options?: unknown; disable?: boolean }>('backgrounds')
  const viewport = useParameter<{ options?: unknown; disable?: boolean }>('viewport')
  const api = useStorybookApi()
  const userTypes = Object.entries(globalTypes as GlobalTypes).filter(([, type]) => (type as InputType & { toolbar?: Toolbar }).toolbar !== undefined)
  const userNames = new Set(userTypes.map(([name]) => name))
  const builtIn = (name: string) => !userNames.has(name)
  const changed = Object.keys(globals).filter((name) => !(name in storyGlobals) && !deepEqual(globals[name], initialGlobals[name]))

  const set = (name: string, value: unknown) => updateGlobals({ [name]: value })
  const locked = (name: string) => name in storyGlobals

  const backgroundChoices = useMemo<Option[]>(
    () => [{ label: 'Default', value: NONE }, ...Object.entries(backgroundOptions({ backgrounds })).map(([key, option]) => ({ label: option.name, value: key }))],
    [backgrounds],
  )
  const viewportChoices = useMemo<Option[]>(
    () => [{ label: 'Fill the canvas', value: NONE }, ...Object.entries(viewportOptions({ viewport })).map(([key, option]) => ({ label: `${option.name}  ${option.styles.width}×${option.styles.height}`, value: key }))],
    [viewport],
  )
  const background = (globals.backgrounds ?? {}) as { value?: string; grid?: boolean }
  const viewportGlobal = (globals.viewport ?? {}) as { value?: string; isRotated?: boolean }

  return (
    <View layout={{ paddingBottom: 16 }}>
      <View layout={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16, paddingTop: 4 }}>
        <TextButton
          title="Reset globals"
          disabled={changed.length === 0}
          onPress={() => api.updateGlobals(Object.fromEntries(changed.map((name) => [name, undefined])))}
        />
      </View>
      {userTypes.length > 0 ? (
        <>
          <SectionHeader title="Toolbar" />
          <Section>
            {userTypes.map(([name, type], index) => (
              <View key={name}>
                {index > 0 ? <Separator /> : null}
                <ToolbarRow name={name} type={type as InputType & { toolbar: Toolbar }} value={globals[name]} locked={locked(name)} onChange={(value) => set(name, value)} />
              </View>
            ))}
          </Section>
        </>
      ) : null}
      <SectionHeader title="Environment" />
      <Section>
        {builtIn('colorScheme') ? (
          <Row title="Appearance" locked={locked('colorScheme')} segmented>
            <SegmentedControl
              options={[{ label: 'Auto', value: NONE }, { label: 'Light', value: 'light' }, { label: 'Dark', value: 'dark' }]}
              value={(globals.colorScheme as string | undefined) ?? NONE}
              disabled={locked('colorScheme')}
              onValueChange={(value) => set('colorScheme', value === NONE ? undefined : value)}
            />
          </Row>
        ) : null}
        {builtIn('layoutDirection') ? (
          <Row title="Layout direction" locked={locked('layoutDirection')} segmented>
            <SegmentedControl
              options={[{ label: 'LTR', value: 'ltr' }, { label: 'RTL', value: 'rtl' }]}
              value={(globals.layoutDirection as string | undefined) ?? 'ltr'}
              disabled={locked('layoutDirection')}
              onValueChange={(value) => set('layoutDirection', value === 'ltr' ? undefined : value)}
            />
          </Row>
        ) : null}
        {builtIn('contentSizeCategory') ? (
          <Row title="Text size" locked={locked('contentSizeCategory')}>
            <SelectMenu
              options={[{ label: 'System', value: NONE }, ...contentSizeCategories.map((size) => ({ label: size.title, value: size.value }))]}
              value={(globals.contentSizeCategory as string | undefined) ?? NONE}
              disabled={locked('contentSizeCategory')}
              onValueChange={(value) => set('contentSizeCategory', value === NONE ? undefined : value)}
            />
          </Row>
        ) : null}
        {builtIn('locale') ? (
          <Row title="Locale" locked={locked('locale')}>
            <SelectMenu
              options={[{ label: 'System', value: NONE }, ...locales.map((locale) => ({ label: locale.title, value: locale.value }))]}
              value={(globals.locale as string | undefined) ?? NONE}
              disabled={locked('locale')}
              onValueChange={(value) => set('locale', value === NONE ? undefined : value)}
            />
          </Row>
        ) : null}
        {viewport?.disable === true ? null : (
          <Row title="Viewport" locked={locked('viewport')}>
            <View layout={{ alignItems: 'flex-end', gap: 8 }}>
              <SelectMenu
                options={viewportChoices}
                value={viewportGlobal.value ?? NONE}
                disabled={locked('viewport')}
                onValueChange={(value) => set('viewport', { ...viewportGlobal, value: value === NONE ? undefined : value })}
              />
              {viewportGlobal.value === undefined ? null : (
                <View layout={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Text fontSize={14} color={theme.secondaryLabel}>Rotate</Text>
                  <Switch
                    value={viewportGlobal.isRotated === true}
                    disabled={locked('viewport')}
                    onValueChange={(isRotated) => set('viewport', { ...viewportGlobal, isRotated })}
                  />
                </View>
              )}
            </View>
          </Row>
        )}
        {backgrounds?.disable === true ? null : (
          <Row title="Background" locked={locked('backgrounds')} last>
            <SelectMenu
              options={backgroundChoices}
              value={background.value ?? NONE}
              disabled={locked('backgrounds')}
              onValueChange={(value) => set('backgrounds', { ...background, value: value === NONE ? undefined : value })}
            />
          </Row>
        )}
      </Section>
      <Text fontSize={12} color={theme.tertiaryLabel} layout={{ paddingHorizontal: 20, paddingTop: 8 }}>
        {`Applied natively to the story only (${environmentGlobalNames.join(', ')}). NitroUI content reads them with usePreviewEnvironment().`}
      </Text>
    </View>
  )
}

/**
 * A settings row. `segmented` rows stack the control under the title on Android, where Material 3
 * segmented buttons need the full width for their labels.
 */
function Row({ title, locked, last = false, segmented = false, children }: { title: string; locked: boolean; last?: boolean; segmented?: boolean; children: ReactNode }) {
  const theme = useTheme()
  const stacked = segmented && !isIOS
  return (
    <View>
      <View
        layout={stacked
          ? { flexDirection: 'column', alignItems: 'stretch', gap: 8, paddingHorizontal: 16, paddingVertical: 10 }
          : { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingHorizontal: 16, paddingVertical: 10, minHeight: theme.rowHeight }}
      >
        <View layout={{ flexShrink: 0 }}>
          <Text color={theme.label}>{title}</Text>
          {locked ? <Text fontSize={12} color={theme.secondaryLabel}>Set by the story</Text> : null}
        </View>
        {/* The control gives way to the title, never the other way round. */}
        <View layout={stacked ? {} : { flexShrink: 1, alignItems: 'flex-end' }}>{children}</View>
      </View>
      {last ? null : <Separator />}
    </View>
  )
}

function ToolbarRow({ name, type, value, locked, onChange }: { name: string; type: InputType & { toolbar: Toolbar }; value: unknown; locked: boolean; onChange: (value: unknown) => void }) {
  const items = (type.toolbar.items ?? []).map((item) => (typeof item === 'string' ? { value: item, title: item } : item)).filter((item) => item.type !== 'reset')
  const options = items.map((item, index) => ({ label: [item.title ?? String(item.value), item.right].filter(Boolean).join('  '), value: String(index) }))
  const selected = items.findIndex((item) => deepEqual(item.value, value))
  const title = type.toolbar.title ?? type.name ?? name
  const choose = (key: string) => onChange(items[Number(key)]?.value)
  const segmented = options.length <= 3 && options.every((option) => option.label.length <= 10)
  return (
    <Row title={title} locked={locked} last segmented={segmented}>
      {segmented ? (
        <SegmentedControl options={options} value={selected === -1 ? undefined : String(selected)} disabled={locked} onValueChange={choose} />
      ) : (
        <SelectMenu options={options} value={selected === -1 ? undefined : String(selected)} placeholder={title} disabled={locked} onValueChange={choose} />
      )}
    </Row>
  )
}
