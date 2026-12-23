// 38.357-38.359 — `ABIDE_WEB_SEAL`: the seal a machine nobody logs in on is given in its settings, sent
// to its web build alone. The keychain is a map: nothing here touches the platform's.

import { afterEach, beforeEach, expect, test } from 'bun:test'

import { invalidateConfig } from '#server/config.ts'
import {
    keepRefreshed,
    logIn,
    loginLabel,
    OFFERED_UNREAD,
    sealedHeaders,
} from '#server/heldSeals.ts'
import { SERVER_PRINCIPAL_AT } from '#server/principalAt.ts'
import { log } from '#shared/log.ts'

import { keptSeals } from './keptSeals.ts'

const { kept } = keptSeals()
const NAMES = ['APP_URL', 'ABIDE_WEB_SEAL', 'ABIDE_BUILD'] as const
const saved = NAMES.map((name) => [name, process.env[name]] as const)

function setting(name: (typeof NAMES)[number], value: string | undefined) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
    invalidateConfig()
}

beforeEach(() => {
    setting('APP_URL', 'https://web.test/notes')
    setting('ABIDE_WEB_SEAL', 'issued')
})

afterEach(() => {
    kept.clear()
    for (const [name, value] of saved) setting(name, value)
})

// THE REVERT: drop the address test from `configuredSeal`; the other app is sent the seal. THE REVERT:
// read `SEALS` first in `sealedHeaders`; the web build is sent `kept`.
test('ABIDE_WEB_SEAL is the bearer of a call to the web build alone, over one kept — 38.357', async () => {
    kept.set('https://web.test/notes', 'kept')
    expect(await sealedHeaders('https://web.test/notes/')).toEqual({
        authorization: 'Bearer issued',
    })
    for (const other of [
        'https://web.test',
        'https://web.test/notes2',
        'https://other.test/notes',
    ])
        expect(await sealedHeaders(other)).toEqual({})
    // A seal kept is not written over by an answer to one that was never it.
    await keepRefreshed(
        'https://web.test/notes',
        new Response(null, { headers: { 'abide-seal': 'refreshed' } }),
    )
    expect(kept.get('https://web.test/notes')).toBe('kept')
    setting('ABIDE_WEB_SEAL', undefined)
    expect(await sealedHeaders('https://web.test/notes')).toEqual({
        authorization: 'Bearer kept',
    })
})

// THE REVERT: read `configured` ahead of `sealTravels` in `sealedHeaders`; plain http carries the seal.
test('ABIDE_WEB_SEAL is not sent over plain http off this machine, warned of once — 38.358', async () => {
    setting('APP_URL', 'http://web.test')
    const warned = () =>
        log.records
            .get()
            .filter(({ message }) => message.includes('RULEBOOK 38.358')).length
    const before = warned()
    expect(await sealedHeaders('http://web.test')).toEqual({})
    expect(await sealedHeaders('http://web.test')).toEqual({})
    expect(warned() - before).toBe(1)
    setting('APP_URL', 'http://127.0.0.1:3000')
    expect(await sealedHeaders('http://127.0.0.1:3000')).toEqual({
        authorization: 'Bearer issued',
    })
})

// THE REVERT: drop `refuseConfigured` from `logIn`; a browser is opened for a login never read.
test('a login to the web build, and forgetting it, is refused where ABIDE_WEB_SEAL is set — 38.359', async () => {
    const opened: string[] = []
    await expect(
        logIn('https://web.test/notes', (url) => void opened.push(url), 50),
    ).rejects.toThrow('RULEBOOK 38.359')
    expect(opened).toEqual([])
    setting('ABIDE_BUILD', 'linux')
    await expect(
        SERVER_PRINCIPAL_AT.clear('https://web.test/notes'),
    ).rejects.toThrow('RULEBOOK 38.359')
    expect(loginLabel('https://web.test/notes', OFFERED_UNREAD)).toBeUndefined()
    expect(loginLabel('https://other.test', OFFERED_UNREAD)).toBe(
        'Log In to other.test…',
    )
})
