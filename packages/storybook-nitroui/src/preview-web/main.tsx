/** Entry of the web preview page (`iframe.html`); bundled on request by `server/preview-web.ts`. */
import { createRoot } from 'react-dom/client'
import { App } from './App.tsx'
import { createBridge } from './bridge.ts'

const bridge = createBridge()
createRoot(document.getElementById('root')!).render(<App bridge={bridge} />)
