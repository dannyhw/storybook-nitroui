import { Store, useStore } from '../../Store'

/**
 * Whether a web Storybook preview shows this device (as the lead or a follower) and wants the story
 * alone on screen. The relay sets it (`presentation` messages); the default manager then draws only
 * the canvas, so the web's live video shows the story without the on-device sidebar, bar and sheets.
 * It is false without a web preview, and whenever the web asks to see the device's own UI.
 */
export const remotePresentation = new Store<boolean>(false)

/**
 * True while an agent asked for the device's own UI (`set-device-ui` true): the default layouts leave a
 * saved fullscreen for it, without changing the saved value, so clearing it restores fullscreen.
 */
export const remoteShowUi = new Store<boolean>(false)

export function useRemotePresentation() {
  return useStore(remotePresentation, (presented) => presented)
}

export function useRemoteShowUi() {
  return useStore(remoteShowUi, (show) => show)
}
