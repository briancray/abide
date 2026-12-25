// 38.334 — A LOGIN UNDER `bun test` OPENS NO BROWSER. The preload hands `login` (38.288) a browser that
// refuses, and `loginAs` hands it one that approves as `web` signed in: the device login is approved
// at that app, in process, as a request `principal` signs in, before the login first asks for its
// seal. Disposing it puts the refusing one back.

import { DEVICE_ADDRESS, DEVICE_APPROVE_ADDRESS } from '#shared/ADDRESSES.ts'
import { refuse } from '#shared/refuse.ts'

import type { App } from './createApp.ts'
import { LOGIN_BROWSER } from './heldSeals.ts'

/** The browser a login opens under `bun test` where no `loginAs` is held: none, refused. */
export function refusedLogin(): never {
    throw refuse(
        400,
        'Under bun test a login opens no browser. Hold loginAs(web, principal) for the app the login reaches. RULEBOOK 38.334.',
    )
}

/**
 * Until disposed, a login (38.288) is approved by `web` as signed in with `principal`, opening no
 * browser. 38.334.
 */
export function loginAs(
    web: App,
    principal: Record<string, unknown>,
): Disposable {
    const before = LOGIN_BROWSER.open
    LOGIN_BROWSER.open = async (started) => {
        // The approval under the app's mount, as the page is.
        const page = new URL(started.verificationUri)
        const mount = page.pathname.slice(0, -DEVICE_ADDRESS.length)
        const answer = await web.fetch(
            new Request(`${page.origin}${mount}${DEVICE_APPROVE_ADDRESS}`, {
                method: 'POST',
                headers: {
                    'content-type': 'application/json',
                    origin: page.origin,
                },
                body: JSON.stringify({ code: started.userCode }),
            }),
            { principal },
        )
        await answer.body?.cancel()
    }
    return {
        [Symbol.dispose]() {
            LOGIN_BROWSER.open = before
        },
    }
}
