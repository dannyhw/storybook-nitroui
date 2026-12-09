// TODO: NitroUI 0.4's `List` warns in dev builds when binding a row takes longer than a 120 Hz frame
// (8.3 ms), once per row type, and the warning shows as the dev "1 Warning" toast over the manager.
// The first bind of each row type is cold (the list's first cell, and Hermes compiling that type's row
// components on first call): on an iPhone 17 simulator the story tree's first row took 6 to 7.5 ms
// when idle and 8.4 to 11.6 ms during app launch, while every later row took 0.6 to 2.2 ms. On an
// Android emulator the first root, branch, story and search result rows each took 14 to 18 ms, and
// later rows 1 to 4 ms. Because NitroUI warns only once per type, a cold bind also hides any later,
// real slow bind of its type.
//
// This keeps those warnings out of the toast: the warning that follows the first bind of each row type
// in the manager's own story tree, after each time the list connects, is logged with `console.info` instead. Story lists, later binds and
// every other warning are untouched. Remove it once NitroUI skips cold binds or makes the check configurable.

const LIST_BIND_WARNING = '[List] Binding row type '

let armed = false
let installed = false

/** Call while rendering the first row of a type in the story tree, inside the bind NitroUI times. */
export function expectColdListBind() {
  install()
  armed = true
  // The warning comes synchronously after the bind, in the same native callback.
  queueMicrotask(() => {
    armed = false
  })
}

function install() {
  if (installed) return
  installed = true
  const warn = console.warn
  console.warn = (...data: unknown[]) => {
    if (armed && typeof data[0] === 'string' && data[0].startsWith(LIST_BIND_WARNING)) {
      armed = false
      console.info('[storybook-nitroui] cold first bind of the story tree, not a slow row:', ...data)
      return
    }
    warn(...data)
  }
}
