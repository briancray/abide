// 38.324 — WHETHER THE WORK RUNNING IS `abide dev`'s, fixed when it was made as `build()` is: a
// browser's bundle has it written in (`clientBundle`'s define); a server has it from the
// environment `abide dev` starts its worker with, which a thread it starts inherits. Nothing a
// built app runs is either.
//
// A FUNCTION for `build()`'s reason: a module's top level may run before the app is entered.

/** Whether this work is `abide dev`'s — its server, its pages, and its Mac window's. */
export function isDev(): boolean {
    return process.env.ABIDE_DEV === '1'
}
