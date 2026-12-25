// 38.274 — WHICH BUILD THE WORK RUNNING WAS MADE FOR, fixed when the build was made and never read
// off a request: the web one's server and browsers, or a native app's — the Mac, Linux or Windows one's — server and window. A
// browser's bundle has it written in (`clientBundle`'s define); a server has it from the
// compilation it entered (`enterApp`), in the environment, where a thread it starts reads it too.
//
// 42.24 — AND ON A SERVER, FROM THE APP ANSWERING FIRST: two builds booted in one process share one
// environment, which names the build entered last, so a scope an `App` opened reads that app's own
// (`BUILD`, which `installServer` fills).
//
// A FUNCTION, as `isServer` and `isNative` are: a module may be evaluated before the app it is
// part of is entered, so a value read at its top level would be read too soon.

import type { Build } from './BUILDS.ts'

/** The build of the app answering the scope current, or `undefined` outside every app's. */
export const BUILD: { current: () => Build | undefined } = {
    current: () => undefined,
}

/** The build this work was made for: `'macos'`, `'linux'`, `'windows'` or `'web'`. */
export function build(): Build {
    // Each spelled rather than read off `BUILDS`, whose module every browser bundle would then carry.
    const made = BUILD.current() ?? process.env.ABIDE_BUILD
    return made === 'macos' || made === 'linux' || made === 'windows'
        ? made
        : 'web'
}
