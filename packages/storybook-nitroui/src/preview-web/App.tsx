/**
 * The web preview: a live, interactive video tile for each device, side by side. The lead device
 * answers the manager (Controls, actions); the others follow its story, args and globals.
 *
 * A tile shows a screenshot after each render until its Live video button is turned on; the page
 * remembers that per device. Tiles are keyed by device key and video connections by
 * simulator/emulator (`hostId`), so a story change only re-renders the tile captions, and a reload of
 * the app on the device keeps its video.
 */
import { DeviceClientProvider, DeviceScreen, useDeviceScreenClient } from '@expo/hub-client'
import { useEffect, useLayoutEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import { deviceTitle, type DeviceSummary, type RenderResult } from '../remote/protocol.ts'
import { storage, type Bridge } from './bridge.ts'

type View = 'screen' | 'canvas'
type Size = { width: number; height: number }

const GAP = 16
const CAPTION = 44
const FALLBACK_ASPECT = 9 / 19.5

function readHidden(): string[] {
  try {
    return JSON.parse(storage.get('hidden') ?? '[]') as string[]
  } catch {
    return []
  }
}

export function App({ bridge }: { bridge: Bridge }) {
  const state = useSyncExternalStore(bridge.subscribe, bridge.getState)
  const deviceUi = useSyncExternalStore(bridge.subscribe, bridge.getDeviceUi)
  const streams = useSyncExternalStore(bridge.subscribe, bridge.getStreams)
  const isLive = (device: DeviceSummary) => canStream(device) && streams.includes(device.key)
  const [hidden, setHidden] = useState(readHidden)
  const [view, setView] = useState<View>(() => (storage.get('view') === 'canvas' ? 'canvas' : 'screen'))

  const connectedKeys = new Set(state.devices.map((device) => device.key))
  const lead = state.devices.find((device) => device.id === state.bound)
  // Every device seen this session, so a tile stays while its app reloads.
  const all = Object.values(state.known).sort((a, b) => a.platform.localeCompare(b.platform) || deviceTitle(a).localeCompare(deviceTitle(b)))
  const shown = all.filter((device) => !hidden.includes(device.key) || device.key === lead?.key)
  const shownKeys = shown.map((device) => device.key).join(',')

  useEffect(() => {
    bridge.follow(shownKeys === '' ? [] : shownKeys.split(','))
  }, [bridge, shownKeys])

  function toggle(key: string) {
    const next = hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key]
    storage.set('hidden', JSON.stringify(next))
    setHidden(next)
  }

  function changeView(next: View) {
    storage.set('view', next)
    setView(next)
  }

  const aspects = shown.map((device) => aspectOf(state.renders[device.key], view, isLive(device)))
  const [grid, gridRef] = useSize<HTMLElement>()
  const height = tileHeight(grid, aspects)

  return (
    <>
      <header>
        <span className={`dot ${lead ? 'on' : ''}`} />
        <span className="title">{!state.open ? 'Connecting to Storybook…' : lead ? `Driving ${deviceTitle(lead)}` : 'No device connected'}</span>
        <span className="chips">
          {all.length > 1 && all.map((device) => (
            <label key={device.key} className={`chip ${connectedKeys.has(device.key) ? '' : 'gone'}`} title={device.key}>
              <input type="checkbox" checked={!hidden.includes(device.key) || device.key === lead?.key} disabled={device.key === lead?.key} onChange={() => toggle(device.key)} />
              {deviceTitle(device)}
            </label>
          ))}
        </span>
        <span className="spacer" />
        <label className="toggle" title="Show the devices' own Storybook sidebar and panels instead of the story alone">
          <input type="checkbox" checked={deviceUi} onChange={(event) => bridge.setDeviceUi(event.target.checked)} />
          Device UI
        </label>
        <span className="segmented" role="group" aria-label="Show">
          <button type="button" aria-pressed={view === 'screen'} onClick={() => changeView('screen')}>Screen</button>
          <button type="button" aria-pressed={view === 'canvas'} onClick={() => changeView('canvas')}>Canvas</button>
        </span>
      </header>
      <main ref={gridRef}>
        {shown.length === 0 && (
          <div className="card">
            <h1>Waiting for a device</h1>
            <p>Launch the NitroUI app against this Storybook, for example</p>
            <p><code>nitro-storybook ios</code> or <code>nitro-storybook android</code></p>
          </div>
        )}
        {shown.map((device, index) => (
          <Tile
            key={device.key}
            device={state.devices.find((d) => d.key === device.key) ?? device}
            connected={connectedKeys.has(device.key)}
            isLead={device.key === lead?.key}
            live={isLive(device)}
            render={state.renders[device.key]}
            mirror={state.mirrors[device.key]}
            view={view}
            size={{ height, width: height * aspects[index]! }}
            onLead={() => bridge.lead(device)}
            onVideo={(on) => bridge.setStream(device.key, on)}
          />
        ))}
      </main>
    </>
  )
}

function Tile({ device, connected, isLead, live, render, mirror, view, size, onLead, onVideo }: {
  device: DeviceSummary
  connected: boolean
  isLead: boolean
  live: boolean
  render: RenderResult | undefined
  mirror: string | undefined
  view: View
  size: Size
  onLead: () => void
  onVideo: (on: boolean) => void
}) {
  const status = !connected ? 'App reconnecting…' : render === undefined ? 'Waiting for a render' : render.status === 'rendered' ? `${render.storyId} · ${render.durationMs} ms` : `${render.storyId} · ${render.status}`
  const errors = render?.errors ?? []
  return (
    <section className={`tile ${isLead ? 'lead' : ''}`} style={{ width: size.width }}>
      <div className="caption">
        <strong title={device.key}>{deviceTitle(device)}</strong>
        {isLead
          ? <span className="badge" title="The manager's Controls and actions come from this device">Lead</span>
          : <button type="button" className="badge ghost" disabled={!connected} onClick={onLead} title="Drive this device from the manager">Lead</button>}
        <span className={`status ${render !== undefined && render.status !== 'rendered' ? 'bad' : ''}`} title={status}>{status}</span>
        {canStream(device) && (
          <button type="button" className="badge ghost video" aria-pressed={live} onClick={() => onVideo(!live)} title={live ? 'Stop the live video and show a screenshot after each render' : 'Show this device as live video you can tap, scroll and type into'}>
            {live ? 'Live' : 'Live video'}
          </button>
        )}
      </div>
      <div className="screen" style={{ width: size.width, height: size.height }}>
        {live && device.hostId !== undefined
          ? <Crop render={render} view={view}><Stream hostId={device.hostId} /></Crop>
          : <Mirror url={mirror} reason={noVideoReason(device)} />}
        {errors.length > 0 && <pre className="errors">{errors.map((error) => error.message).join('\n')}</pre>}
      </div>
    </section>
  )
}

/**
 * Without live video: the canvas as a screenshot after each render, and why there is no video (when
 * the device cannot stream). The tile keeps the canvas's aspect ratio, so the screenshot fills it.
 */
function Mirror({ url, reason }: { url: string | undefined; reason: string | undefined }) {
  return (
    <>
      {url !== undefined && <img className="mirror" alt="" src={url} />}
      {url === undefined
        ? <div className="placeholder">{reason ?? 'A screenshot shows after the next render.'}</div>
        : <div className="note" title={reason}>Screenshot after each render</div>}
    </>
  )
}

/** Shows the whole screen, or only the story canvas by sizing the screen around it (no re-encode). */
function Crop({ render, view, children }: { render: RenderResult | undefined; view: View; children: ReactNode }) {
  const frame = render?.frame
  const window = render?.window
  if (view === 'screen' || frame === undefined || window === undefined || frame.width <= 0 || frame.height <= 0) {
    return <div className="surface" style={{ inset: 0 }}>{children}</div>
  }
  return (
    <div
      className="surface"
      style={{
        width: `${(window.width / frame.width) * 100}%`,
        height: `${(window.height / frame.height) * 100}%`,
        left: `${(-frame.x / frame.width) * 100}%`,
        top: `${(-frame.y / frame.height) * 100}%`,
      }}
    >
      {children}
    </div>
  )
}

/** One hub connection per simulator/emulator; it lives as long as the tile. */
function Stream({ hostId }: { hostId: string }) {
  const [platform, id] = hostId.split(/:(.*)/s) as ['ios' | 'android', string]
  const options = useMemo(() => ({
    // The relay's token in the path admits this page to the server's hub proxy.
    baseUrl: `${location.origin}${window.__NITROUI__.hubPath}/${window.__NITROUI__.token}/vendor/${platform === 'ios' ? 'serve-sim' : 'serve-emu'}`,
    device: id,
    // WebCodecs (H.264) needs a secure context, which a LAN address (http://192.168…) is not.
    streamMode: window.isSecureContext ? 'h264' as const : 'mjpeg' as const,
  }), [platform, id])
  return (
    <DeviceClientProvider key={hostId} platform={platform} options={options}>
      <Screen />
    </DeviceClientProvider>
  )
}

function Screen() {
  const client = useDeviceScreenClient()
  const loading = client.status !== 'error' && client.status !== 'idle' && !client.framePresented
  return (
    <>
      <DeviceScreen client={client} />
      {loading && <div className="overlay">Connecting video…</div>}
      {client.status === 'error' && <div className="overlay bad">{client.error ?? 'Video unavailable'}</div>}
    </>
  )
}

/** A simulator or emulator on this computer, on a platform the server can stream. */
function canStream(device: DeviceSummary) {
  return noVideoReason(device) === undefined
}

/** Why a device cannot show live video, or undefined when it can. */
function noVideoReason(device: DeviceSummary) {
  if (device.hostId === undefined) return 'Only simulators and emulators on this computer can show live video.'
  return window.__NITROUI__.liveVideo[device.platform]
}

/** Width over height of a tile: the screen, or the canvas in Canvas mode and for screenshots. */
function aspectOf(render: RenderResult | undefined, view: View, live: boolean) {
  const box = view === 'canvas' || !live ? render?.frame : render?.window
  return box !== undefined && box.width > 0 && box.height > 0 ? box.width / box.height : FALLBACK_ASPECT
}

/** The tallest tile height at which every tile fits side by side in the grid. */
function tileHeight(grid: Size, aspects: number[]) {
  if (aspects.length === 0 || grid.width === 0) return 0
  const sum = aspects.reduce((total, aspect) => total + aspect, 0)
  const byWidth = (grid.width - GAP * (aspects.length + 1)) / sum
  return Math.max(80, Math.min(grid.height - CAPTION - GAP * 2, byWidth))
}

function useSize<T extends HTMLElement>(): [Size, (element: T | null) => void] {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 })
  const [element, setElement] = useState<T | null>(null)
  useLayoutEffect(() => {
    if (element === null) return
    const observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return [size, setElement]
}
