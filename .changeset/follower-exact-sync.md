---
'storybook-nitroui': patch
---

Followers in the web preview now end up with exactly the lead's story, args and globals: an arg or global the lead doesn't have is unset on the follower instead of being kept. Args and globals that an agent sets on the lead (`storybook tools`, MCP or the HTTP API) now reach the followers too, as Controls edits do. A call that names a follower still changes only that follower.
