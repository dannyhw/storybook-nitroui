// Dev-only entry: the storybook-nitroui server bundles this file instead of src/index.tsx, so
// Storybook never enters the app's own (release) bundle.
import { registerApp } from 'nitro-ui-renderer'
import { Storybook } from 'storybook-nitroui/device'

registerApp(Storybook)
