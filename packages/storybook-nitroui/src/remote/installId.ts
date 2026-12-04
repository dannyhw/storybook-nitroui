import { MMKV } from 'nitro-mmkv'

let memoryId: string | undefined

/**
 * A random id for this app install, kept in the manager's MMKV store (key `installId`), so a device
 * that was not given a name gets a remote key that is unique among simulators and stable across
 * reloads and relaunches. Without storage it is random per JS runtime.
 */
export function installId(): string {
  try {
    const storage = new MMKV({ id: 'storybook-nitroui' })
    const existing = storage.getString('installId')
    if (existing !== undefined && existing !== '') return existing
    const id = randomId()
    storage.set('installId', id)
    return id
  } catch {
    memoryId ??= randomId()
    return memoryId
  }
}

// NitroUI's runtime declares no `crypto`; device/shims.ts installs `getRandomValues`.
type Crypto = { getRandomValues<T extends ArrayBufferView>(array: T): T }

function randomId(): string {
  const { crypto } = globalThis as unknown as { crypto: Crypto }
  const bytes = crypto.getRandomValues(new Uint8Array(4))
  return [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
