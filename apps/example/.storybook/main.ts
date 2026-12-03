import type { StorybookConfig } from 'storybook-nitroui'

// SB_PERF=1 adds the 500 generated stories from `bun run perf:generate` (docs/perf.md).
const perf = process.env.SB_PERF === '1'

const config: StorybookConfig & { stories: string[] } = {
  stories: ['../src/**/*.stories.tsx', ...(perf ? ['../perf/**/*.stories.tsx'] : [])],
  // Docs and component manifests over MCP at /mcp; the device tools are at /storybook-nitroui/mcp.
  addons: ['@storybook/addon-mcp'],
  framework: {
    name: 'storybook-nitroui',
    options: {
      initialStoryId: process.env.SB_INITIAL_STORY,
      // Optional: `nitro-storybook ios|android` picks free ports and the host for each device, and
      // its --host / --device-port flags override this.
      // devServer: { host: 'lan', port: 8082 },
      lazyStories: process.env.SB_EAGER !== '1',
    },
  },
}

export default config
