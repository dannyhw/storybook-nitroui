import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import { NativeSwitch } from '../specs/NativeSwitch.nitro'
import { useNativeControl } from '../utils/useNativeControl'

type SwitchHostProps = Omit<SharedViewProps, 'children'> & { value: boolean; enabled: boolean; accessibilityLabel: string | undefined }

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    StorybookSwitch: { view: NativeSwitch; props: SwitchHostProps }
  }
}

const SwitchHost = registerView('StorybookSwitch', () => new NativeSwitch(), {
  ...viewPropsSetters,
  value: (view, value) => { view.value = value },
  enabled: (view, enabled) => { view.enabled = enabled },
  accessibilityLabel: (view, label) => { view.accessibilityLabel = label },
})

export interface SwitchProps extends Omit<SharedViewProps, 'children'> {
  value: boolean
  onValueChange?: (value: boolean) => void
  disabled?: boolean
  /** What VoiceOver, TalkBack and UI automation call the switch, such as the setting it toggles. */
  accessibilityLabel?: string
}

/** UISwitch on iOS, Material 3 switch on Android. Sizes itself. */
export function Switch(props: SwitchProps) {
  const { value, onValueChange, disabled = false, accessibilityLabel, ...viewProps } = props
  const [ref, shown] = useNativeControl<NativeSwitch, boolean, boolean>({
    value,
    read: (view) => view.value,
    write: (view, next) => { view.value = next },
    subscribe: (view, report) => {
      view.setOnValueChange(report)
      return () => view.setOnValueChange(undefined)
    },
    onChange: onValueChange,
  })
  return <SwitchHost {...viewProps} ref={ref} value={shown} enabled={!disabled} accessibilityLabel={accessibilityLabel} />
}
