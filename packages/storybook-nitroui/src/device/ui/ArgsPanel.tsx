import { useMemo, useState } from 'react'
import { ScrollView, ScrollViewContent, TapGestureRecognizer, Text, View } from 'nitro-ui-renderer'
import type { StrictInputType } from 'storybook/internal/types'
import { useArgs, useArgTypes } from '../hooks.ts'
import { Control, controlType } from './controls.tsx'
import { useTheme } from './theme.ts'

/** Whether a row shows, following the web ArgsTable rules for `table.disable` and `control: false`. */
function isVisible(argType: StrictInputType) {
  const table = argType.table as { disable?: boolean } | undefined
  return table?.disable !== true && argType.control !== false
}

/**
 * Minimal Controls panel: one control per arg. It subscribes to args and argTypes only, so editing
 * re-renders this panel and the story root, never the rest of the manager.
 */
export function ArgsPanel() {
  const [args, updateArgs, resetArgs] = useArgs()
  const argTypes = useArgTypes()
  const theme = useTheme()
  // Text fields are uncontrolled; a reset remounts them with the new values.
  const [generation, setGeneration] = useState(0)
  const reset = useMemo(() => {
    const recognizer = new TapGestureRecognizer()
    recognizer.onTap = () => {
      resetArgs()
      setGeneration((value) => value + 1)
    }
    return [recognizer]
  }, [resetArgs])
  const rows = Object.entries(argTypes).filter(([, argType]) => isVisible(argType))
  return (
    <ScrollView layout={{ flex: 1 }}>
      <ScrollViewContent layout={{ padding: 16 }}>
        <View layout={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 }}>
          <Text fontWeight="semibold" color={theme.label}>Controls</Text>
          <Text color={theme.tint} gestureRecognizers={reset}>Reset</Text>
        </View>
        {rows.length === 0 ? <Text color={theme.secondaryLabel}>This story has no args.</Text> : null}
        {rows.map(([name, argType]) => {
          const type = controlType(argType)
          return (
            <View key={`${name}-${generation}`} layout={{ marginTop: 12 }}>
              <Text fontSize={14} fontWeight="medium" color={theme.label}>{name}</Text>
              {argType.description ? <Text fontSize={12} color={theme.secondaryLabel} layout={{ marginBottom: 4 }}>{argType.description}</Text> : null}
              <Control
                name={name}
                argType={argType}
                type={type}
                value={args[name]}
                onChange={(value) => updateArgs({ [name]: value })}
              />
            </View>
          )
        })}
      </ScrollViewContent>
    </ScrollView>
  )
}
