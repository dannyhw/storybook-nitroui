/**
 * The `iframe.html` the web manager loads as its preview. The story renders on a device, so this page
 * only bridges the manager's postMessage channel to the device through the relay, and shows which
 * device it drives (with an optional live mirror of the canvas).
 */
import { API_PATH, RELAY_PATH } from '../remote/protocol.ts'

export function proxyIframeHtml(options: { token: string }) {
  const config = JSON.stringify({ token: options.token, relayPath: RELAY_PATH, apiPath: API_PATH })
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>NitroUI device preview</title>
<style>
  :root { color-scheme: light dark; --bg: #f6f9fc; --fg: #2e3438; --muted: #73828c; --card: #fff; --border: #d9e0e6; --ok: #2a9d4b; --bad: #d93b3b; --accent: #029cfd; }
  @media (prefers-color-scheme: dark) { :root { --bg: #1b1c1d; --fg: #e3e6e8; --muted: #95a1ab; --card: #222425; --border: #3a3d40; } }
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; background: var(--bg); color: var(--fg); font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  body { display: flex; flex-direction: column; }
  header { display: flex; align-items: center; gap: 10px; padding: 8px 12px; border-bottom: 1px solid var(--border); background: var(--card); flex-wrap: wrap; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--muted); flex: none; }
  .dot.on { background: var(--ok); } .dot.err { background: var(--bad); }
  select { font: inherit; color: inherit; background: var(--bg); border: 1px solid var(--border); border-radius: 6px; padding: 3px 6px; max-width: 280px; }
  label { display: inline-flex; gap: 5px; align-items: center; color: var(--muted); }
  .spacer { flex: 1; }
  main { flex: 1; display: flex; align-items: center; justify-content: center; padding: 16px; min-height: 0; }
  .card { text-align: center; max-width: 420px; }
  .card h1 { font-size: 15px; margin: 0 0 6px; }
  .card p { margin: 4px 0; color: var(--muted); }
  code { font: 12px ui-monospace, SFMono-Regular, Menlo, monospace; background: var(--card); border: 1px solid var(--border); border-radius: 4px; padding: 1px 4px; }
  img { max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 6px; box-shadow: 0 1px 6px rgba(0,0,0,.15); background: #fff; }
  .errors { color: var(--bad); text-align: left; white-space: pre-wrap; font: 12px ui-monospace, Menlo, monospace; margin-top: 8px; }
</style>
</head>
<body>
<header>
  <span class="dot" id="dot"></span>
  <span id="title">Connecting to Storybook…</span>
  <select id="devices" aria-label="Device" hidden></select>
  <span class="spacer"></span>
  <label><input type="checkbox" id="mirror"> Mirror canvas</label>
</header>
<main id="main"><div class="card" id="card"><h1>Waiting for a device</h1><p>Launch the NitroUI app against this Storybook.</p></div></main>
<script>
(() => {
  const config = ${config};
  const KEY = 'storybook-channel';
  const els = { dot: document.getElementById('dot'), title: document.getElementById('title'), devices: document.getElementById('devices'), mirror: document.getElementById('mirror'), main: document.getElementById('main') };
  const store = {
    get(key) { try { return localStorage.getItem('storybook-nitroui:' + key); } catch { return null; } },
    set(key, value) { try { localStorage.setItem('storybook-nitroui:' + key, value); } catch {} },
  };
  const params = new URLSearchParams(location.search);
  // The story the manager shows; the device follows it after (re)binding. Before the manager has a
  // story it loads this page with id=*, which the device resolves to its current or first story.
  let managerStory = params.get('id');
  let socket, open = false, bound, devices = [], retry = 500, lastRender, mirrorUrl;
  const outbox = [];

  function send(text) { if (open && bound) socket.send(text); else outbox.push(text); }
  function control(message) { if (open) socket.send(JSON.stringify(message)); }

  window.addEventListener('message', (event) => {
    if (event.source !== window.parent || typeof event.data !== 'string' || !event.data.includes('"' + KEY + '"')) return;
    try {
      const { event: channelEvent } = JSON.parse(event.data);
      if (channelEvent && channelEvent.type === 'setCurrentStory') managerStory = channelEvent.args[0] && channelEvent.args[0].storyId || managerStory;
    } catch {}
    send(event.data);
  });

  function toManager(text) { window.parent.postMessage(text, location.origin); }

  function connect() {
    const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
    socket = new WebSocket(scheme + '://' + location.host + config.relayPath + '?role=proxy&token=' + config.token);
    socket.onopen = () => {
      open = true; retry = 500;
      control({ nitroui: 'bind', key: store.get('device') || undefined });
      control({ nitroui: 'mirror', enabled: els.mirror.checked });
    };
    socket.onmessage = (event) => {
      const data = event.data;
      if (typeof data !== 'string') return;
      if (data.startsWith('{"nitroui":')) return onControl(JSON.parse(data));
      toManager(data);
    };
    socket.onclose = () => {
      open = false; bound = undefined; render();
      setTimeout(connect, retry); retry = Math.min(retry * 2, 5000);
    };
  }

  function onControl(message) {
    if (message.nitroui === 'devices') {
      const wasBound = bound;
      devices = message.devices; bound = message.bound;
      if (bound && bound !== wasBound) {
        const device = devices.find((d) => d.id === bound);
        if (device) store.set('device', device.key);
        // The manager's story wins, as in web Storybook; then flush what it sent while unbound.
        if (managerStory) socket.send(JSON.stringify({ key: KEY, event: { type: 'setCurrentStory', args: [{ storyId: managerStory, viewMode: 'story' }], from: 'nitroui-proxy' }, refId: null }));
        for (const text of outbox.splice(0)) socket.send(text);
      }
      render();
    } else if (message.nitroui === 'rendered') {
      lastRender = message.result; render();
    } else if (message.nitroui === 'mirror') {
      mirrorUrl = message.url; render();
    }
  }

  els.devices.addEventListener('change', () => {
    const device = devices.find((d) => d.id === els.devices.value);
    if (device) { store.set('device', device.key); control({ nitroui: 'bind', key: device.key, id: device.id }); }
  });
  els.mirror.checked = store.get('mirror') === '1';
  els.mirror.addEventListener('change', () => {
    store.set('mirror', els.mirror.checked ? '1' : '0');
    control({ nitroui: 'mirror', enabled: els.mirror.checked });
    if (!els.mirror.checked) mirrorUrl = undefined;
    render();
  });

  function escape(text) { return String(text).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }

  // "iPhone 18 Pro · iOS", as deviceTitle() in protocol.ts; devices that share a name also show the
  // shortest start of their ID (at least 8 characters) that tells them apart, e.g. "AE4FEBEB" or
  // "emulator-5556". The full ID is in the tooltip.
  function deviceName(d) {
    const name = (d.name || d.label) + ' · ' + (d.platform === 'ios' ? 'iOS' : 'Android');
    if (!d.name) return name;
    const others = devices.filter((o) => o.id !== d.id && o.name === d.name && o.platform === d.platform).map((o) => o.label);
    if (others.length === 0) return name;
    let length = 8;
    while (length < d.label.length && others.some((label) => label.startsWith(d.label.slice(0, length)))) length++;
    return name + ' (' + d.label.slice(0, length) + ')';
  }

  function render() {
    const device = devices.find((d) => d.id === bound);
    els.dot.className = 'dot' + (device ? (lastRender && lastRender.status !== 'rendered' ? ' err' : ' on') : '');
    els.title.textContent = !open ? 'Connecting to Storybook…' : device ? 'Rendering on ' + deviceName(device) : 'No device connected';
    els.title.title = device ? device.key : '';
    els.devices.hidden = devices.length < 2;
    els.devices.innerHTML = devices.map((d) => '<option value="' + escape(d.id) + '" title="' + escape(d.key) + '"' + (d.id === bound ? ' selected' : '') + '>' + escape(deviceName(d)) + '</option>').join('');
    if (device && els.mirror.checked && mirrorUrl) {
      els.main.innerHTML = '<img alt="Story canvas on ' + escape(deviceName(device)) + '" src="' + escape(mirrorUrl) + '">';
      return;
    }
    if (!device) {
      els.main.innerHTML = '<div class="card"><h1>Waiting for a device</h1><p>Launch the NitroUI app against this Storybook, for example</p><p><code>xcrun simctl launch booted &lt;bundle id&gt; -NitroUIDevServerURL http://localhost:8082</code></p></div>';
      return;
    }
    const story = lastRender ? lastRender.storyId : device.storyId;
    const errors = lastRender && lastRender.errors.length ? '<div class="errors">' + escape(lastRender.errors.map((e) => e.message).join('\\n')) + '</div>' : '';
    const status = lastRender ? (lastRender.status === 'rendered' ? 'Rendered in ' + lastRender.durationMs + ' ms' : 'Story ' + lastRender.status) : 'Waiting for the first render';
    els.main.innerHTML = '<div class="card"><h1 title="' + escape(device.key) + '">This story renders on ' + escape(deviceName(device)) + '</h1><p>' + (story ? '<code>' + escape(story) + '</code>' : '') + '</p><p>' + escape(status) + '</p>' + errors + '</div>';
  }

  render();
  connect();
})();
</script>
</body>
</html>
`
}
