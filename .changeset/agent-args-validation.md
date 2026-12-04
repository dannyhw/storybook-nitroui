---
'storybook-nitroui': patch
---

Check args and globals from agents and the HTTP API on the device, with the rules core applies to args and
globals from a URL but without coercing types. Unknown names, actions, values outside an arg's options, a
toolbar's items or the environment globals' values, invalid locales, and values that don't fit an arg's
declared type are left out and listed in the render result's new `rejected` field, which fails the call (MCP
`isError`, exit 1 from `storybook tools nitroui`); the rest is applied. Union types and types inferred from an
initial value are not checked, so valid values are never rejected. `null` unsets an arg and resets a global.
`warnings` stay informational. `nitroui-get-state` also returns the argTypes and globalTypes in a compact form
and warns about saved globals the device ignores, and the `nitroui-set-globals` description names the real
globals. An invalid `colorScheme`, `layoutDirection`, `contentSizeCategory` or `locale` that was already saved
no longer breaks every story.
