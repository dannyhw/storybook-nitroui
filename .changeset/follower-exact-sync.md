---
'storybook-nitroui': patch
---

Followers in the web preview now end up with exactly the lead's story, args and globals: an arg or global the lead doesn't have is unset on the follower instead of being kept, and a follower's own edited args for a story no longer come back when the manager selects that story. Args and globals that an agent sets on the lead (`storybook tools`, MCP or the HTTP API) now reach the followers too, as Controls edits do. A call that names a follower still changes only that follower. A follower that can't match the lead is logged once in the Storybook terminal instead of being re-rendered on every edit. An agent's call with no device now goes to the lead of the open web preview, so its change shows in the manager; with no preview open it still goes to the most recently connected device.
