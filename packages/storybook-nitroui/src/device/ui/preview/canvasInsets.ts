import { Store } from '../../Store.ts'

export type CanvasInsets = { left: number; right: number; bottom: number }

/**
 * How much of the canvas the manager covers: the phone's controls sheet at the bottom, and on
 * tablets the sidebar and inspector columns that float over the detail column. The story root
 * reads it inside its environment frame, so the story moves without the chrome re-rendering and
 * without re-rendering the story itself.
 */
export const canvasInsets = new Store<CanvasInsets>({ left: 0, right: 0, bottom: 0 })

export function setCanvasBottomInset(bottom: number) {
  canvasInsets.set((previous) => (previous.bottom === bottom ? previous : { ...previous, bottom }))
}

export function setCanvasHorizontalInsets(left: number, right: number) {
  canvasInsets.set((previous) => (previous.left === left && previous.right === right ? previous : { ...previous, left, right }))
}
