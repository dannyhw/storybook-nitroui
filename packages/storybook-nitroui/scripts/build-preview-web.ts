// Writes dist/preview-web.js, the web preview page's script the published package serves
// (`src/server/preview-web.ts`). `prepack` runs it.
import { mkdirSync, writeFileSync } from 'node:fs'
import { buildPreviewWeb } from '../src/server/preview-web.ts'

const code = await buildPreviewWeb()
mkdirSync(new URL('../dist', import.meta.url), { recursive: true })
writeFileSync(new URL('../dist/preview-web.js', import.meta.url), code)
console.log(`dist/preview-web.js: ${(code.length / 1024).toFixed(0)} KB`)
