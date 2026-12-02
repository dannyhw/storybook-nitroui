/**
 * Renderer preset: the Node half of `@storybook/react` (docgen provider, component manifests,
 * CSF enrichment) without its web preview annotations or bundler aliases. NitroUI components are
 * React + TypeScript, so React's docgen works unchanged.
 */
export {
  experimental_docgenProvider,
  experimental_manifests,
  experimental_enrichCsf,
  experimental_storyDocsProvider,
  isDocgenProviderEnabled,
  internal_getArgTypesData,
  features,
} from '@storybook/react/preset'
