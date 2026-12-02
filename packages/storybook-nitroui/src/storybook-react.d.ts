// @storybook/react ships no declarations for its Node preset entry.
declare module '@storybook/react/preset' {
  export const experimental_docgenProvider: unknown
  export const experimental_manifests: unknown
  export const experimental_enrichCsf: unknown
  export const experimental_storyDocsProvider: unknown
  export const isDocgenProviderEnabled: unknown
  export const internal_getArgTypesData: unknown
  export const features: unknown
}
