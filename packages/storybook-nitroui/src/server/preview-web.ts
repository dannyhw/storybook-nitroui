/**
 * The web preview page's script (`src/preview-web`, React and `@expo/hub-client`). The published
 * package ships it prebuilt (`dist/preview-web.js`, from `bun run build:preview-web` at `prepack`)
 * and leaves the source out; in this repository it is bundled from source on the first request, so
 * edits show after a reload of `storybook dev`.
 */
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const source = fileURLToPath(new URL('../preview-web/main.tsx', import.meta.url).href)
const prebuilt = fileURLToPath(new URL('../../dist/preview-web.js', import.meta.url).href)

let script: Promise<string> | undefined

export function previewWebScript(): Promise<string> {
  script ??= (existsSync(source) ? buildPreviewWeb() : readFile(prebuilt, 'utf8')).catch((error: unknown) => {
    script = undefined
    throw error
  })
  return script
}

/** Bundles the page for the browser, minified, in one file. */
export async function buildPreviewWeb(): Promise<string> {
  const { rolldown } = await import('rolldown')
  const build = await rolldown({
    input: source,
    platform: 'browser',
    transform: { define: { 'process.env.NODE_ENV': '"production"' } },
    // hub-client's optional three.js device models are never imported by the screen components.
    external: [/^three($|\/)/, 'three-mesh-bvh'],
  })
  try {
    const { output } = await build.generate({ format: 'esm', minify: true, codeSplitting: false })
    return output[0].code
  } finally {
    await build.close()
  }
}
