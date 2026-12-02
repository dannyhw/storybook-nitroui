import { useMemo, type ReactNode } from 'react'
import { View } from 'nitro-ui-renderer'
import type { StoryId } from 'storybook/internal/types'
import { Icon } from '../icons/Icon.tsx'
import { storybookLogo } from '../icons/managerIcons.ts'
import { useRenderCount } from '../perf.ts'
import { KeyboardDoneButton } from '../primitives.tsx'
import { useTheme } from '../theme.ts'
import { StoryTree } from './StoryTree.tsx'

/** Web's `Brand`: the Storybook logo, its wordmark in the text color (white on dark). */
export function StorybookLogo({ width = 120 }: { width?: number }) {
  const theme = useTheme()
  const logo = useMemo(() => storybookLogo(theme.dark ? theme.color.lightest : theme.textColor), [theme])
  return <Icon icon={logo} size={width} layout={{ width, height: width / 5 }} color={theme.textColor} />
}

/**
 * Web Storybook's sidebar: the logo heading, then the explorer (search, tag filter and story tree)
 * on the app background. `trailing` goes at the end of the heading, like web's menu button.
 */
export function Sidebar({ onSelect, trailing, bottomPadding }: { onSelect: (storyId: StoryId) => void; trailing?: ReactNode; bottomPadding?: number }) {
  useRenderCount('Sidebar')
  return (
    <View layout={{ flex: 1 }}>
      <View layout={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 48, paddingLeft: 20, paddingRight: 8, paddingBottom: 4 }}>
        <StorybookLogo />
        <View layout={{ flexDirection: 'row', alignItems: 'center' }}>
          <KeyboardDoneButton />
          {trailing}
        </View>
      </View>
      <StoryTree onSelect={onSelect} bottomPadding={bottomPadding} />
    </View>
  )
}
