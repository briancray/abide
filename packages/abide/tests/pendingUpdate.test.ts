// 38.145, 38.148 — THE UPDATE A NATIVE APP'S WINDOW STAGED, AS A PAGE READS IT. The window is
// played by what it does to a page: an `abide:update` event in, and a message out on `abideUpdate`.

import { expect, jest, spyOn, test } from 'bun:test'

import { inReleasedScope } from '#server/requestScope.ts'
import { flushSync, pendingUpdate, watch } from '#shared'
import { askUpdate } from '#shared/updateChannel.ts'

import { elapse } from './elapse.ts'

const told = (detail: unknown): void => {
    dispatchEvent(new CustomEvent('abide:update', { detail }))
    flushSync()
}

// THE REVERT is the `abide:update` listener dropped: the page reads `undefined` after the window
// tells it of 1.1.0. And `isServer()` dropped from the body: a request answers 1.1.0 too.
test('pendingUpdate holds what the window staged, and nothing on a server — 38.148', async () => {
    expect(pendingUpdate.get()).toBeUndefined()
    told({ version: '1.1.0', required: true, notes: 'Fixes export.' })
    try {
        const staged = pendingUpdate.get()
        expect(
            `${staged?.version} required ${staged?.required}: ${staged?.notes}`,
        ).toBe('1.1.0 required true: Fixes export.')
        const inRequest = await inReleasedScope(
            new Request('http://app/'),
            async () => pendingUpdate.get()?.version,
        )
        expect(`in a request ${inRequest}`).toBe('in a request undefined')
    } finally {
        told(null)
    }
    expect(pendingUpdate.get()).toBeUndefined()
})

// 38.148, 38.369 — A HOST ANSWERS THE SAME UPDATE AT EVERY READ, and a reader hears it once. THE REVERT: a
// new `StagedUpdate` for each; the reader reruns 2 times.
test('an update told again wakes no reader of pendingUpdate — 38.148, 38.369', () => {
    let reruns = -1
    const stop = watch(() => {
        pendingUpdate.get()
        reruns += 1
    })
    try {
        told({ version: '1.1.0', required: false, notes: undefined })
        told({ version: '1.1.0', required: false, notes: undefined })
        expect(reruns).toBe(1)
        told({ version: '1.2.0', required: false, notes: undefined })
        expect(pendingUpdate.get()?.version).toBe('1.2.0')
    } finally {
        stop()
        told(null)
    }
})

// THE REVERT is `install` posting nothing: the window is never asked, and `posted` stays empty.
test('install asks the window to restart into the update — 38.145', () => {
    const posted: string[] = []
    const held = globalThis as { webkit?: unknown }
    held.webkit = {
        messageHandlers: {
            abideUpdate: {
                postMessage: (message: string) => posted.push(message),
            },
        },
    }
    told({ version: '1.1.0', required: false, notes: undefined })
    try {
        pendingUpdate.get()?.install()
        expect(posted).toEqual(['install'])
    } finally {
        told(null)
        delete held.webkit
    }
})

// THE REVERTS: `askUpdate` stopping where there is no window's channel leaves the page `undefined`;
// `told.startedAt === startedAt` dropped loads it again while the old host still answers.
test('a page of a headless host hears of its update, installs it, and loads again once another host answers — 38.369', async () => {
    const asked: string[] = []
    let startedAt = 'before'
    let staged: unknown = { version: '1.1.0', required: false }
    const heldFetch = globalThis.fetch
    const heldBuild = process.env.ABIDE_BUILD
    const reload = spyOn(location, 'reload').mockImplementation(() => {})
    process.env.ABIDE_BUILD = 'linux'
    globalThis.fetch = (async (url: string, init?: RequestInit) => {
        asked.push(`${init?.method ?? 'GET'} ${url}`)
        return Response.json({ startedAt, staged, refused: null })
    }) as unknown as typeof fetch
    jest.useFakeTimers()
    try {
        askUpdate()
        await elapse(100)
        flushSync()
        expect(pendingUpdate.get()?.version).toBe('1.1.0')
        pendingUpdate.get()?.install()
        await elapse(2000)
        expect(asked).toContain('POST /__abide/update/install')
        expect(reload).toHaveBeenCalledTimes(0)
        startedAt = 'after'
        staged = null
        await elapse(2000)
        expect(reload).toHaveBeenCalledTimes(1)
    } finally {
        jest.useRealTimers()
        globalThis.fetch = heldFetch
        if (heldBuild === undefined) delete process.env.ABIDE_BUILD
        else process.env.ABIDE_BUILD = heldBuild
        reload.mockRestore()
        told(null)
    }
})
