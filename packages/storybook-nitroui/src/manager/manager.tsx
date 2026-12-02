// Web manager addon: a "NitroUI device" entry in the Testing widget. The run happens in the
// `storybook dev` process (src/test-runner/run.ts), which publishes per-story statuses that the
// sidebar shows like any other test result.
import React from 'react'
import {
  addons,
  experimental_getStatusStore,
  experimental_useStatusStore,
  experimental_useTestProviderStore,
  internal_fullTestProviderStore,
} from 'storybook/manager-api'
import { Addon_TypesEnum } from 'storybook/internal/types'

const TEST_PROVIDER_ID = 'storybook-nitroui/device-tests'
const STATUS_TYPE_ID = 'storybook-nitroui/device-test'

function DeviceTests() {
  const state = experimental_useTestProviderStore((states) => states[TEST_PROVIDER_ID] ?? 'test-provider-state:pending')
  const counts = experimental_useStatusStore((statuses) => {
    const result = { success: 0, error: 0, pending: 0 }
    for (const byType of Object.values(statuses)) {
      const status = byType[STATUS_TYPE_ID]
      if (status?.value === 'status-value:success') result.success++
      else if (status?.value === 'status-value:error') result.error++
      else if (status?.value === 'status-value:pending') result.pending++
    }
    return result
  })
  const running = state === 'test-provider-state:running'
  const summary = running
    ? `Rendering on device… ${counts.success + counts.error} done, ${counts.pending} to go`
    : state === 'test-provider-state:crashed'
      ? 'The run did not finish. Is a device connected?'
      : counts.success + counts.error === 0
        ? 'Not run yet'
        : `${counts.success} passed, ${counts.error} failed`
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '6px 0' }}>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <strong style={{ fontSize: 13 }}>NitroUI device</strong>
        <span style={{ fontSize: 12, opacity: 0.7 }}>{summary}</span>
      </div>
      <button
        type="button"
        disabled={running}
        aria-label="Run device tests"
        // The run-all event reaches the provider's onRunAll listener in the dev server.
        onClick={() => internal_fullTestProviderStore.runAll()}
        style={{ font: 'inherit', fontSize: 12, padding: '3px 8px', borderRadius: 4, border: '1px solid currentColor', background: 'transparent', color: 'inherit', cursor: running ? 'default' : 'pointer', opacity: running ? 0.5 : 1 }}
      >
        {running ? 'Running…' : 'Run'}
      </button>
    </div>
  )
}

addons.register('storybook-nitroui', () => {
  addons.add(TEST_PROVIDER_ID, {
    type: Addon_TypesEnum.experimental_TEST_PROVIDER,
    render: () => <DeviceTests />,
    clear: () => experimental_getStatusStore(STATUS_TYPE_ID).unset(),
  })
})
