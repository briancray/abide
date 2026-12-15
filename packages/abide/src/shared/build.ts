// 38.274 — WHICH BUILD THE WORK RUNNING WAS MADE FOR, fixed when the build was made and never read
// off a request: the Mac app's server and window, or the web one's server and browsers. A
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

/** The build this work was made for: `'macos'` or `'web'`. */
export function build(): Build {
    return (BUILD.current() ?? process.env.ABIDE_BUILD) === 'macos'
        ? 'macos'
        : 'web'
}
