// The builder's virtual modules, resolved by the Storybook server's bundler. It prepends an import of this
// file to the Storybook entry, so a standalone app build, which has no such plugin, never sees them.
/// <reference path="./virtual.d.ts" />
// First: the generated modules import the project's preview files and Storybook core, which need the shims.
import { provideGeneratedModules } from './generated'
import { docgenArgTypes } from 'virtual:storybook-nitroui/argtypes'
import { config } from 'virtual:storybook-nitroui/config'
import { importers } from 'virtual:storybook-nitroui/importers'
import { storyIndex } from 'virtual:storybook-nitroui/index'
import { projectAnnotations } from 'virtual:storybook-nitroui/project-annotations'

provideGeneratedModules({ storyIndex, importers, docgenArgTypes, projectAnnotations, config })
