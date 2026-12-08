/**
 * The storybook-nitroui section `init` writes to AGENTS.md, so coding agents learn how stories run
 * on a device. It mirrors core's `storybook init` (`src/cli/agentInstructions.ts`): a section between
 * markers that a later run replaces, appended to AGENTS.md, and to a CLAUDE.md that doesn't import
 * AGENTS.md. Core's own section points agents to its skills (`npx storybook skills`), which are
 * written for web renderers, and core has no way for a framework to change them, so this says what
 * differs here.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const BEGIN = '<!-- BEGIN:storybook-nitroui -->'
const END = '<!-- END:storybook-nitroui -->'
const HEADING = '## Storybook (storybook-nitroui)'
// A copy of the section whose markers were removed to keep edits, as core's `NAMES_A_STORYBOOK_SKILL`
// detects an unmarked copy of its own section: init then leaves the file alone.
const HAS_UNMARKED_SECTION = /^## Storybook \(storybook-nitroui\)|\/storybook-nitroui\/mcp\b/m
const SECTION = new RegExp(`^${BEGIN}[ \\t]*\\r?\\n(?:(?!^${BEGIN})[\\s\\S])*?^${END}[ \\t]*(?:\\r?\\n)?`, 'm')

// Core's list: Claude Code reads CLAUDE.md, not AGENTS.md, unless the file imports it with `@AGENTS.md`.
const CLAUDE_FILES = [
  { file: 'CLAUDE.md', importsAgentsMd: /(^|\s)@(\.\/)?AGENTS\.md\b/m },
  { file: '.claude/CLAUDE.md', importsAgentsMd: /(^|\s)@\.\.\/AGENTS\.md\b/m },
  { file: 'CLAUDE.local.md', importsAgentsMd: /(^|\s)@(\.\/)?AGENTS\.md\b/m },
]

/** How the project runs a package's bin: `bunx`, `npx`, `pnpm exec` or `yarn exec`. */
export function packageRunner(packageManager: string) {
  return packageManager === 'npm' ? 'npx' : packageManager === 'bun' ? 'bunx' : `${packageManager} exec`
}

export function agentsSection(run: string) {
  const cli = `${run} nitro-storybook`
  return `${BEGIN}
<!-- storybook-nitroui init writes this section. Remove both markers to keep your own edits. -->
${HEADING}

Stories render natively through NitroUI on an iOS simulator, an Android emulator or a phone, not in a browser. While the web Storybook shows a device, and every preview showing it has **Device UI** off, the app hides its default Storybook UI, so a \`screen\` screenshot shows the story with only the system bars around it (the status bar, and on Android the navigation bar when it shows), and a \`canvas\` screenshot shows the story alone. A custom \`manager\` stays on screen: a \`canvas\` screenshot shows only the area of its \`StoryCanvas\`, less any parts it reserves with \`setCanvasInsets\`. \`set-device-ui --visible false\` shows the story alone (with the default manager) even with no web preview open, \`true\` shows the app's own Storybook UI, and \`null\` leaves it to the web previews again. The agent's choice overrides **Device UI** in the previews until it is set to \`null\` or a person toggles **Device UI** in a preview showing the device.

- Start: \`${cli} ios --detach --json\` (or \`android\`) prints one JSON event per line and returns after \`ready\`, which has the \`storybookUrl\` and \`mcpUrl\`. The first native build takes several minutes: give the command a 10-minute timeout or run it in the background, and if it stops mid-build, run it again to resume. \`${cli} status\` prints the Storybook URL; \`${cli} stop\` stops it.
- Drive the device with \`${run} storybook tools nitroui <tool>\` (\`list-stories\`, \`select-story --storyId <id> --args '<json>'\`, \`set-globals\`, \`get-state\`, \`screenshot\` (not on physical iPhones or iPads: use a simulator or an Android device), \`get-actions\`, \`wait-for-device\` after launching or reloading the app; \`${run} storybook tools nitroui\` lists them): it finds this project's running Storybook and exits 1 when the render or the request failed; warnings are printed but don't fail it. The same tools are on the MCP server at \`<Storybook URL>/storybook-nitroui/mcp\`, and \`GET <Storybook URL>/storybook-nitroui/api\` lists the HTTP API.
- Write stories as \`*.stories.tsx\` files in CSF, with \`Meta\` and \`StoryObj\` from \`storybook-nitroui\`. Stories and decorators render NitroUI views from \`nitro-ui-renderer\`, not DOM or React Native elements.
- There is no DOM: a story with a \`play\` function renders without running it, with a warning that its play function doesn't run on the device, and \`canvas\` queries, \`userEvent\` and MSW don't apply. Check behaviour with args, actions (\`fn()\`) and screenshots instead.
- Test with \`${cli} test\`: it renders the stories tagged \`test\` and fails on render errors; \`--screenshots\` also compares them with baselines; a story without a baseline gets one written instead of compared, so check the new baselines and commit them before relying on the comparison. Screenshots need a simulator or an Android device: pass \`--device\` when the default device (the web preview's lead, else the most recently connected one) is a physical iPhone or iPad. \`@storybook/addon-vitest\` and \`storybook tools\` tests don't apply.
- Core's \`npx storybook skills\` and its other \`storybook tools\` toolsets are written for web frameworks. Where they disagree with this section, follow this section.
${END}
`
}

/** `content` with the section added or replaced, or undefined when it is already current. */
function withSection(content: string | undefined, section: string): string | undefined {
  const crlf = content?.includes('\r\n') === true
  const text = crlf ? section.replaceAll('\n', '\r\n') : section
  if (content !== undefined && SECTION.test(content)) {
    const updated = content.replace(SECTION, () => text)
    return updated === content ? undefined : updated
  }
  if (content !== undefined && HAS_UNMARKED_SECTION.test(content)) return undefined
  const eol = crlf ? '\r\n' : '\n'
  return content?.trim() ? `${content.trimEnd()}${eol}${eol}${text}` : text
}

function read(path: string) {
  return existsSync(path) ? readFileSync(path, 'utf8') : undefined
}

/**
 * Adds or refreshes the section in AGENTS.md, and in a CLAUDE.md that doesn't import AGENTS.md.
 * Returns the files it changed.
 */
export function updateAgentInstructions(root: string, packageManager: string): { file: string; change: 'added' | 'updated' }[] {
  const section = agentsSection(packageRunner(packageManager))
  const files: Record<string, string> = {}
  const existing = new Map<string, string>()
  const load = (file: string) => {
    const content = read(join(root, file))
    if (content !== undefined) existing.set(file, content)
    return content
  }

  const agents = withSection(load('AGENTS.md'), section)
  if (agents !== undefined) files['AGENTS.md'] = agents

  // As core: refresh the section in the CLAUDE files that have it; else add it to the first CLAUDE
  // file when none of them imports AGENTS.md. Without a CLAUDE file, AGENTS.md is enough.
  const claude = CLAUDE_FILES.flatMap(({ file, importsAgentsMd }) => {
    const content = load(file)
    return content === undefined ? [] : [{ file, content, importsAgentsMd, hasSection: SECTION.test(content) }]
  })
  const withMarkers = claude.filter(({ hasSection }) => hasSection)
  for (const { file, content } of withMarkers) {
    const updated = withSection(content, section)
    if (updated !== undefined) files[file] = updated
  }
  const [first] = claude
  if (first !== undefined && withMarkers.length === 0 && !claude.some(({ content, importsAgentsMd }) => importsAgentsMd.test(content) || HAS_UNMARKED_SECTION.test(content))) {
    const added = withSection(first.content, section)
    if (added !== undefined) files[first.file] = added
  }

  return Object.entries(files).map(([file, content]) => {
    writeFileSync(join(root, file), content)
    const before = existing.get(file)
    return { file, change: before !== undefined && SECTION.test(before) ? 'updated' as const : 'added' as const }
  })
}
