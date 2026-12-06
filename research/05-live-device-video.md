# 05 — Live device video in the web preview

Research and a proof of concept, 2026-12-04, on branch `poc/live-device-streams`. Measured on an Apple Silicon
Mac with an iPhone Air simulator (iOS 27.0) and an Android 15 emulator (`emulator-5554`) booted.

Before this work, the web preview (`iframe.html`) showed which device it drove, plus an optional screenshot of the canvas
taken after each render (`src/server/screenshot.ts`, the "Mirror canvas" checkbox). The goal: a live,
interactive video of each simulator and emulator, that

- stays connected across story changes (the device and its capture session are long-lived; nothing reconnects
  per story),
- comes back near-instantly after a page reload,
- shows several devices side by side to compare them,
- forwards taps, drags and scrolls to the device.

## 1. Where the connection lives

The manager sets the preview iframe's `src` once and keeps the iframe across story changes
(`code/core/src/manager/components/preview/FramesRenderer.tsx` in storybookjs/storybook: `frames[...]` is
filled only when empty, and `<Viewport key={id}>` is stable). Story changes reach the iframe as channel
messages. So a video connection opened by our proxy page survives every story change with no extra work. What
remains is making it cheap when it does restart (page reload, Storybook restart), which is a property of the
backend: it must keep one capture session per device, independent of viewers.

## 2. Backends compared

Three backends were spiked against the same two devices. Full reports and spike code from this session are in the scratchpad
(`research-expo/`, `research-simdeck/`, `research-diy/`). Their key facts are summarised here.

| | Expo device hub (T3 Code's stack) | NativeScript SimDeck | Own pipeline |
| --- | --- | --- | --- |
| What it is | `expo-device-hub` 0.26 (MIT) with `@expo/serve-sim` (Apache-2.0) and serve-emu; browser client `@expo/hub-client` (React) | One Rust daemon, `simdeck` 0.2 | ~1,100–1,200 lines of ours: scrcpy-server jar (Android), a ~300–450 line Objective-C helper on private SimulatorKit APIs (iOS), H.264 over our relay websocket into WebCodecs |
| iOS capture | In-process Swift addon, zero-copy IOSurface, VideoToolbox H.264 | Framebuffer, VideoToolbox H.264 | Same idea as Expo, in our helper (spiked, ~60 fps) |
| Android capture | Emulator gRPC screenshots, system `ffmpeg` libx264; scrcpy for input | Only emulators it booted, or started with `-share-vid`: **failed on the shared emulator** | scrcpy-server v4.0 (H.264 from MediaCodec, plus touch and keys), also works on phones |
| Browser transport | H.264 over HTTP (iOS) and WS (Android) into WebCodecs by default; WebRTC or MJPEG opt-in | WebRTC only | H.264 over WS into WebCodecs; MJPEG fallback |
| Page reload → first frame (warm) | 0.3–1.0 s (0.44 s measured in the POC) | 0.46–0.84 s (iOS only) | **16–21 ms Android, 44 ms iOS** |
| Cold start → first frame | iOS 6.9–9.2 s, Android 1.2–1.8 s | iOS 3.2–4.3 s | Android 0.4–0.6 s, iOS ~1 s |
| CPU | 2.5–2.9 % idle with sessions, ~8 % watching both | 17.5 % per iOS viewer | ~0 % idle, 2–4 % streaming |
| Input | Taps, drags, multi-touch, scroll wheel, keyboard, hardware buttons, rotate (all in `DeviceScreen`) | Taps over a control WS | Android: touch and keys via scrcpy. iOS: touch via private HID, half verified |
| Footprint | ~78 MB, Apple Silicon only; needs `ffmpeg` with libx264 for Android; downloads a scrcpy jar from GitHub on first Android use | 188 MB; writes `~/.simdeck/service.json` (takes over the user's global SimDeck); GPL x264 linked statically | No new npm dependencies; jar (~730 KB, Apache-2.0) and helper source shipped, helper compiled with `xcrun clang` on first use |
| Maintenance | Expo ships fast (44 stable and 206 canary releases since June 2026): pin exact versions | One maintainer, 0.x, 0.2 removed the `daemon` command and broke earlier integrations | Ours: about a day per major Xcode release to re-check the private APIs |
| Verdict | **Use now**, as a child process (as T3 does) | Borrow ideas only | **Strong medium-term option** if the hub's weight or behaviour becomes a problem |

Things every option shares:

- **iOS has no public streaming API.** `simctl io recordVideo` writes nothing until it stops (0-byte file, empty
  pipe), and `simctl io screenshot` manages about 2–4 fps. Live iOS video always means private SimulatorKit APIs
  plus VideoToolbox, whoever owns that code.
- **WebCodecs needs a secure context.** `http://localhost` qualifies, but `http://192.168.x.y:6006` (a LAN
  Storybook) does not. A LAN viewer needs MJPEG (both Expo and our own pipeline can serve it).
- **Physical iPhones cannot be streamed this way.** They keep the screenshot-free "renders on …" card (or a
  NitroUI-side snapshot later).

## 3. The proof of concept

On `poc/live-device-streams`, with Phase 1 below done on top. Run with `bun run storybook:ios` and `bun run storybook:android`
in `apps/example` (the second reuses the first's Storybook), then open http://127.0.0.1:6006.

![Two live devices following one story, cropped to the canvas](../docs/screenshots/live-streams-canvas.png)

| Piece | File | What |
| --- | --- | --- |
| Hub process | `src/server/stream/hub.ts` | Spawns `expo-device-hub` (h264 transport, its own state under `.nitro/storybook-nitroui/device-hub`) on the first video request; reads the session token from its startup line; proxies `/storybook-nitroui/hub/*` HTTP and websocket upgrades to it with the token added, behind the same origin guard as the relay |
| Device identity | `src/server/host-devices.ts`, `relay.ts` | Each connected device gets a `hostId` (`ios:<udid>` / `android:<serial>`), looked up once per device key. Video is keyed by it, so an app reload (new relay connection) keeps the same video |
| Lead and followers | `src/server/relay.ts`, `src/remote/protocol.ts` | A proxy binds one **lead** device, as before, and new `follow` keys. The manager's channel frames go to the lead and every follower; only the lead answers the manager. A follower that joins (or gets a new lead) is synced to the lead's story, args and globals with the existing `state` and `render` RPCs |
| Preview page | `src/preview-web/*`, `src/server/proxy-iframe.ts`, `src/server/preview-web.ts` | `iframe.html` is now a shell that loads a React page (~410 KB), prebuilt to `dist/preview-web.js` at `prepack` and bundled from source with rolldown in the repo. The channel bridge lives outside React. One tile per device seen this session, each with `DeviceClientProvider` and `DeviceScreen` from `@expo/hub-client`, keyed by `hostId`. The header has device chips (show or hide), a Lead button per tile, and **Screen / Canvas**: Canvas crops the same video to the story's frame from the last render result with CSS (no re-encode, input mapping unchanged) |

Measured through the real manager UI in headless Chrome, both devices attached:

| Check | Result |
| --- | --- |
| Page load → video on both tiles | ~0.9 s |
| Sidebar click → both devices rendered the new story | 112–275 ms |
| Hub connections opened during 5 story changes | **0**; frames kept decoding throughout |
| Full page reload → video on both tiles | 0.44 s |
| A Controls edit | Applied on both devices |
| Click through a tile, in Screen and Canvas mode | Reached the device; `onPress` recorded |
| `nitro-storybook stop` | Hub, ffmpeg and scrcpy all exit |

Open after the POC, and how Phase 1 settled them:

- **Device chrome in Screen mode.** Fixed: the device hides its chrome while a web preview views it (below).
- **Bundling at runtime.** Fixed: prebuilt at `prepack`.
- **Hard dependency.** Fixed: `expo-device-hub` is an optional dependency, with a screenshot fallback.
- **Cold iOS start.** Accepted: a device's capture starts when its video is first turned on, so the first iOS
  frame takes ~3.9 s (see **Opt-in video** below).
- **Token in the page.** Fixed as a side effect: the page never sees the hub token; the Storybook server adds
  it when proxying `/storybook-nitroui/hub/*`.
- **Old mirror code.** Kept, as the fallback for devices without video.
- **Double `onPress` on iOS.** Still open. A native tap does the same, so it is not caused by the stream.

## 4. Plan

### Phase 1: ship the hub-backed preview (done)

1. **Optional, with a fallback.** `expo-device-hub` is pinned (0.26.2) in `optionalDependencies`, so npm and Bun
   install it by default and a failed install is not fatal. `@expo/hub-client` is a devDependency, since it is
   compiled into the prebuilt page. `liveVideoSupport()` checks the option, Apple Silicon, the package and (for
   Android) `ffmpeg` with libx264 at startup, logs why a platform has no video, and the page gets the reasons.
   Such tiles, physical devices and `framework.options.liveVideo: false` show the screenshot mirror after each
   render, with the reason on hover.
2. **Prebuilt page.** `bun run build:preview-web` writes `dist/preview-web.js` at `prepack`; the published
   package leaves out `src/preview-web`. The repo still bundles from source on request.
3. **Device chrome.** The relay sends `presentation: true` to every device a proxy shows (lead or follower)
   unless that proxy turned **Device UI** on, and `false` when the last such proxy leaves or the socket closes.
   `PhoneLayout` drops its bottom bar and sheets and `DesktopLayout` goes full screen, both in place; an earlier
   attempt with a separate layout remounted `StoryCanvas` and left devices blank.
4. **Opt-in video.** Nothing streams until a tile's **Live video** button is turned on; the page remembers it
   per device and tells the server (`stream`), which then skips that device's screenshots. The hub starts on
   the first request. Measured: click → first frame ~0.7 s on Android and ~3.9 s on iOS; a reload with both on
   ~1.1 s; turning video off → screenshot ~0.6 s. An earlier version started every device's capture when it
   connected (`warmDevice`), so the first frame took ~0.9 s, but it ran the hub, ffmpeg and capture for devices
   nobody watched. The hub has no route to stop one device's capture (`/grid/api/shutdown` shuts the simulator
   down), so a capture runs until `storybook dev` stops.
5. **Hub lifetime.** Not detached. The hub stays a child of `storybook dev`, with a preloaded watchdog that
   stops it within ~2–4 s when its parent dies (checked with `kill -9`: no ffmpeg or scrcpy left behind).
   Reusing a hub across `storybook dev` restarts was dropped: it would only save the first video's start, at the
   cost of an orphan process to manage.
6. **MJPEG off localhost.** `streamMode` is `mjpeg` when the page is not a secure context.
7. **Docs.** README ("Live device video"), `docs/ARCHITECTURE.md` §8 and a changeset.

Not done from the original list: switching the test runner and MCP screenshots to the hub's screenshot API.

### Android video is slower than iOS

Android feels noticeably slower than iOS in the preview. The cause is how each platform lets the hub at the
screen:

- **iOS.** serve-sim reads the simulator's framebuffer IOSurface without a copy and encodes it with VideoToolbox
  in hardware, at full resolution (1260×2736) and up to 60 fps. Taps go straight into the simulator's HID input.
- **Android.** The emulator is a VM with no shared framebuffer. serve-emu takes raw RGB screenshots from the
  emulator's gRPC API (`streamScreenshot`) and pipes them into system `ffmpeg`, which encodes them with libx264
  in software (`-preset ultrafast -tune zerolatency`). The stream is downscaled to 576×1280, since raw frames at
  full size would be ~470 MB/s at 60 fps. A static screen updates at ~2 fps. Input goes through a separate
  scrcpy server (`video=false`) over adb.

Measured on 2026-12-05 (MyApp repro, emulator `sbnitroui_a`, iPhone Air simulator).
Frame rate counts distinct frames drawn in the page while a story animates continuously; story-change delay is
from clicking a story in the sidebar until the button's new colour shows in the video, so it includes the
device's render (~60–80 ms warm). Flags go to the hub through `STORYBOOK_NITROUI_HUB_ARGS`:

| Hub flags | Android video size | Distinct frames/s | Story change → video |
| --- | --- | --- | --- |
| default (`grpc-screenshot`, libx264) | 576×1280 | ~48 | 100–127 ms |
| `--encoder hardware --grpc-image-mode mmap` | 576×1280 | ~42 | 100–464 ms (one outlier; others 100–188) |
| `--stream-source scrcpy` | 576×1280 | ~46 | 77–215 ms |
| `--stream-source scrcpy --max-dimension 0` | 920×2048 | ~41 | 88–222 ms |
| `--max-dimension 0` (default source) | 1080×2400 | ~41 | 118–188 ms |
| iOS for reference (serve-sim) | 1260×2736 | ~38 | 73–104 ms |

CPU, on the same Mac (emulator + hub + its encoder, sampled over 12 s with `top`, two samples each, Android video
on). "Animating" is a story redrawing at 60 fps; "still" is the Primary button:

| Hub flags | Animating | Still |
| --- | --- | --- |
| no video (baseline) | ~530% | ~38% |
| default (576×1280) | ~655% (+1.25 cores) | ~35% |
| `--max-dimension 0` (1080×2400) | ~880% (+3.5 cores) | ~37% |
| `--stream-source scrcpy --max-dimension 0` (920×2048) | ~835% (+3 cores) | ~53% |

With scrcpy the H.264 encoding runs inside the emulator, so its cost shows up in the emulator's own process; with
the default source it is the hub's ffmpeg. The app drew 66 frames/s in every case, so no setting slowed it down.

Findings:

- Frame rate and delay are close to iOS with every setting. Android is not slow in the stream itself.
- The 576×1280 size is the hub's `maxDimension: 1280` default, and it applies to every stream source, so
  switching encoder or source alone changes nothing visible. `--max-dimension 0` lifts it, with either source.
- Native resolution costs about 2.5× the CPU of the default while something animates, and the tile rarely shows
  it: in a 1280×800 window the Android tile is 140×312 CSS px (280×624 screen pixels at 2×), so 576×1280 is
  already more than it displays. **The default stays**; native resolution is only worth it for a large or zoomed
  tile, and `--max-dimension 0` alone (full 1080×2400) beats scrcpy there. A middle ground, if tiles get bigger,
  is sizing `--max-dimension` to the tile.
- The hardware encoder with mmap was no better than the default here, and had one slow outlier.
- The emulator renders with SwiftShader (software GPU: `dumpsys SurfaceFlinger` shows "SwiftShader Device"),
  because it was started headless with `-no-window -gpu auto`. That is why one animating story costs about five
  cores and why animations run slower than on the simulator. A windowed emulator, or `-gpu host`, uses the Mac's
  GPU.
- The emulator's JavaScript runs slower than the simulator's (the story's frame counter advanced about 2/3 as
  fast), which makes Android animations look slower regardless of the video.
- Tap-to-screen delay was not measured separately; in the recordings taps look as quick as on iOS.

If the hub's settings stop being enough, the fallback is our own Android pipeline (Phase 3's Android half):
scrcpy for video and input, which the spike measured at ~91 ms from a key press to the change on screen.

### Physical devices

- **iPhone and iPad.** Not supported by the hub: serve-sim captures the simulator's framebuffer and drives its
  HID through private SimulatorKit APIs, which exist only for simulators. A real iPhone's screen can be captured
  over USB as a CoreMediaIO / AVFoundation capture device (as QuickTime's movie recording does), which a small
  native helper could encode with VideoToolbox, but only for viewing: there is no public way to inject touches,
  and XCUITest (WebDriverAgent) takes hundreds of milliseconds per tap and needs a signed runner on the phone.
  Estimate: a few days for view-only video.
- **Android phones.** Likely supported by the hub already, untested: serve-emu's `availableStreamModesForSerial`
  gives any serial that is not `emulator-N` the `scrcpy` mode, which encodes on the phone's hardware encoder and
  takes input over the same connection. The relay already gives a USB phone an `android:<serial>` host id, so
  its tile offers **Live video**. Test with a phone; if it fails, hide the button for non-emulator serials.

### Phase 2: make comparing devices great (about 1 week)

- **Per-tile overrides.** For example dark on one tile and light on another, font scale, or RTL. Followers
  already receive globals; add a per-follower globals patch applied after sync, and show it on the tile.
- **Layout.** Row or grid, and a "1:1 points" scale so an iPhone and a Pixel show at real relative size, using
  `RenderResult.window` (in points). Optional device bezels: hub-client ships `shapes` and `models`.
- **Actions per device.** Followers' actions are dropped today. Tag the relay's action records with the device
  and show them in the Actions panel, or as a toast on the tile.
- **Keyboard.** Focus a tile and type into the device (hub-client's `KeyboardCapture`), plus home and back
  buttons on the tile.
- **Sync.** Resync followers after an HMR full reload of the lead, and show "out of sync" if a follower fails
  to render the lead's story (missing story, render error).
- **Visual diffs.** Reuse `diffImages` to diff two tiles' canvases on demand.

### Phase 3 (optional): own the pipeline

Do this if the hub becomes a problem: install size, Apple Silicon only, ffmpeg, the scrcpy download, its
simulator library injection and forced hardware keyboard, or breakage from its release pace.

- **Interface.** Put a `StreamSource` interface between the relay and the page (`start(hostId)`, `subscribe()`
  → codec config plus access units, `input(event)`), with the hub as the first implementation.
- **Android first (2–3 days).** scrcpy-server v4.0 jar, pinned and shipped. The relay websocket fans out H.264
  access units with keyframe-on-join (cache SPS/PPS plus everything since the last IDR) and drops frames for
  slow viewers until the next keyframe. scrcpy's control socket handles touch and keys. It also streams
  physical Android phones.
- **iOS next (1–1.5 weeks).** A helper on private SimulatorKit APIs (framebuffer IOSurface, VideoToolbox H.264,
  Indigo HID touch), shipped as source and compiled with `xcrun clang` on first use. Feature-detect the private
  symbols and fall back to a 2–4 fps screenshot MJPEG loop. Test against Xcode betas each cycle.
- **Browser.** WebCodecs `VideoDecoder` onto a canvas, MJPEG off localhost; about 200 lines and no React
  needed. The tile UI keeps its shape because only `<Stream>` changes.

Payoff: reloads in tens of milliseconds instead of ~0.5 s, no native npm dependencies, Intel Macs and Android
phones supported. Cost: about 1.5–2 weeks up front plus a day per Xcode release.

**Recommendation.** Ship Phase 1 on the hub; story changes already never reconnect, which was the core
requirement. Start Phase 3's Android half only if Phase 1 surfaces real pain, since it is cheap and proves the
`StreamSource` seam; the iOS helper is where the lasting maintenance cost sits.
