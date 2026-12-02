import { Store } from '../../Store.ts'

/**
 * How much of the canvas the manager covers at the bottom (the phone's controls sheet). The story
 * root reads it inside its environment frame, so the story moves up without the chrome re-rendering
 * and without re-rendering the story itself.
 */
export const canvasInsets = new Store<{ bottom: number }>({ bottom: 0 })

export function setCanvasBottomInset(bottom: number) {
  canvasInsets.set((previous) => (previous.bottom === bottom ? previous : { bottom }))
}
