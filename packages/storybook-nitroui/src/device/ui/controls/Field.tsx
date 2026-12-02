import { useEffect, useRef } from 'react'
import { TextInput, type SharedViewProps, type TextInputRef } from 'nitro-ui-renderer'
import { isIOS, useTheme } from '../theme.ts'

/** Straight quotes and dashes instead of the iOS "smart" ones, which break JSON and code. */
export function straightenPunctuation(text: string) {
  return text.replace(/[“”„‟″]/g, '"').replace(/[‘’‚‛′]/g, "'").replace(/[–—]/g, '--')
}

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
  return (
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
      layout={{ paddingVertical: isIOS ? 8 : 12, paddingHorizontal: isIOS ? 10 : 14, minHeight: multiline ? 88 : undefined, ...layout }}
      style={{
        background: error ? (((theme.error & 0xffffff00) | 0x26) >>> 0) : theme.fill,
        cornerRadius: isIOS ? 8 : 4,
        opacity: disabled ? 0.5 : 1,
      }}
    />
  )
}
