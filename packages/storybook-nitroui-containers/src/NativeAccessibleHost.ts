import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import type { AccessibilityRole } from './specs/AccessibilityRole'
import { NativeAccessible } from './specs/NativeAccessible.nitro'

export interface NativeAccessibleHostProps extends SharedViewProps {
  label: string | undefined
  value: string | undefined
  role: AccessibilityRole
  selected: boolean
  disabled: boolean
  onActivate: (() => void) | undefined
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    StorybookAccessible: { view: NativeAccessible; props: NativeAccessibleHostProps }
  }
}

export const NativeAccessibleHost = registerView('StorybookAccessible', () => new NativeAccessible(), {
  ...viewPropsSetters,
  label: (view, label) => { view.label = label },
  value: (view, value) => { view.value = value },
  role: (view, role) => { view.role = role ?? 'none' },
  selected: (view, selected) => { view.selected = selected ?? false },
  disabled: (view, disabled) => { view.disabled = disabled ?? false },
  onActivate: (view, callback) => { view.onActivate = callback },
})
