import type { View } from 'storybook/internal/preview-api'
import { CanvasRoot } from '../renderer/CanvasRoot.tsx'
import { Store } from './Store.ts'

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
  readonly root = new CanvasRoot()
  readonly status = new Store<CanvasStatus>({ type: 'idle' })

  prepareForStory() {
    return this.root
  }

  prepareForDocs(): CanvasRoot {
    // Docs need @storybook/addon-docs on react-dom; there is no docs mode on device.
    this.status.set({ type: 'error', title: 'Docs are not supported on device' })
    return this.root
  }

  showErrorDisplay(error: { message?: string; stack?: string }) {
    const [title, ...rest] = (error.message ?? 'Unknown error').split('\n')
    this.status.set({ type: 'error', title: title ?? 'Error', description: [rest.join('\n'), error.stack].filter(Boolean).join('\n\n') })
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
