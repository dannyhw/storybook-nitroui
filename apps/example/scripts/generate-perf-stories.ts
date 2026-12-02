// Generates story files for the performance measurement in docs/perf.md.
// Usage: bun scripts/generate-perf-stories.ts [count=500]
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const count = Number(process.argv[2] ?? 500)
const directory = join(import.meta.dir, '..', 'perf')
await rm(directory, { recursive: true, force: true })
await mkdir(directory, { recursive: true })

for (let i = 0; i < count; i++) {
  const id = String(i).padStart(3, '0')
  const group = String(Math.floor(i / 25)).padStart(2, '0')
  // Each file does a little work at evaluation time, like a story file importing a component, and
  // counts its evaluation so the device can report how many story files actually ran.
  const code = `import { Text, View } from 'nitro-ui-renderer'
import type { Meta, StoryObj } from 'storybook-nitroui'

const g = globalThis as { __SB_PERF_EVALUATED__?: number }
g.__SB_PERF_EVALUATED__ = (g.__SB_PERF_EVALUATED__ ?? 0) + 1

const palette = Array.from({ length: 64 }, (_, n) => \`hsl(\${(n * 37 + ${i}) % 360}, 70%, 50%)\`)

function Tile${id}({ label, count, color }: { label: string; count: number; color: string }) {
  return (
    <View layout={{ padding: 16 }} style={{ background: color, cornerRadius: 12 }}>
      <Text color="white" fontWeight="semibold">{\`\${label} · \${count}\`}</Text>
    </View>
  )
}

const meta = {
  title: 'Perf/Group ${group}/Tile ${id}',
  render: (args) => <Tile${id} {...args} />,
  args: { label: 'Tile ${id}', count: ${i}, color: palette[${i} % palette.length]! },
  argTypes: { color: { control: 'color' }, count: { control: { type: 'range', min: 0, max: 1000 } } },
} satisfies Meta<{ label: string; count: number; color: string }>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Empty: Story = { args: { count: 0 } }
`
  await writeFile(join(directory, `Tile${id}.stories.tsx`), code)
}
console.log(`Generated ${count} story files (${count * 2} stories) in ${directory}`)
