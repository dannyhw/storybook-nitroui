# Changesets

Every pull request that changes a published package adds a changeset:

```sh
bunx changeset
```

Pick the packages, the bump (`patch` for fixes, `minor` for features; the packages are still 0.x) and write
one or two lines for the changelog. The three packages share one version, so bumping any of them bumps all.

When changesets reach `main`, the release workflow opens a "Version packages" pull request with the new
versions and changelogs. Merging it publishes to npm.
