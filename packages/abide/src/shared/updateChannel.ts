// 38.148, 38.369 — WHERE A PAGE HEARS OF AN UPDATE AND ASKS FOR IT: the native app's window, where one
// shows the page, else the headless host that served it. The host's answers are told as the window's
// are, by the same events, so `pendingUpdate` and `refusedUpdate` read one thing.

import { UPDATE_ADDRESS, UPDATE_INSTALL_ADDRESS } from './ADDRESSES.ts'
import { build } from './build.ts'
import { mounted } from './mount.ts'
import { windowHandler } from './windowHandler.ts'

/** What a headless host answers a page of its update. */
export type HostUpdate = {
    /** When the host started, which tells a page the one that answers is another. */
    startedAt: string
    staged: {
        version: string
        required: boolean
        notes: string | undefined
    } | null
    refused: string | null
}

const READ_INTERVAL = 5 * 60 * 1000
const RETURN_INTERVAL = 1000

let asking = false

/** Asks what is staged, now and as the page goes on; each answer arrives as the window's events do. */
export function askUpdate(): void {
    const native = windowHandler('abideUpdate')
    if (native !== undefined) return native.postMessage('ask')
    // The web build is what the others update from.
    if (asking || build() === 'web') return
    asking = true
    void tellUpdate()
    setInterval(tellWhereSeen, READ_INTERVAL)
    document.addEventListener('visibilitychange', tellWhereSeen)
}

function tellWhereSeen(): void {
    if (document.visibilityState === 'visible') void tellUpdate()
}

/** The host's account, or `undefined` where it keeps none for this caller or is not there. */
async function hostUpdate(): Promise<HostUpdate | undefined> {
    const answer = await fetch(mounted(UPDATE_ADDRESS), {
        cache: 'no-store',
    }).catch(() => undefined)
    return answer?.ok ? answer.json() : undefined
}

async function tellUpdate(): Promise<void> {
    const told = await hostUpdate()
    if (told === undefined) return
    dispatchEvent(new CustomEvent('abide:update', { detail: told.staged }))
    dispatchEvent(
        new CustomEvent('abide:update-refused', { detail: told.refused }),
    )
}

/** Installs what is staged; a page of a headless host loads again once the host is back. 38.145, 38.369. */
export async function installUpdate(): Promise<void> {
    const native = windowHandler('abideUpdate')
    if (native !== undefined) return native.postMessage('install')
    const answer = await fetch(mounted(UPDATE_INSTALL_ADDRESS), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
    })
    if (!answer.ok) return tellUpdate()
    const { startedAt } = (await answer.json()) as { startedAt: string }
    const back = setInterval(async () => {
        const told = await hostUpdate()
        if (told === undefined || told.startedAt === startedAt) return
        clearInterval(back)
        location.reload()
    }, RETURN_INTERVAL)
}
