import { Store } from '../../Store'

export type CanvasInsets = { top: number; left: number; right: number; bottom: number }

/**
 * How much of `StoryCanvas` the manager's chrome covers. The default manager renders the canvas full
 * screen and draws its chrome over it: on phones the status bar, the bottom bar and the sheets; on
 * tablets the sidebar, the toolbar and the addon panel. `StoryCanvas` places the story and its overlays
 * inside these insets, so a sheet moving every frame re-renders that one view, not the chrome or the
 * story. A custom manager can instead lay `StoryCanvas` out in a flex cell and leave these at zero.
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
