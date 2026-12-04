import { useMemo, useSyncExternalStore } from 'react'
import { useRootContext, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import { Accessible } from 'storybook-nitroui-containers'
import { useStorybookState } from '../../hooks.ts'
import { Icon } from '../icons/Icon.tsx'
import { CloseFullscreenIcon } from '../icons/managerIcons.ts'
import { useTap } from '../primitives.tsx'
import { useTheme } from '../theme.ts'

/** The size of the manager's root view in points, following rotation and window resizes. */
export function useRootSize() {
  const controller = useRootContext()
  const store = useMemo(() => {
    let snapshot = (() => {
      const frame = controller.view.getFrame()
      return { width: frame.width, height: frame.height }
    })()
    return {
      getSnapshot: () => {
        const frame = controller.view.getFrame()
        if (frame.width !== snapshot.width || frame.height !== snapshot.height) snapshot = { width: frame.width, height: frame.height }
        return snapshot
      },
      subscribe: (onChange: () => void) => controller.addOnSizeChangedListener(onChange).remove,
    }
  }, [controller])
  return useSyncExternalStore(store.subscribe, store.getSnapshot)
}

/**
 * The selected story as web's mobile navigation names it: "Group/Component/Story", with parents
 * added only while the name is shorter than 24 characters (`useFullStoryName`).
 */
export function useFullStoryName() {
  return useStorybookState((state) => {
    const entry = state.storyId === undefined ? undefined : state.index.entries[state.storyId]
    if (entry === undefined) return ''
    let name = entry.name
    const parents = entry.title.split('/').map((part) => part.trim()).filter(Boolean)
    for (let i = parents.length - 1; i >= 0 && name.length < 24; i--) name = `${parents[i]}/${name}`
    return name
  })
}

/** The canvas background behind the story's own environment frame, under the status bar. */
export function useCanvasBackground() {
  const theme = useTheme()
  return theme.dark ? 0x000000ff : 0xffffffff
}

/**
 * React Native Storybook's floating button that brings the chrome back from fullscreen: bordered,
 * on the content background, in the bottom right corner.
 */
export function ExitFullscreenButton({ onPress }: { onPress: () => void }) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const tap = useTap(onPress)
  return (
    // The shadow needs a NitroUI View; the button inside it fills the frame.
    <View
      layout={{ position: 'absolute', right: 16 + insets.right, bottom: 16 + insets.bottom, width: 40, height: 40, borderWidth: 1 }}
      style={{
        background: theme.appContentBg,
        borderColor: theme.appBorderColor,
        cornerRadius: theme.radius,
        boxShadow: [{ offsetX: 0, offsetY: 1, blurRadius: 3, color: 0x0000001a }],
      }}
    >
      <Accessible
        accessibilityLabel="Exit full screen"
        accessibilityRole="button"
        onAccessibilityActivate={onPress}
        gestureRecognizers={tap}
        layout={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon icon={CloseFullscreenIcon} size={16} color={theme.color.mediumdark} />
      </Accessible>
    </View>
  )
}
