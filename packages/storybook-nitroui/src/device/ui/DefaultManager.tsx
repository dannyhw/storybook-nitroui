import { useCallback } from 'react'
import { createStackNavigator, NavigationContainer, useNavigation } from 'nitro-ui-navigation'
import { useKeyboardInset, useSafeAreaInsets, View } from 'nitro-ui-renderer'
import type { StoryId } from 'storybook/internal/types'
import { useStorybookApi } from '../hooks.ts'
import { getStorybook, storybookConfig } from '../runtime.ts'
import { ArgsPanel } from './ArgsPanel.tsx'
import { StoryCanvas } from './StoryCanvas.tsx'
import { StoryList } from './StoryList.tsx'
import { useTheme } from './theme.ts'

type Routes = { Stories: undefined; Story: { storyId: StoryId; title: string } }
const Stack = createStackNavigator<Routes>()

/**
 * The milestone-1 manager: a native stack with the story list, then the story with a plain text
 * Controls panel under it. Phones get a non-modal sheet and tablets a split view later
 * (storybook-nitroui-containers); this is the seam they replace via `<Storybook manager={...} />`.
 */
export function DefaultManager() {
  const initial = storybookConfig.initialStoryId
  const entry = initial === undefined ? undefined : getStorybook().manager.get().index.entries[initial]
  // An initial story opens on top of the list, so back goes to the list.
  const initialState = entry === undefined
    ? undefined
    : { index: 1, routes: [{ name: 'Stories' }, { name: 'Story', params: { storyId: entry.id, title: entry.name } }] }
  return (
    <NavigationContainer initialState={initialState}>
      <Stack.Navigator initialRouteName="Stories">
        <Stack.Screen name="Stories" component={StoriesScreen} options={{ title: 'Storybook' }} />
        <Stack.Screen
          name="Story"
          component={StoryScreen}
          options={({ route }: { route: { params?: Routes['Story'] } }) => ({ title: route.params?.title ?? 'Story' })}
        />
      </Stack.Navigator>
    </NavigationContainer>
  )
}

function StoriesScreen() {
  const navigation = useNavigation<{ navigate: (name: 'Story', params: Routes['Story']) => void }>()
  const api = useStorybookApi()
  const select = useCallback((storyId: StoryId) => {
    api.selectStory(storyId)
    const entry = getStorybook().manager.get().index.entries[storyId]
    navigation.navigate('Story', { storyId, title: entry?.name ?? storyId })
  }, [api, navigation])
  return <StoryList onSelect={select} />
}

function StoryScreen() {
  const theme = useTheme()
  // The stack screen extends under the navigation bar; its controller reports the bar as safe area.
  const insets = useSafeAreaInsets()
  // While editing a control, the canvas and the panel share the space above the keyboard.
  const keyboard = useKeyboardInset()
  return (
    <View layout={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom + keyboard }} style={{ background: theme.background }}>
      <StoryCanvas layout={{ flex: 3 }} />
      <View layout={{ height: 1 }} style={{ background: theme.separator }} />
      <View layout={{ flex: 2 }}>
        <ArgsPanel />
      </View>
    </View>
  )
}
