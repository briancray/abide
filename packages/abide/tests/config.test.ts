// 27.10 — FILING `onConfig` INVALIDATES `config`. abide reads `config` while it boots, before the app's
// module has filed its defaults, so a memo taken then would otherwise be the one every later read
// is served — an app module reading `config()` at load sees none of its own defaults.
//
// THE REVERT: drop the two `config.invalidate()` calls from `onConfig` in `src/server/hooks.ts`; the
// read after filing answers `undefined` where `'filed'` is due, and after unfiling `'filed'` where
// `undefined` is.

import { expect, test } from 'bun:test'

import { config } from '#server/config.ts'
import { onConfig } from '#server/hooks.ts'

test('a read after filing or unfiling onConfig resolves under what is filed now — 27.10', () => {
    expect(config.get().PROBE_DEFAULT).toBeUndefined()
    const unfile = onConfig(() => ({ PROBE_DEFAULT: 'filed' }))
    expect(config.get().PROBE_DEFAULT).toBe('filed')
    unfile()
    expect(config.get().PROBE_DEFAULT).toBeUndefined()
})

declare module '#server/config.ts' {
    interface Config {
        PROBE_LIMIT: number
    }
}

// 27.11, 27.12 — A DEFAULT IS BUILT ON WHAT ABIDE DERIVES, and lands as the type the app declared.
// THE REVERT: hand `defaults` the environment alone; the path is built on `undefined`. Type
// `Config` as `extends Env` again and `bun run typecheck` refuses the `number` field (TS2411).
test('onConfig sees what abide derives, and a declared field keeps its type — 27.11, 27.12', () => {
    const unfile = onConfig((env) => ({
        PROBE_CACHE: `${env.ABIDE_DATA_DIR}/cache`,
        PROBE_LIMIT: 25,
    }))
    try {
        const resolved = config.get()
        const limit: number = resolved.PROBE_LIMIT
        expect(limit).toBe(25)
        expect(resolved.PROBE_CACHE).toBe(`${resolved.ABIDE_DATA_DIR}/cache`)
    } finally {
        unfile()
    }
})

// 27.18 — A SETTING LEFT UNDER ITS FORMER NAME IS SAID, not passed over.
// THE REVERT: drop the `refuseRenamed` call from `unchecked`; neither read throws.
test('a former name throws naming the one read now, until that one is set too — 27.18', () => {
    const former = process.env.APP_URL
    const current = process.env.ABIDE_URL
    try {
        delete process.env.ABIDE_URL
        process.env.APP_URL = 'https://example.com/notes'
        config.invalidate()
        expect(() => config.get()).toThrow('APP_URL is now ABIDE_URL')
        process.env.ABIDE_URL = 'https://example.com/notes'
        config.invalidate()
        expect(config.get().ABIDE_URL).toBe('https://example.com/notes')
    } finally {
        if (former === undefined) delete process.env.APP_URL
        else process.env.APP_URL = former
        if (current === undefined) delete process.env.ABIDE_URL
        else process.env.ABIDE_URL = current
        config.invalidate()
    }
    const unfile = onConfig(() => ({ APP_NAME: 'Notes' }))
    try {
        expect(() => config.get()).toThrow('APP_NAME is now ABIDE_APP_NAME')
    } finally {
        unfile()
    }
})
