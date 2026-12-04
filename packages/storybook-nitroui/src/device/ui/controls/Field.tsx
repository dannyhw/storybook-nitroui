import { useEffect, useRef } from 'react'
import { TextInput, View, type SharedViewProps, type TextInputRef } from 'nitro-ui-renderer'
import { isIOS, useTheme } from '../theme.ts'

/** Straight quotes and dashes instead of the iOS "smart" ones, which break JSON and code. */
export function straightenPunctuation(text: string) {
  return text.replace(/[“”„‟″]/g, '"').replace(/[‘’‚‛′]/g, "'").replace(/[–—]/g, '--')
}

/** The 1 px "border": every edge is pinned, so a caller's `paddingVertical` and the like cannot widen it. */
export const framePadding = { paddingTop: 1, paddingBottom: 1, paddingLeft: 1, paddingRight: 1 } as const

/**
 * A text field that keeps its own text while focused (web `ArgControl` boxes the value the same way)
 * and takes external changes, such as a reset, when it is not.
 */
export function Field({ text, onText, placeholder, multiline = false, plain = false, error = false, disabled = false, layout }: {
  /** The text the arg currently formats to. */
  text: string
  onText: (text: string) => void
  placeholder?: string
  multiline?: boolean
  /** Turns off smart quotes and dashes (JSON, code). */
  plain?: boolean
  error?: boolean
  disabled?: boolean
  layout?: SharedViewProps['layout']
}) {
  const theme = useTheme()
  const input = useRef<TextInputRef>(null)
  const shown = useRef(text)
  useEffect(() => {
    const native = input.current
    if (native === null || shown.current === text || native.isFocused) return
    shown.current = text
    native.setText(text)
  }, [text])
  // Web's form inputs: input background, a 1 px input border, 4 px corners.
  // TODO: a border (borderWidth) around a TextInput that measures its own height breaks NitroUI's
  // layout of the whole tree, so the border is a 1 px padding on a border-colored wrapper. `layout`
  // places the field; it cannot change that padding, which would turn the border into a thick band.
  return (
    <View
      layout={{ ...layout, ...framePadding }}
      style={{ background: error ? theme.error : theme.inputBorder, cornerRadius: theme.radius, opacity: disabled ? 0.5 : 1 }}
    >
    <View style={{ background: error ? (((theme.error & 0xffffff00) | 0x1a) >>> 0) : theme.inputBg, cornerRadius: theme.radius - 1 }}>
    <TextInput
      // `multiline` cannot change on a mounted input.
      key={multiline ? 'multi' : 'single'}
      ref={input}
      defaultValue={text}
      multiline={multiline}
      placeholder={placeholder}
      isUserInteractionEnabled={!disabled}
      // TODO: NitroUI's TextInput has no smartQuotesType/autocorrect props; rewrite edits instead.
      onBeforeTextChange={plain ? (edit) => straightenPunctuation(edit.proposedText) : undefined}
      onTextChanged={({ text: next }) => {
        shown.current = next
        onText(next)
      }}
      layout={{ paddingVertical: isIOS ? 6 : 10, paddingHorizontal: 10, minHeight: multiline ? 88 : 32 }}
    />
    </View>
    </View>
  )
}
