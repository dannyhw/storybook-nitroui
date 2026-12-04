---
'storybook-nitroui': patch
---

Check args and globals from agents and the HTTP API on the device, as core checks args and globals from a URL
(`mapArgsToTypes`, `validateOptions`, the allowed global names) but without coercing types. Unknown names,
actions and values outside the argTypes, a toolbar's items or the environment globals' values are left out
and listed in the render result's new `rejected` field, which fails the call (MCP `isError`, exit 1 from
`storybook tools nitroui`); the rest is applied. `warnings` stay informational. `nitroui-get-state` also
returns the argTypes and globalTypes in a compact form, and the `nitroui-set-globals` description names the
real globals. An invalid `colorScheme`, `layoutDirection` or `contentSizeCategory` that was already saved no
longer breaks every story with a native enum error.
