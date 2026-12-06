import { DesktopLayout } from './layout/DesktopLayout'
import { PhoneLayout } from './layout/PhoneLayout'
import { useRootSize } from './layout/shared'
import { useRenderCount } from './perf'

/** Below this width (points or dp) the manager uses the phone layout. */
export const DESKTOP_MIN_WIDTH = 600

/**
 * The default on-device manager, styled after web Storybook's manager and themed with its light
 * and dark themes:
 *
 * - Phones: the story fills the screen, with web's mobile bottom bar. The sidebar and the addon
 *   panel open in native non-modal bottom sheets that keep the story visible and interactive above
 *   them (`PhoneLayout`).
 * - Tablets and landscape phones (600 wide and up): web's desktop layout, with the sidebar on the
 *   left and the addon panel at the bottom or on the right (`DesktopLayout`).
 *
 * While a web Storybook drives the device, both show the story alone (`useRemotePresentation`): the web
 * has its own sidebar and panels, and its live video shows this screen.
 *
 * In both, the canvas is never remounted when the selection changes: only the story root re-renders.
 */
export function DefaultManager() {
  useRenderCount('DefaultManager')
  const { width } = useRootSize()
  return width >= DESKTOP_MIN_WIDTH ? <DesktopLayout /> : <PhoneLayout />
}
