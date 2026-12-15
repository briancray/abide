// 38.334 — A LOGIN UNDER `bun test` OPENS NO BROWSER. The preload hands `login` (38.288) a browser that
// refuses, and `loginAs` hands it one that is `web` signed in: the login page is asked of that app,
// in process, as a request `principal` signs in, and the seal it hands back reaches the loopback
// return as a browser's redirect would. Disposing it puts the refusing one back.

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
 * Until disposed, a login (38.288) is answered by `web` as signed in with `principal`, opening no
 * browser. 38.334.
 */
export function loginAs(
    web: App,
    principal: Record<string, unknown>,
): Disposable {
    const before = LOGIN_BROWSER.open
    LOGIN_BROWSER.open = (address) => {
        void web
            .fetch(new Request(address, { redirect: 'manual' }), { principal })
            .then(async (answer) => {
                await answer.body?.cancel()
                const back = answer.headers.get('location')
                if (back !== null) await (await fetch(back)).body?.cancel()
            })
    }
    return {
        [Symbol.dispose]() {
            LOGIN_BROWSER.open = before
        },
    }
}
