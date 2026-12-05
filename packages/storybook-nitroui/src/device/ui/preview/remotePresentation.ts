import { Store, useStore } from '../../Store'

/**
 * Whether a web Storybook preview shows this device (as the lead or a follower) and wants the story
 * alone on screen. The relay sets it (`presentation` messages); the default manager then draws only
 * the canvas, so the web's live video shows the story without the on-device sidebar, bar and sheets.
 * It is false without a web preview, and whenever the web asks to see the device's own UI.
 */
export const remotePresentation = new Store<boolean>(false)

export function useRemotePresentation() {
  return useStore(remotePresentation, (presented) => presented)
}
