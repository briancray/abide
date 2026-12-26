/** 16.115, 16.116 — the faces a value answers its writes over the wire by, keyed by their verb. */
export const FACES = Symbol('abide.faces')

/** 16.115 — on the `PATCH` face of a value's owner write: the `GET` whose value a JSON Patch sent to it patches. */
export const PATCHES = Symbol('abide.patches')
