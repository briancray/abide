import { expect, test } from 'bun:test'

import {
    config,
    configuredMount,
    ownOrigin,
    publicUrl,
} from '#server/config.ts'
import { closedTo, crossingOrigin } from '#server/crossingOrigin.ts'

// 36.2 — THE OWN ORIGIN IS THE REQUEST'S where no `ABIDE_URL` names one, and a request with no
// `Origin` crosses nothing.
test('an Origin crosses only where it is not the own origin — 36.2', () => {
    const url = 'http://app.test/notes'
    expect(crossingOrigin(null, url)).toBeNull()
    expect(crossingOrigin('http://app.test', url)).toBeNull()
    expect(crossingOrigin('http://other.test', new URL(url))).toBe(
        'http://other.test',
    )
})

// 16.13, 18.2, 21.19 — ONE GATE FOR A HANDLER AND A SOCKET: closed to another origin unless
// `crossOrigin` names it or is `true`, and never closed to the own one. THE REVERT: drop the
// `crossing !== null` arm; the own origin reads closed to every handler that declared nothing.
test('closedTo admits the own origin and what crossOrigin names — 16.13, 18.2', () => {
    expect(closedTo(false, null)).toBe(false)
    expect(closedTo(false, 'http://other.test')).toBe(true)
    expect(closedTo(true, 'http://other.test')).toBe(false)
    expect(closedTo(['http://other.test'], 'http://other.test')).toBe(false)
    expect(closedTo(['http://third.test'], 'http://other.test')).toBe(true)
})

// 36.2, 36.23, 36.24 — `ABIDE_ORIGINS` OPENS THE GATE TO EACH ORIGIN IT LISTS, a bare host taking
// `ABIDE_URL`'s scheme, and the own origin is the request's where it is listed. THE REVERT: compare to
// `ABIDE_URL`'s origin alone; `nas.local` reads crossing and a listed request answers `ABIDE_URL`'s.
test('ABIDE_ORIGINS lists more own origins, a bare host taking ABIDE_URL scheme — 36.2, 36.23, 36.24', () => {
    process.env.ABIDE_URL = 'https://app.test/media'
    process.env.ABIDE_ORIGINS = 'nas.local, 192.168.1.5:3000 ,http://old.test'
    config.invalidate()
    try {
        const listed = 'https://nas.local/media/notes'
        expect(crossingOrigin('https://app.test', listed)).toBeNull()
        expect(crossingOrigin('https://nas.local', listed)).toBeNull()
        expect(crossingOrigin('https://192.168.1.5:3000', listed)).toBeNull()
        expect(crossingOrigin('http://old.test', listed)).toBeNull()
        expect(crossingOrigin('http://nas.local', listed)).toBe(
            'http://nas.local',
        )
        expect(ownOrigin(listed)).toBe('https://nas.local')
        expect(ownOrigin('http://localhost:3000/media')).toBe(
            'https://app.test',
        )
    } finally {
        delete process.env.ABIDE_URL
        delete process.env.ABIDE_ORIGINS
        config.invalidate()
    }
})

// 36.27 — BEHIND A PROXY THAT TAKES HTTPS OFF, the request names http and the browser is at https: the
// same host listed as https is the own origin, in a build where `ABIDE_URL` names another app too. THE
// REVERT: drop the `secured` arm of `listedOrigin`; the Linux build answers `http://nas.local`.
test('a host listed as https is the own origin of a request a proxy hands over as http — 36.27', () => {
    const before = process.env.ABIDE_BUILD
    process.env.ABIDE_URL = 'https://app.test'
    process.env.ABIDE_ORIGINS =
        'https://nas.local,https://both.local,http://both.local'
    try {
        for (const build of ['linux', 'web']) {
            process.env.ABIDE_BUILD = build
            config.invalidate()
            const proxied = 'http://nas.local/record'
            expect(ownOrigin(proxied)).toBe('https://nas.local')
            expect(crossingOrigin('https://nas.local', proxied)).toBeNull()
            // Listed as http too, it is what it says it is.
            expect(ownOrigin('http://both.local/')).toBe('http://both.local')
        }
        process.env.ABIDE_BUILD = 'linux'
        config.invalidate()
        // The same machine at a port of its own, which nothing lists, stays plain http.
        const direct = 'http://nas.local:3001/record'
        expect(ownOrigin(direct)).toBe('http://nas.local:3001')
        expect(crossingOrigin('http://nas.local:3001', direct)).toBeNull()
        // 36.2 — a page the same host serves over plain http still calls its own app.
        expect(
            crossingOrigin('http://nas.local', 'http://nas.local/record'),
        ).toBeNull()
        expect(
            crossingOrigin('http://evil.test', 'http://nas.local/record'),
        ).toBe('http://evil.test')
    } finally {
        delete process.env.ABIDE_URL
        delete process.env.ABIDE_ORIGINS
        if (before === undefined) delete process.env.ABIDE_BUILD
        else process.env.ABIDE_BUILD = before
        config.invalidate()
    }
})

// 36.25 — THE NATIVE BUILD IS SERVED AT ITS LOOPBACK, whatever `ABIDE_URL` names: there it is the
// public app the native one calls, never its own origin or mount. THE REVERT: read `ABIDE_URL` in
// `appUrl` whatever the build; the loopback request crosses and the mount is `/health`.
test("the native build's own origin and mount are its loopback's, whatever ABIDE_URL names — 36.25", () => {
    const before = process.env.ABIDE_BUILD
    process.env.ABIDE_URL = 'https://app.test/health'
    process.env.ABIDE_BUILD = 'macos'
    config.invalidate()
    try {
        const loopback = 'http://127.0.0.1:52100/record'
        expect(crossingOrigin('http://127.0.0.1:52100', loopback)).toBeNull()
        expect(ownOrigin(loopback)).toBe('http://127.0.0.1:52100')
        expect(configuredMount()).toBe('')
        expect(publicUrl()).toBe('https://app.test/health')
        // The Linux build's is the address each request names, on its owner's network.
        process.env.ABIDE_BUILD = 'linux'
        config.invalidate()
        const network = 'http://192.168.1.50:3000/record'
        expect(ownOrigin(network)).toBe('http://192.168.1.50:3000')
        expect(configuredMount()).toBe('')
        process.env.ABIDE_BUILD = 'web'
        config.invalidate()
        expect(ownOrigin(loopback)).toBe('https://app.test')
        expect(configuredMount()).toBe('/health')
    } finally {
        delete process.env.ABIDE_URL
        if (before === undefined) delete process.env.ABIDE_BUILD
        else process.env.ABIDE_BUILD = before
        config.invalidate()
    }
})
