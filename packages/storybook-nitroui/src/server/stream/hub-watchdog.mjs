// Preloaded into the device hub (`node --import`): stops the hub when the `storybook dev` that
// started it is gone, even if that process was killed and could not stop it itself.
const parent = Number(process.env.STORYBOOK_NITROUI_PARENT_PID)

if (Number.isInteger(parent) && parent > 0) {
  setInterval(() => {
    try {
      process.kill(parent, 0)
    } catch {
      // SIGTERM, so the hub stops its capture sessions as on a normal shutdown.
      process.kill(process.pid, 'SIGTERM')
    }
  }, 2000).unref()
}
