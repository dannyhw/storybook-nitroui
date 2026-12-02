#!/bin/sh
# The example shares the package's node_modules (installed by the repo's bun workspace), so the app and the
# package resolve one copy of nitro-ui-renderer. The package links itself in under its own name.
set -e
cd "$(dirname "$0")/.."
ln -sfn ../node_modules node_modules
ln -sfn .. ../node_modules/storybook-nitroui-containers
