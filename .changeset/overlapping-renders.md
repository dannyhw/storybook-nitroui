---
'storybook-nitroui': patch
---

Overlapping render requests for one device no longer fail with HTTP 500. Each device renders one request at a time, and a request's timeout now counts only its own render, not the time it waited behind others. Requests that arrive while the device renders are applied together and rendered once, as web Storybook does with arg changes made during a render: each answers with that render, `coalesced` says how many requests it applied, and `rejected` lists only that request's own args and globals. A request that selects another story supersedes one still waiting, which answers 409 without being applied. Screenshots and test runs hold the device from their render to their capture. A device that disconnects during a call answers 503, and one that doesn't answer in time 504, instead of 500. This covers the HTTP API, the MCP tools and `storybook tools nitroui`.
