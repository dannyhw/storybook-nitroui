/** Ports and addresses. Runs on Node (the builder) and Bun (the CLI). */
import { createConnection, createServer } from 'node:net'
import { networkInterfaces } from 'node:os'

/** True when nothing listens on `port` and it can be bound on all interfaces. */
export async function isPortFree(port: number): Promise<boolean> {
  // A server on 127.0.0.1 alone does not block binding `::`, so also try to connect.
  const answers = await new Promise<boolean>((done) => {
    const socket = createConnection({ port, host: '127.0.0.1' })
    socket.setTimeout(500)
    socket.once('connect', () => { socket.destroy(); done(true) })
    socket.once('timeout', () => { socket.destroy(); done(false) })
    socket.once('error', () => done(false))
  })
  if (answers) return false
  return await new Promise<boolean>((done) => {
    const server = createServer()
    server.once('error', () => done(false))
    server.listen({ port, exclusive: true }, () => server.close(() => done(true)))
  })
}

/** `preferred` if free, else the next free port above it. `avoid` lists ports already handed out. */
export async function freePort(preferred: number, avoid: number[] = []): Promise<number> {
  for (let port = preferred; port < preferred + 100 && port < 65536; port++) {
    if (!avoid.includes(port) && await isPortFree(port)) return port
  }
  throw new Error(`No free port in ${preferred}-${preferred + 99}`)
}

/** This computer's address on the local network (IPv4, Wi-Fi or Ethernet first). */
export function lanAddress(): string | undefined {
  const interfaces = networkInterfaces()
  const candidates = Object.entries(interfaces).flatMap(([name, addresses]) =>
    (addresses ?? []).filter((address) => address.family === 'IPv4' && !address.internal).map((address) => ({ name, address: address.address })))
  // en0/en1 are Wi-Fi and Ethernet on a Mac; utun/bridge/vmnet are VPNs and VMs.
  const ranked = candidates.sort((a, b) => rank(a.name) - rank(b.name))
  return ranked[0]?.address
}

function rank(name: string) {
  if (/^en\d/.test(name) || /^(eth|wlan)\d/.test(name)) return 0
  if (/^(utun|bridge|vmnet|vboxnet|docker|awdl|llw)/.test(name)) return 2
  return 1
}

/**
 * The address a device uses to reach this computer. `configured` is `--host` or `devServer.host`:
 * unset means `localhost` for simulators, emulators and USB Android, the network address otherwise.
 */
export function deviceHost(configured: string | undefined, needsNetwork: boolean): string {
  if (configured !== undefined && configured !== '' && configured !== 'lan') return configured
  if (configured !== 'lan' && !needsNetwork) return 'localhost'
  const address = lanAddress()
  if (address === undefined) throw new Error('This computer has no network address for the device to reach; connect to Wi-Fi or pass --host')
  return address
}

export function isLoopback(host: string) {
  return host === 'localhost' || host === '127.0.0.1' || host === '::1'
}

/** This computer's Storybook on `port`, spelled the way `storybook dev` prints it ("Local: http://127.0.0.1:6006/"). */
export const storybookUrl = (port: number) => `http://127.0.0.1:${port}`
