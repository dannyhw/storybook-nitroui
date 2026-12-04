---
"storybook-nitroui": minor
---

`init` now installs the packages itself, at the versions this release is built for, with the package manager of the app's lockfile (Bun, npm, pnpm or Yarn). `--skip-install` prints the command instead. It also adds `storybook-static` and `*storybook.log` to `.gitignore`. The documented setup is now `bunx storybook-nitroui@latest init`, so it works before anything is installed.

Docgen no longer needs the app to alias `typescript` to TypeScript 6. When the app's `typescript` has no API (TypeScript 7.0), docgen uses the TypeScript 6 that `storybook-nitroui` now depends on, so the app keeps `typescript@7` and `tsc`. Apps set up with the alias can switch back to `"typescript": "7.0.2"` and drop `@typescript/native`.
