// WHAT A TOOLCHAIN WRITES INTO THE APP'S SOURCE when the author runs it there: cargo or
// rust-analyzer beside the crate's `lib/Cargo.toml` (38.302), and `swift build` or Xcode beside the
// Mac build's `macos/lib/Package.swift`. abide builds both elsewhere, under the build directory, so
// no build reads these: no walk descends them, no source hash reads them and no save in them
// recompiles. Paths below the root, spelled out because a leaf imports nothing.

/** The directories below the root a toolchain writes its output to. */
export const TOOLCHAIN_OUTPUTS: readonly string[] = [
    'lib/target',
    'macos/lib/.build',
    'macos/lib/.swiftpm',
]
