// THE APP'S RUST CRATE. It sits in the root's `lib`, which every build carries (38.302), and the
// library its bridge compiles to is embedded in every executable under one name (38.306).

/** The directory below the root whose `Cargo.toml` declares the app's crate. 38.302. */
export const RUST_CRATE_DIRECTORY = 'lib'

/** The name the bridge library is staged and embedded under, and found again by. 38.306. */
export const RUST_LIBRARY_NAME = 'abide-rust'

/** The file the bridge library is staged and embedded as. 38.306. */
export const RUST_LIBRARY_FILE = `${RUST_LIBRARY_NAME}.library`
