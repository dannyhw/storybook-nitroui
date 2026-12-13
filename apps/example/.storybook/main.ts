import type { StorybookConfig } from 'storybook-nitroui'

// main.ts runs in Node, but the app's tsconfig types `process.env` for the NitroUI bundle (a string).
const env = process.env as unknown as Record<string, string | undefined>

// SB_PERF=1 adds the 500 generated stories from `bun run perf:generate` (docs/perf.md).
const perf = env.SB_PERF === '1'

const config: StorybookConfig = {
  stories: ['../src/**/*.stories.tsx', ...(perf ? ['../perf/**/*.stories.tsx'] : [])],
  // Docs and component manifests over MCP at /mcp; the device tools are at /storybook-nitroui/mcp.
  addons: ['@storybook/addon-mcp'],
  framework: {
    name: 'storybook-nitroui',
    options: {
      initialStoryId: env.SB_INITIAL_STORY,
      // Optional: `nitro-storybook ios|android` picks free ports and the host for each device, and
      // its --host / --device-port flags override this.
      // devServer: { host: 'lan', port: 8082 },
      lazyStories: env.SB_EAGER !== '1',
      // SB_LIVE_VIDEO=0 shows the screenshot fallback instead of live device video in the web preview.
      liveVideo: env.SB_LIVE_VIDEO !== '0',
      // The device is also a headless runtime of `storybook dev`: `storybook tools runtime list|render|...`.
      openServices: true,
    },
  },
}

export default config
