import { Store } from '../../Store'

export type CanvasInsets = { top: number; left: number; right: number; bottom: number }

/**
 * How much of the canvas the manager's chrome covers. The canvas view fills the whole screen and the
 * chrome draws over it: on phones the status bar, the bottom bar and the sheets; on tablets the
 * sidebar, the toolbar and the addon panel. The story root reads this inside its environment frame,
 * so the story moves without the chrome re-rendering and without re-rendering the story itself.
 * TODO: the story's second root lays itself out on its own commits and when the screen's controller
 * resizes, not when the canvas view moves, so the canvas cannot simply be a flex cell between the
 * chrome. Rendering the story in the manager's root would let it lay out with the chrome (#63).
 */
export const canvasInsets = new Store<CanvasInsets>({ top: 0, left: 0, right: 0, bottom: 0 })

/** Sets some edges and keeps the others. */
export function setCanvasInsets(next: Partial<CanvasInsets>) {
  canvasInsets.set((previous) => {
    const merged = { ...previous, ...next }
    return merged.top === previous.top && merged.left === previous.left && merged.right === previous.right && merged.bottom === previous.bottom ? previous : merged
  })
}

export function setCanvasBottomInset(bottom: number) {
  setCanvasInsets({ bottom })
}

export function setCanvasHorizontalInsets(left: number, right: number) {
  setCanvasInsets({ left, right })
}
