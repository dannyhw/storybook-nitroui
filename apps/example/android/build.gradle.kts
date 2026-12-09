plugins {
  id("com.android.application") version "8.13.2" apply false
  id("com.android.library") version "8.13.2" apply false
  id("org.jetbrains.kotlin.android") version "2.2.0" apply false
}

// storybook-nitroui: NitroUI's bundle task doesn't track the environment, and the app and the Storybook
// app (the `storybook` build type) share its release bundle. With the flag as an input, switching between
// them bundles again instead of reusing the other app's JavaScript.
project(":runtime") {
  tasks.matching { it.name.startsWith("bundle") && it.name.endsWith("JavaScript") }.configureEach {
    inputs.property("storybookNitrouiStandalone", providers.environmentVariable("STORYBOOK_NITROUI_STANDALONE").orElse(""))
  }
}
