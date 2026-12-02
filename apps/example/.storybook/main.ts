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
      lazyStories: process.env.SB_EAGER !== '1',
    },
  },
}

export default config
