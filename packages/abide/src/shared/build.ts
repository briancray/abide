// 38.276 — WHICH BUILD THE WORK RUNNING WAS MADE FOR, fixed when the build was made and never read
// off a request: the native one's server and window, or the web one's server and browsers. A
// browser's bundle has it written in (`clientBundle`'s define); a server has it from the
// compilation it entered (`enterApp`), in the environment, where a thread it starts reads it too.
//
// A FUNCTION, as `isServer` and `isNative` are: a module may be evaluated before the app it is
// part of is entered, so a value read at its top level would be read too soon.

import type { Build } from './BUILDS.ts'

/** The build this work was made for: `'native'` or `'web'`. */
export function build(): Build {
    return process.env.ABIDE_BUILD === 'native' ? 'native' : 'web'
}
