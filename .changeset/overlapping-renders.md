---
'storybook-nitroui': patch
---

Overlapping render requests for one device no longer fail with HTTP 500. The server sends a device one render at a time, in the order the requests arrive, and a request's timeout starts with its own render instead of while it waits behind others. Each request still renders on its own and gets its own result. Screenshots and test stories hold the device from their render to their capture, and the `adb` and `simctl` calls behind them now time out. A device that disconnects during a call answers 503, and one that doesn't answer in time 504, instead of 500. This covers the HTTP API, the MCP tools and `storybook tools nitroui`.
