// 8.35, 58.9 — TWO DOCUMENTS ADDING A TABLE AT ONCE, over a database that counts versions and upgrades as a
// browser's does: the emulator has none, and a browser decides for itself which document is first.

import { afterAll, beforeEach, expect, test } from 'bun:test'

import { store } from '#shared'

let version = 0
const tables = new Set<string>()
const records = new Map<string, unknown>()
/** What another document does just before this one's next versioned open. */
let meanwhile: (() => void) | undefined

function request(work: () => unknown, ahead?: (asked: any) => void): any {
    const asked: any = { result: undefined, error: null }
    queueMicrotask(() => {
        try {
            asked.result = work()
        } catch (error) {
            asked.error = error
            asked.onerror?.()
            return
        }
        ahead?.(asked)
        asked.onsuccess?.()
    })
    return asked
}

function connection(at: number): any {
    return {
        version: at,
        objectStoreNames: { contains: (name: string) => tables.has(name) },
        createObjectStore: (name: string) => void tables.add(name),
        close: () => {},
        transaction: (table: string) => {
            if (!tables.has(table)) throw new Error(`NotFoundError: ${table}`)
            return {
                objectStore: () => ({
                    get: (key: string) =>
                        request(() => records.get(`${table}/${key}`)),
                    put: (text: unknown, key: string) =>
                        request(
                            () => void records.set(`${table}/${key}`, text),
                        ),
                }),
            }
        },
    }
}

const fake = {
    open: (_name: string, asked?: number) => {
        if (asked !== undefined) {
            meanwhile?.()
            meanwhile = undefined
        }
        let upgrades = false
        return request(
            () => {
                const wanted = asked ?? Math.max(version, 1)
                if (wanted < version)
                    throw Object.assign(new Error('behind'), {
                        name: 'VersionError',
                    })
                upgrades = wanted > version
                version = wanted
                return connection(wanted)
            },
            (opened) => {
                if (upgrades) opened.onupgradeneeded?.()
            },
        )
    },
}
const side = globalThis as { indexedDB?: unknown }
beforeEach(() => {
    side.indexedDB = fake
})
afterAll(() => {
    delete side.indexedDB
})

// THE REVERT: hand back what the versioned open answered, or failed with; the first is
// `NotFoundError: taken1`, the second a `VersionError`.
for (const [how, ahead] of [
    ['took the same version', 1],
    ['went two past it', 2],
] as const)
    test(`a table is added after another document ${how} — 8.35`, async () => {
        const first = store.indexedDB<string>('first', {
            table: `first${ahead}`,
        })
        await first.set('kept', { ttl: undefined } as never)
        meanwhile = () => {
            version += ahead
            tables.add(`theirs${ahead}`)
        }
        const taken = store.indexedDB<string>('k', { table: `taken${ahead}` })
        await taken.set('written', { ttl: undefined } as never)
        expect(await taken.get()).toBe('written')
    })
