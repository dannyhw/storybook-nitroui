/**
 * The `iframe.html` the web manager loads as its preview. The story renders on devices, so this page
 * bridges the manager's postMessage channel to the lead device through the relay, and shows a live,
 * interactive video tile for each device (`src/preview-web`, served at `PREVIEW_SCRIPT_PATH`).
 */
import { API_PATH, RELAY_PATH } from '../remote/protocol.ts'
import { HUB_PATH, type LiveVideoSupport } from './stream/hub.ts'

export const PREVIEW_SCRIPT_PATH = '/storybook-nitroui/preview-web.js'

export function proxyIframeHtml(options: { token: string; liveVideo: LiveVideoSupport }) {
  const config = JSON.stringify({ token: options.token, relayPath: RELAY_PATH, apiPath: API_PATH, hubPath: HUB_PATH, liveVideo: options.liveVideo })
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>NitroUI device preview</title>
<style>
  :root { color-scheme: light dark; --bg: #f6f9fc; --fg: #2e3438; --muted: #73828c; --card: #fff; --border: #d9e0e6; --ok: #2a9d4b; --bad: #d93b3b; --accent: #029cfd; --screen: #e8edf1; }
  @media (prefers-color-scheme: dark) { :root { --bg: #1b1c1d; --fg: #e3e6e8; --muted: #95a1ab; --card: #222425; --border: #3a3d40; --screen: #2b2d2f; } }
  * { box-sizing: border-box; }
  html, body, #root { margin: 0; height: 100%; }
  body { background: var(--bg); color: var(--fg); font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  #root { display: flex; flex-direction: column; }
  header { display: flex; align-items: center; gap: 10px; padding: 6px 12px; border-bottom: 1px solid var(--border); background: var(--card); flex-wrap: wrap; min-height: 40px; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--muted); flex: none; }
  .dot.on { background: var(--ok); }
  .chips { display: flex; gap: 6px; flex-wrap: wrap; }
  .chip { display: inline-flex; gap: 5px; align-items: center; border: 1px solid var(--border); border-radius: 999px; padding: 2px 9px 2px 6px; cursor: pointer; }
  .chip.gone { opacity: .55; }
  .chip input { margin: 0; }
  .spacer { flex: 1; }
  .segmented { display: inline-flex; border: 1px solid var(--border); border-radius: 6px; overflow: hidden; }
  .segmented button { font: inherit; color: inherit; background: none; border: 0; padding: 3px 10px; cursor: pointer; }
  .segmented button[aria-pressed="true"] { background: var(--accent); color: #fff; }
  main { flex: 1; min-height: 0; display: flex; align-items: safe center; justify-content: safe center; gap: 16px; padding: 16px; overflow: auto; }
  .tile { display: flex; flex-direction: column; gap: 6px; flex: none; }
  .caption { display: flex; align-items: center; gap: 6px; height: 22px; min-width: 0; }
  .caption strong { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .status { color: var(--muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; font-size: 12px; }
  .status.bad { color: var(--bad); }
  .badge { font: inherit; font-size: 11px; border-radius: 4px; padding: 0 6px; border: 1px solid var(--accent); background: var(--accent); color: #fff; flex: none; }
  .badge.ghost { background: none; color: var(--muted); border-color: var(--border); cursor: pointer; }
  .badge.ghost:hover:not(:disabled) { color: var(--accent); border-color: var(--accent); }
  .caption strong { flex: 0 1 auto; min-width: 4em; }
  .caption .status { flex: 1 1 0; }
  .badge.video[aria-pressed="true"] { color: var(--bad); border-color: var(--bad); }
  .badge.video[aria-pressed="true"]::before { content: ""; display: inline-block; width: 6px; height: 6px; margin-right: 4px; border-radius: 50%; background: var(--bad); vertical-align: 1px; }
  .screen { position: relative; overflow: hidden; border-radius: 14px; background: var(--screen); box-shadow: 0 1px 6px rgba(0,0,0,.15); }
  .tile.lead .screen { outline: 2px solid var(--accent); outline-offset: 2px; }
  .surface { position: absolute; }
  .overlay { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; text-align: center; padding: 12px; color: var(--muted); pointer-events: none; }
  .overlay.bad { color: var(--bad); }
  .placeholder { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; text-align: center; padding: 16px; color: var(--muted); }
  .toggle { display: inline-flex; gap: 5px; align-items: center; color: var(--muted); cursor: pointer; }
  .toggle input { margin: 0; }
  .mirror { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; }
  .note { position: absolute; left: 8px; bottom: 8px; padding: 1px 6px; border-radius: 4px; background: rgba(0,0,0,.45); color: #fff; font-size: 11px; pointer-events: none; }
  .errors { position: absolute; left: 8px; right: 8px; bottom: 8px; margin: 0; max-height: 40%; overflow: auto; padding: 8px; border-radius: 8px; background: rgba(217,59,59,.92); color: #fff; font: 11px ui-monospace, Menlo, monospace; white-space: pre-wrap; }
  .card { text-align: center; max-width: 420px; }
  .card h1 { font-size: 15px; margin: 0 0 6px; }
  .card p { margin: 4px 0; color: var(--muted); }
  code { font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; background: var(--card); border: 1px solid var(--border); border-radius: 4px; padding: 1px 4px; }
</style>
<script>window.__NITROUI__ = ${config};</script>
<script type="module" src="${PREVIEW_SCRIPT_PATH}"></script>
</head>
<body><div id="root"></div></body>
</html>
`
}
