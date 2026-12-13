// The builder's virtual modules and the runtime's globals. They stay out of the published declarations.
/// <reference path="./virtual.d.ts" />
import './shims'
import { Channel } from 'storybook/internal/channels'
import { STORY_RENDERED } from 'storybook/internal/core-events'
import { addons, composeConfigs } from 'storybook/internal/preview-api'
import type { Args, Globals, ModuleExports, ProjectAnnotations, StoryId, StoryIndex, StrictArgTypes } from 'storybook/internal/types'
import { docgenArgTypes } from 'virtual:storybook-nitroui/argtypes'
import { config } from 'virtual:storybook-nitroui/config'
import { importers } from 'virtual:storybook-nitroui/importers'
import { storyIndex } from 'virtual:storybook-nitroui/index'
import { startOpenServices } from 'virtual:storybook-nitroui/open-services'
import { projectAnnotations } from 'virtual:storybook-nitroui/project-annotations'
import type { NitroRenderer } from '../renderer/types'
import { ManagerStore } from './ManagerStore'
import { MemorySelectionStore } from './MemorySelectionStore'
import { NitroView } from './NitroView'
import { createPreview, type PreviewNitro } from './PreviewNitro'
import { startRemote } from '../remote/device'
import { deviceAnnotations } from './ui/preview/annotations'

const startedAt = performance.now()

export type StorybookRuntime = {
  /** In-process channel shared by the preview and the manager. Events pass by reference, unserialised. */
  channel: Channel
  preview: PreviewNitro
  manager: ManagerStore
  view: NitroView
  /** Story files evaluated so far (each at most once), to verify lazy loading. */
  loadedStoryFiles: Set<string>
  /** The story selected at startup (framework option or restored session), if any. */
  initialStoryId: StoryId | undefined
}

/** State to restore at startup: the story, its args (a delta from its initial args) and the user globals. */
export type InitialSelection = { storyId: StoryId; args?: Args; globals?: Globals }

let restoreSelection: ((index: StoryIndex) => InitialSelection | undefined) | undefined

/**
 * Restores a previous session. Call it before the first `getStorybook()`; it runs synchronously while
 * the runtime is created. The framework option `initialStoryId` wins over the restored story.
 */
export function setInitialSelection(restore: (index: StoryIndex) => InitialSelection | undefined) {
  restoreSelection = restore
}

function createImportFn(map: Record<string, () => unknown>, loaded: Set<string>) {
  return async (path: string) => {
    const load = map[path]
    if (load === undefined) throw new Error(`storybook-nitroui: no story file ${path} in the index`)
    loaded.add(path)
    return load() as ModuleExports
  }
}

function composeProjectAnnotations(modules: ModuleExports[]) {
  // Device defaults (control matchers, built-in globals, actions, the environment decorator) come
  // first, so the project overrides them and the decorator wraps every project decorator.
  return composeConfigs<NitroRenderer>([deviceAnnotations, ...modules]) as ProjectAnnotations<NitroRenderer>
}

function createRuntime(): StorybookRuntime {
  // prepareStory reads FEATURES (e.g. docgenServer, which skips the docgen enhancers on device).
  globalThis.FEATURES = { ...globalThis.FEATURES, ...config.features }
  const channel = new Channel({})
  addons.setChannel(channel)
  const loadedStoryFiles = new Set<string>()
  const view = new NitroView()
  const manager = new ManagerStore(channel, storyIndex, docgenArgTypes)
  const restored = restoreSelection?.(storyIndex)
  const initialStoryId = config.initialStoryId ?? restored?.storyId
  const selectionStore = new MemorySelectionStore(initialStoryId === undefined ? undefined : {
    storyId: initialStoryId,
    args: initialStoryId === restored?.storyId ? restored.args : undefined,
    globals: restored?.globals,
  })
  let annotations = composeProjectAnnotations(projectAnnotations)
  const preview = createPreview({
    index: storyIndex,
    importFn: createImportFn(importers, loadedStoryFiles),
    getProjectAnnotations: () => annotations,
    selectionStore,
    view,
  })
  // An error that escaped the story's own error boundary is still the error of the story that threw it,
  // which during a story switch (its teardown unmounts it) is no longer the current selection.
  view.root.onError = (error, id) => {
    const storyId = id ?? (preview as unknown as { currentSelection?: { storyId: string } }).currentSelection?.storyId ?? manager.get().storyId ?? ''
    preview.renderException(storyId, error instanceof Error ? error : new Error(String(error)))
  }

  const total = new Set(Object.values(storyIndex.entries).map((entry) => entry.importPath)).size
  channel.once(STORY_RENDERED, (storyId: string) => {
    const evaluated = (globalThis as { __SB_PERF_EVALUATED__?: number }).__SB_PERF_EVALUATED__
    const now = performance.now()
    console.log(
      `[storybook-nitroui] first story ${storyId} rendered at ${now.toFixed(1)} ms of JS time ` +
      `(${(now - startedAt).toFixed(1)} ms after the Storybook runtime loaded); ` +
      `${loadedStoryFiles.size}/${total} story files loaded` + (evaluated === undefined ? '' : `, ${evaluated} evaluated`),
    )
  })

  let currentIndex = storyIndex
  globalThis.__STORYBOOK_NITROUI_HOT__ = (name, exports) => {
    if (name === 'importers') {
      loadedStoryFiles.clear()
      preview.onStoriesChanged({ importFn: createImportFn(exports.importers as typeof importers, loadedStoryFiles) })
    } else if (name === 'index') {
      const index = exports.storyIndex as StoryIndex
      // The first stories after an empty index open like a cold start (core's `*`, the first story).
      // Core would otherwise keep the deleted story selected and show its "after HMR" error, while the
      // empty canvas promised the new story. A story removed from a non-empty index keeps core's error.
      const selected = selectionStore.selection?.storyId
      if (Object.keys(currentIndex.entries).length === 0 && selected !== undefined && index.entries[selected] === undefined) {
        selectionStore.selection = undefined
        selectionStore.selectionSpecifier = { storySpecifier: '*', viewMode: 'story' }
      }
      currentIndex = index
      manager.replaceGenerated({ index })
      void preview.setStoryIndex(index)
    } else if (name === 'argtypes') {
      manager.replaceGenerated({ docgenArgTypes: exports.docgenArgTypes as Record<string, StrictArgTypes> })
    } else if (name === 'project-annotations') {
      annotations = composeProjectAnnotations(exports.projectAnnotations as ModuleExports[])
      void preview.onGetProjectAnnotationsChanged({ getProjectAnnotations: () => annotations })
    }
  }

  const runtime = { channel, preview, manager, view, loadedStoryFiles, initialStoryId }
  // Connects to the relay of `storybook dev`; idle until the web manager, MCP or a test run attaches.
  startRemote(runtime, config.remote)
  // `openServices`: also a headless runtime of `storybook dev` (storybook tools runtime ...).
  if (startOpenServices !== undefined && config.remote !== undefined && config.openServices !== undefined) {
    try {
      startOpenServices(runtime, { port: config.remote.port, token: config.openServices.token })
    } catch (error) {
      // Optional: Storybook keeps working without it.
      console.warn(`[storybook-nitroui] open services did not start: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  return runtime
}

/** The Storybook runtime, created on first use (one per JS runtime). */
export function getStorybook(): StorybookRuntime {
  globalThis.__STORYBOOK_NITROUI__ ??= createRuntime()
  return globalThis.__STORYBOOK_NITROUI__
}

