// 11.90 — WHAT A MODULE'S `reactive` OPENS AT IS ONE OBJECT, AND EVERY REQUEST OPENS AT IT: the
// instances `scoped.ts` files are built from the same argument, so a patch, which mutates in place
// (5.7), wrote one request's change into what the next one opened at. The object is remembered as
// shared where it is declared, and the first patch of a value still holding it takes a copy.
//
// COPIED AT THE PATCH rather than as each instance is built: most requests patch nothing, and a
// render reading a large opening value would pay for a copy nobody writes to. A browser files
// nothing, so nothing is ever remembered there and a patch pays one lookup.

import { isPlainData } from '../isPlainData.ts'
import { isReactive } from './isReactive.ts'
import { isThenable } from './isThenable.ts'

const SHARED = new WeakSet<object>()

/** Remembers `opening`, or what a promise of it settles to, as what more than one scope opens at. */
export function shareOpening(opening: unknown): void {
    if (opening === null || typeof opening !== 'object') return
    // 1.6 — the brand ahead of `then`: a `Reactive` is adopted, and what it holds is its own.
    if (isReactive(opening)) return
    if (isThenable(opening))
        // The value over it reports a rejection; this reaction only has nothing to remember.
        opening.then(shareOpening, () => {})
    else SHARED.add(opening)
}

/** `value` as one scope may write to it: a copy where it is what others open at, else itself. */
export function ownedOpening(value: unknown): unknown {
    return value !== null && typeof value === 'object' && SHARED.has(value)
        ? copied(value, new Map())
        : value
}

/**
 * A copy of the arrays, plain objects, `Map`s, `Set`s and `Date`s in `value`, each other object —
 * a class instance, a `Reactive`, a function — the same one. NOT `structuredClone`, which throws on
 * a function and strips a class instance of its class.
 */
function copied(value: unknown, made: Map<object, unknown>): unknown {
    if (value === null || typeof value !== 'object') return value
    const known = made.get(value)
    if (known !== undefined) return known
    if (Array.isArray(value)) {
        const copy: unknown[] = new Array(value.length)
        made.set(value, copy)
        // `in`, so a hole stays one.
        for (let index = 0; index < value.length; index += 1)
            if (index in value) copy[index] = copied(value[index], made)
        return copy
    }
    if (isPlainData(value)) {
        const copy = Object.create(Object.getPrototypeOf(value)) as object
        made.set(value, copy)
        for (const key of Reflect.ownKeys(value)) {
            const field = Object.getOwnPropertyDescriptor(
                value,
                key,
            ) as PropertyDescriptor
            // An accessor is carried as it is, rather than read.
            if ('value' in field) field.value = copied(field.value, made)
            Object.defineProperty(copy, key, field)
        }
        return copy
    }
    const prototype = Object.getPrototypeOf(value)
    if (prototype === Map.prototype) {
        const copy = new Map<unknown, unknown>()
        made.set(value, copy)
        for (const [key, held] of value as Map<unknown, unknown>)
            copy.set(copied(key, made), copied(held, made))
        return copy
    }
    if (prototype === Set.prototype) {
        const copy = new Set<unknown>()
        made.set(value, copy)
        for (const held of value as Set<unknown>) copy.add(copied(held, made))
        return copy
    }
    if (prototype === Date.prototype) return new Date(value as Date)
    return value
}
