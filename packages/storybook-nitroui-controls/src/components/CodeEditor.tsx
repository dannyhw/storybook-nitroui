import { useCallback, useEffect, useReducer, useRef } from 'react'
import { registerView, viewPropsSetters, type SharedViewProps } from 'nitro-ui-renderer'
import { NativeCodeEditor } from '../specs/NativeCodeEditor.nitro'

type CodeEditorHostProps = Omit<SharedViewProps, 'children'> & {
  textColor: number
  fontSize: number
  enabled: boolean
  readOnly: boolean
}

declare module 'nitro-ui-renderer' {
  interface ViewDefinitionMap {
    StorybookCodeEditor: { view: NativeCodeEditor; props: CodeEditorHostProps }
  }
}

const CodeEditorHost = registerView('StorybookCodeEditor', () => new NativeCodeEditor(), {
  ...viewPropsSetters,
  textColor: (view, color) => { view.textColor = color },
  fontSize: (view, size) => { view.fontSize = size },
  enabled: (view, enabled) => { view.enabled = enabled },
  readOnly: (view, readOnly) => { view.readOnly = readOnly },
})

export interface CodeEditorProps extends Omit<SharedViewProps, 'children'> {
  /** The text to show. While the editor has focus, the user's text wins; later values apply on blur. */
  text: string
  /** Called on every user edit, not on changes of `text`. */
  onTextChange?: (text: string) => void
  /** sRGB as 0xRRGGBBAA. */
  textColor?: number
  /** Points. Defaults to 13. */
  fontSize?: number
  disabled?: boolean
  /** Shows the text to read, select and copy, without a keyboard. */
  readOnly?: boolean
}

/**
 * A multiline monospace editor (Menlo on iOS, `monospace` on Android) without autocorrection or
 * smart punctuation, for JSON and code. Transparent: draw the frame around it. It grows with its
 * text; give it a layout `maxHeight` to cap it, and it scrolls inside beyond that.
 */
export function CodeEditor(props: CodeEditorProps) {
  const { text, onTextChange, textColor = 0x000000ff, fontSize = 13, disabled = false, readOnly = false, ...viewProps } = props
  const view = useRef<NativeCodeEditor | null>(null)
  const latest = useRef(onTextChange)
  latest.current = onTextChange
  // Text is set on the native view after NitroUI's layout pass, which measured the old text. Another
  // commit lays the editor out again at its new height.
  const [, relayout] = useReducer((count: number) => count + 1, 0)
  useEffect(() => {
    const editor = view.current
    // A focused editor keeps what the user is typing; a read-only one (focused by a long press to
    // select) has no edits to keep.
    if (editor !== null && (readOnly || !editor.isFocused) && editor.text !== text) {
      editor.text = text
      relayout()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text])
  const ref = useCallback((editor: NativeCodeEditor | null) => {
    view.current = editor
    if (editor === null) return
    editor.text = text
    relayout()
    editor.setOnTextChange((next) => latest.current?.(next))
    return () => {
      editor.setOnTextChange(undefined)
      view.current = null
    }
    // The first text only; later texts go through the effect.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return <CodeEditorHost {...viewProps} ref={ref} textColor={textColor} fontSize={fontSize} enabled={!disabled} readOnly={readOnly} />
}
