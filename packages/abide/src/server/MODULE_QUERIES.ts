// WHAT AN IMPORT OF A `.abide` OR AN RPC FILE ASKS FOR, spelled on the specifier: bun hands a
// plugin no import attributes, so the compiler writes the face it wants where the plugin can read it
// (`abideModules`). A `.abide` named with none is the face a module abide did not compile gets.

/** The module the file compiles to, as a compiled module imports it. 32.17. */
export const COMPONENT_QUERY = '?component'

/** The file's scoped stylesheet, which its browser module imports. 34.4. */
export const STYLE_QUERY = '?style'

/**
 * The file's text, after its own path. 34.21. A SUFFIX WITH AN EXTENSION rather than a query: bun's
 * runtime asks no plugin's `onResolve` of a specifier whose last segment has no extension, and
 * `./Dockerfile?text` has none — bun loaded the file as JavaScript. The bundler asks either way.
 */
export const TEXT_SUFFIX = '.abide-text'

/**
 * The file's browser module, asked for outside a browser bundle — a component's hydration tested
 * under a DOM in `bun test`. Its own `.abide` imports are browser modules too.
 */
export const CLIENT_QUERY = '?client'

/**
 * The file's server module, whoever asks — a browser module outside a bundle binding its private
 * handlers (38.121), where `?component` would answer it with itself.
 */
export const SERVER_QUERY = '?server'

/**
 * What an rpc file is imported as: its own path with this after it, so the plugin can serve it
 * between the calls that file its hooks (37.1) and a browser its wrapper (16.74). A stack frame names
 * the file without it (38.97).
 */
export const RPC_FILE_SUFFIX = '.abide-rpc'
/** A path that is an rpc file's face. */
export const RPC_FILE_FACE = new RegExp(`${RegExp.escape(RPC_FILE_SUFFIX)}$`)

/**
 * 23.39 — what the other build's rpc file is imported as from a build directory: the stand-in
 * reaching that build, at a path of its own, so a process serving both builds holds the file and its
 * stand-in as two modules (42.24). An extension, for `TEXT_SUFFIX`'s reason.
 */
export const ELSEWHERE_SUFFIX = '.abide-elsewhere'
/** A path that is an rpc file's stand-in. */
export const ELSEWHERE_FACE = new RegExp(`${RegExp.escape(ELSEWHERE_SUFFIX)}$`)
