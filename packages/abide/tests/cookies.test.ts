// 22.4, 22.5, 22.8 — the browser's jar, over happy-dom's `document.cookie`.

import { afterEach, beforeEach, expect, test } from 'bun:test'

import { cookies, flushSync, watch } from '#shared'
import type { Build } from '#shared/BUILDS.ts'
import { browserCookies, COOKIES, Cookies } from '#shared/cookies.ts'

// THE BROWSER'S SLOT, PINNED for every test here. A file earlier in the same process that installs
// the server (`installServer`) leaves `COOKIES.current` reading the request, and `cookies()` then
// refuses. THE REVERT: drop the pin; run after `bind.test.ts` in one process, the 3 tests that call
// `cookies()` throw the request scope's refusal (22.1).
let slotAsFound = COOKIES.current
beforeEach(() => {
    slotAsFound = COOKIES.current
    COOKIES.current = browserCookies
})
afterEach(() => {
    COOKIES.current = slotAsFound
})

// 22.4, 22.5 — A READ TRACKS ITS NAME, and a write wakes that name's readers alone. THE REVERT: have
// `get` read `this.every` rather than `versionOf(name)`; the reader of `theme` wakes for `seen` too,
// and has run 2 times after the write to `seen`, where 1 is due.
test('a write wakes the readers of that name alone — 22.4, 22.5', () => {
    const jar = new Cookies('theme=dark', () => {}, true, false)
    let runs = 0
    let seen = null as string | null
    const stop = watch(() => {
        runs += 1
        seen = jar.get('theme')
    })
    expect(seen).toBe('dark')
    jar.set('seen', '1')
    flushSync()
    expect(runs).toBe(1)
    jar.set('theme', 'light')
    flushSync()
    expect(runs).toBe(2)
    expect(seen).toBe('light')
    stop()
})

// The document's jar writes through to `document.cookie`, and a delete is an expiry.
test("the browser's jar writes the document's cookies", () => {
    const jar = cookies()
    jar.set('flavor', 'oat')
    expect(document.cookie).toContain('flavor=oat')
    expect(jar.get('flavor')).toBe('oat')
    jar.delete('flavor')
    expect(jar.get('flavor')).toBeNull()
    expect(document.cookie).not.toContain('flavor=oat')
})

// 22.6 — A `cookieStore` CHANGE IS HELD DECODED, as `document.cookie` is read: the event carries the
// encoded text a write put there, so held raw, `Ada Lovelace` read back as `Ada%20Lovelace` until a
// reload, and the write woke its readers a second time. THE REVERT: compare and store `cookie.value`
// as it came in the `change` listener in `browserCookies`; the read is `Ada%20Lovelace`.
test("a cookieStore change is held decoded, and a write's own echo wakes nobody — 22.6", () => {
    const jar = cookies()
    let runs = 0
    let seen = null as string | null
    const stop = watch(() => {
        runs += 1
        seen = jar.get('person')
    })
    jar.set('person', 'Ada Lovelace')
    flushSync()
    expect(document.cookie).toContain('person=Ada%20Lovelace')
    const store = (globalThis as unknown as { cookieStore: EventTarget })
        .cookieStore
    store.dispatchEvent(
        Object.assign(new Event('change'), {
            changed: [{ name: 'person', value: 'Ada%20Lovelace' }],
            deleted: [],
        }),
    )
    flushSync()
    expect(seen).toBe('Ada Lovelace')
    expect(runs).toBe(2)
    stop()
    jar.delete('person')
})

// A BROWSER'S JAR KEEPS NO `set-cookie` LINES: its writes went into the document, and it lives as
// long as the page, so a line held per write grew with nothing to read it. A server's jar keeps
// them. THE REVERT: push onto `writes` whatever the side in `Cookies.write`; the browser's jar
// holds every line written through it — the 3 this test writes, and the 4 the tests above it write
// when the file runs whole.
test("a browser's jar holds no set-cookie lines; a server's does", () => {
    const browser = cookies()
    for (let write = 0; write < 3; write++) browser.set('draft', String(write))
    expect(browser.toSetCookieHeaders()).toEqual([])
    browser.delete('draft')
    const server = new Cookies('', () => {}, false, false)
    server.set('draft', '1')
    expect(server.toSetCookieHeaders()).toHaveLength(1)
})

/** The `set-cookie` line a handler's plain write makes, asked at `url` under `mode` and `made`. */
async function lineFor(
    url: string,
    mode: string,
    made: Build,
): Promise<string> {
    const { inScope, requestCookies } = await import('#server/requestScope.ts')
    const saved = [process.env.NODE_ENV, process.env.ABIDE_BUILD]
    process.env.NODE_ENV = mode
    process.env.ABIDE_BUILD = made
    try {
        return await inScope(new Request(url), async () => {
            const jar = requestCookies()
            jar.set('a', 'b')
            return jar.toSetCookieHeaders()[0] as string
        })
    } finally {
        restore('NODE_ENV', saved[0])
        restore('ABIDE_BUILD', saved[1])
    }
}

function restore(name: string, value: string | undefined): void {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
}

// 22.3 — THE REQUEST'S PROTOCOL, THEN PRODUCTION: a proxy ending TLS hands the app http, so
// production alone still answers `Secure`, and neither the native build's window on loopback nor the
// Linux build on its owner's network does.
// THE REVERT: default from `NODE_ENV` alone; the first reads false and the last true.
test('secure defaults on over https, and in production in the web build alone — 22.3', async () => {
    const secure = async (...asked: Parameters<typeof lineFor>) =>
        (await lineFor(...asked)).includes('; Secure')
    expect({
        https: await secure('https://app.test/', 'development', 'web'),
        development: await secure('http://app.test/', 'development', 'web'),
        proxied: await secure('http://app.test/', 'production', 'web'),
        native: await secure('http://127.0.0.1/', 'production', 'macos'),
        linux: await secure('http://192.168.1.50/', 'production', 'linux'),
    }).toEqual({
        https: true,
        development: false,
        proxied: true,
        native: false,
        linux: false,
    })
})

// 22.8 — outside a request on a server, the jar is refused. The server's slot is what throws; the
// browser's is the stand-in until a server installs its own.
test('cookies throws outside a request on a server — 22.8', async () => {
    COOKIES.current = (await import('#server/requestScope.ts')).requestCookies
    expect(() => cookies()).toThrow('outside a request')
})

// 22.2 — SHAPED AS BUN'S JAR, whose numeric `expires` is seconds. THE REVERT: hand the number to `Date`;
// the line expires in January 1970, and the jar drops what it was just given.
test('a numeric expires is seconds, and Max-Age is read ahead of Expires — 22.2', () => {
    const soon = Math.floor(Date.now() / 1000) + 60
    const jar = new Cookies('', () => {}, false, false)
    jar.set('seconds', 'kept', { expires: soon })
    expect(jar.get('seconds')).toBe('kept')
    expect(jar.toSetCookieHeaders()[0]).toContain(
        new Bun.Cookie('seconds', 'kept', { expires: soon })
            .serialize()
            .match(/Expires=[^;]+/)?.[0] as string,
    )
    jar.set('both', 'kept', { expires: new Date(0), maxAge: 60 })
    expect(jar.get('both')).toBe('kept')
    jar.set('both', 'gone', { expires: new Date(soon * 1000), maxAge: 0 })
    expect(jar.get('both')).toBeNull()
})
