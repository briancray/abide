// 26.48-26.50 — A DEVICE LOGIN AS A PAGE APPROVING IT READS IT: the login a code names (26.44), and its
// approval and denial (26.45), as the person signed in. The app's own approval page (36.28) is built
// on this, so it is read and decided under the app's mount without spelling an address of abide's.
//
// A PAGE ASKS ITS OWN SERVER through `/__abide/device/request`, `/approve` and `/deny`; the server fills
// `PRINCIPAL_DEVICE` with the same reads and decisions made in the request it is serving
// (`#server/deviceLogin.ts`).

import {
    DEVICE_APPROVE_ADDRESS,
    DEVICE_DENY_ADDRESS,
    DEVICE_REQUEST_ADDRESS,
} from './ADDRESSES.ts'
import { answeredValue } from './answerOf.ts'
import { type Failed, isFailed, type Problem, problemOf } from './Failed.ts'
import { mounted } from './mount.ts'
import { isReactive, reactive } from './reactive/index.ts'
import type { Reactive } from './reactive/Reactive.ts'
import { rpcRequest } from './rpcRequest.ts'

/** 26.44 — a device login as a page approving it shows it. */
export type DeviceRequest = {
    userCode: string
    name: string
    address: string | null
    startedAt: string
    expiresAt: string
    state: 'pending' | 'approved' | 'denied'
}

/** The device login a code names, and the approval and denial of it. 26.48. */
export type PrincipalDevice = {
    /** The login, or `undefined` where the read was refused. */
    request: Reactive<DeviceRequest | undefined>
    /** The read refused: the caller not signed in, or the code naming no pending login. */
    error: Reactive<Problem | undefined>
    /** 26.49 — approves the login as the person signed in. */
    approve(): Promise<void>
    /** 26.49 — denies the login. */
    deny(): Promise<void>
}

/** What `principal.device` asks of its side. */
type Asks = {
    request: (
        code: string,
    ) => Promise<DeviceRequest | Failed<'HttpError', undefined>>
    decide: (code: string, state: 'approved' | 'denied') => Promise<void>
}

/** A page's: its own server, which holds the logins (26.50). */
export const BROWSER_PRINCIPAL_DEVICE: Asks = {
    request: async (code) =>
        (await answeredValue(
            rpcRequest('GET', mounted(DEVICE_REQUEST_ADDRESS), { code }),
        )) as DeviceRequest | Failed<'HttpError', undefined>,
    decide: async (code, state) => {
        const value = await answeredValue(
            rpcRequest(
                'POST',
                mounted(
                    state === 'approved'
                        ? DEVICE_APPROVE_ADDRESS
                        : DEVICE_DENY_ADDRESS,
                ),
                { code },
            ),
        )
        if (isFailed(value)) throw value
    },
}

/** The slots `principal.device` asks through: a page's, which the server replaces. */
export const PRINCIPAL_DEVICE: Asks = { ...BROWSER_PRINCIPAL_DEVICE }

/**
 * 26.48 — the device login `code` names, read as the caller signed in: read again when a `Reactive`
 * code changes, as a page's `route.query` does.
 */
export function principalDevice(
    code: string | Reactive<string>,
): PrincipalDevice {
    const current = () => (isReactive(code) ? code.get() : code)
    const read = async () => {
        const login = await PRINCIPAL_DEVICE.request(current())
        return isFailed(login)
            ? { request: undefined, error: problemOf(login) }
            : { request: login, error: undefined }
    }
    const document = reactive(read)
    // 26.49 — DECIDED, THEN READ AGAIN, settling once the read has landed, whether the decision held
    // or was refused.
    const decided = async (state: 'approved' | 'denied') => {
        try {
            await PRINCIPAL_DEVICE.decide(current(), state)
        } finally {
            document.refresh()
            await document
        }
    }
    return {
        request: reactive(() => document.get().request),
        error: reactive(() => document.get().error),
        approve: () => decided('approved'),
        deny: () => decided('denied'),
    }
}
