#!/bin/sh
# This app is not a workspace member. It resolves NitroUI and React through the controls
# package's node_modules (run `bun install` at the repo root first) and needs this one link
# so `import 'storybook-nitroui-controls'` and native module discovery find the package.
set -e
cd "$(dirname "$0")"
mkdir -p node_modules
ln -sfn ../.. node_modules/storybook-nitroui-controls
