/**
 * What an {@link NativeAccessible} element is to VoiceOver, TalkBack and UI automation. `'none'` leaves the
 * view's own role alone; `'tabList'` marks a container of `'tab'` elements.
 */
export type AccessibilityRole = 'none' | 'button' | 'tab' | 'tabList'
