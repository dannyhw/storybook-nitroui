---
'storybook-nitroui': patch
---

Overlapping render requests for one device no longer fail with HTTP 500. The server renders a device's requests one at a time, and a request's timeout starts with its own render, not while it waits behind others. Each request is applied as it would be in order, or not at all:

- Requests that arrive while the device renders are applied together and rendered once where that matches applying them in order, as web Storybook does with arg changes made during a render. Each answers with that render: `coalesced` says how many requests it applied, and `rejected` lists only the values that request sent. Where a rejected value replaced an earlier one, the earlier one is rendered next.
- A request that selects another story supersedes one still waiting. The waiting one answers 409 with `reason: "superseded"` and nothing in it is applied, except a request that only sets globals, which is applied with the newer one.

Screenshots and test stories hold the device from their render to their capture, and the `adb` and `simctl` calls behind them now time out. A device that disconnects during a call answers 503, and one that doesn't answer in time 504, instead of 500. This covers the HTTP API, the MCP tools and `storybook tools nitroui`.
