import { Text, View } from 'nitro-ui-renderer'

export type BadgeProps = {
  /** Badge text. */
  text: string
  /** Background color, as a CSS color string. */
  color?: string
  /** Shows a pill instead of a rounded rectangle. */
  pill?: boolean
}

/** A small colored label. */
export function Badge({ text, color = '#34c759', pill = true }: BadgeProps) {
  return (
    <View layout={{ paddingVertical: 4, paddingHorizontal: 10 }} style={{ background: color, cornerRadius: pill ? 12 : 4 }}>
      <Text numberOfLines={1} iosRenderer="core-text" fontSize={13} fontWeight="medium" color="white">{text}</Text>
    </View>
  )
}
