import { useEffect } from 'react'
import type { Meta, StoryObj } from 'storybook-nitroui'
import { Badge } from './Badge'

/**
 * Deliberately failing stories that show what `storybook-nitroui test` reports. They are tagged
 * `!test` so a default run stays green; run them with `storybook-nitroui test --tags failing-demo`.
 */
const meta = {
  title: 'Examples/Test runner',
  component: Badge,
  args: { text: 'Fine', color: '#007aff' },
  tags: ['!test', 'failing-demo'],
} satisfies Meta<typeof Badge>

export default meta
type Story = StoryObj<typeof meta>

/** Renders: a passing test. */
export const Renders: Story = {}

function Throws(): never {
  throw new Error('Badge text is required (thrown while rendering)')
}

/** Throws while rendering: the render error fails the test. */
export const ThrowsOnRender: Story = {
  render: () => <Throws />,
}

function ThrowsLater(props: { text: string }) {
  useEffect(() => {
    const timer = setTimeout(() => {
      throw new Error('Thrown from a timer after mount')
    }, 0)
    return () => clearTimeout(timer)
  }, [])
  return <Badge text={props.text} color="#ff9500" />
}

/** Renders, then throws from a timer: the uncaught error fails the test. */
export const UncaughtAfterMount: Story = {
  args: { text: 'Looks fine' },
  render: (args) => <ThrowsLater text={args.text} />,
}
