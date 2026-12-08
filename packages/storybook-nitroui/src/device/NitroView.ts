import type { View } from 'storybook/internal/preview-api'
import type { PreparedStory } from 'storybook/internal/types'
import type { NitroRenderer } from '../renderer/types'
import { CanvasRoot } from '../renderer/CanvasRoot'
import { Store } from './Store'
import { symbolicateStack } from './symbolicate'

export type CanvasStatus =
  | { type: 'idle' }
  /** Core found no story to show (web's "No Preview" page). */
  | { type: 'noPreview' }
  | { type: 'preparing' }
  | { type: 'rendering' }
  | { type: 'main' }
  | { type: 'error'; title: string; description?: string }

/**
 * Core's preview `View` without a DOM. It hands out the one story canvas root and reports what the
 * canvas should show (story, spinner or error) through a store the manager's canvas reads.
 */
export class NitroView implements View<CanvasRoot> {
  readonly root = new CanvasRoot((error) => {
    const { message, stack } = error instanceof Error ? error : { message: String(error), stack: undefined }
    this.showErrorDisplay({ message, stack })
  })
  readonly status = new Store<CanvasStatus>({ type: 'idle' })

  /** Called with each story core is about to render, before the render starts. */
  onPrepareForStory: ((story: PreparedStory<NitroRenderer>) => void) | undefined

  prepareForStory(story: PreparedStory<NitroRenderer>) {
    this.onPrepareForStory?.(story)
    return this.root
  }

  prepareForDocs(): CanvasRoot {
    // Docs need @storybook/addon-docs on react-dom; there is no docs mode on device.
    this.status.set({ type: 'error', title: 'Docs are not supported on device' })
    return this.root
  }

  /**
   * Web's error display: the message's first line is the heading. Below it goes the rest of a
   * multi-line message, or else the stack (core's `renderError` passes a plain description there),
   * never both. The stack's own copy of the message is dropped, and its frames are mapped to source
   * once the dev server answers.
   */
  showErrorDisplay({ message, stack }: { message?: string; stack?: string }) {
    const [title = 'Error', ...rest] = (message || 'Unknown error').split('\n')
    const detail = rest.length > 0 ? rest.join('\n').replace(/^\n/, '') : withoutMessage(stack ?? '', message ?? '')
    const status: CanvasStatus = { type: 'error', title, description: detail.trim() === '' ? undefined : detail }
    this.status.set(status)
    if (rest.length > 0 || detail === '') return
    void symbolicateStack(detail).then((frames) => {
      // Unindented: the card is narrow on a phone, and every frame line would wrap.
      if (frames !== undefined && this.status.get() === status) this.status.set({ ...status, description: frames.replace(/^\s+/gm, '') })
    })
  }

  showNoPreview() {
    this.status.set({ type: 'noPreview' })
  }

  showPreparingStory() {
    this.status.set({ type: 'preparing' })
  }

  showPreparingDocs() {
    this.status.set({ type: 'preparing' })
  }

  showMain() {
    this.status.set({ type: 'main' })
  }

  showDocs() {
    this.status.set({ type: 'main' })
  }

  showStory() {
    this.status.set({ type: 'main' })
  }

  showStoryDuringRender() {
    this.status.set({ type: 'main' })
  }
}

/** A stack's frames without the `Error: message` lines engines put first. Other text is kept as it is. */
function withoutMessage(stack: string, message: string): string {
  const lines = stack.split('\n')
  const firstFrame = lines.findIndex((line) => /^\s*at /.test(line))
  if (firstFrame > 0 && message !== '' && lines.slice(0, firstFrame).join('\n').includes(message)) return lines.slice(firstFrame).join('\n')
  return stack
}
