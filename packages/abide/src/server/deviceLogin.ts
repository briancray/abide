// 26.30, 26.42-26.47 — A DEVICE LOGIN (RFC 8628's device authorization grant): the native app or a
// command asks for a pair of codes, a person signed in to the app approves the short one in any
// browser, and the one asking — which polled with the long one — is answered the seal.
//
// NOTHING IS HANDED TO AN ADDRESS: the seal goes only to whoever holds the `deviceCode`, in the body
// of its own poll, so there is no return a program on the same machine can listen at and no URL the
// seal is written into. The browser carries a yes or a no, never a credential.
//
// BOTH CODES ARE `ExpiringCodes`, as the bridge's pairing code is: one login held under each, so either
// finds it and spending one spends the other.
//
// THE PAGE IS THE APP'S where `ABIDE_DEVICE_URL` names one (36.28), and where it names none abide's own
// bare page answers — no stylesheet, no script, no `class`, each piece named for 49.3 — so device
// login works for an app that never wrote one. Approve and deny are `rpc.POST`s, so a form posted
// with no script is answered with a 303 back to the page (16.38), and the `Origin` gate (16.13) keeps
// another site from posting one.
//
// THE COMMAND CALLS THESE SAME HANDLERS through `handler.at` (16.134, 38.288), so what it sends and
// reads is these declarations, not a second spelling of them.

import {
    DEVICE_ADDRESS,
    DEVICE_APPROVE_ADDRESS,
    DEVICE_CODE_ADDRESS,
    DEVICE_DENY_ADDRESS,
    DEVICE_REQUEST_ADDRESS,
    DEVICE_TOKEN_ADDRESS,
} from '#shared/ADDRESSES.ts'
import { escapeAttribute, escapeText } from '#shared/escapeText.ts'
import { type Failed, isFailed } from '#shared/Failed.ts'
import { mounted } from '#shared/mount.ts'
import {
    type DeviceRequest,
    PRINCIPAL_DEVICE,
} from '#shared/principalDevice.ts'
import { randomToken } from '#shared/randomToken.ts'
import { refuse } from '#shared/refuse.ts'
import { rpc } from '#shared/rpc.ts'
import { UNLISTED } from '#shared/UNLISTED.ts'

import { deviceUrl, loginUrl, pageSetting } from './config.ts'
import { ExpiringCodes } from './ExpiringCodes.ts'
import { mountedOwn } from './mountHandlers.ts'
import { handedSeal, signedInPerson } from './principal.ts'
import { request, responseWritten } from './requestScope.ts'
import { response } from './response.ts'

const LIFE_SECONDS = 600
const INTERVAL_SECONDS = 5
const PENDING_CAP = 1000
/** RFC 8628 6.1 — no vowels, so no code spells a word; no letter mistaken for a digit. */
const USER_CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'
const USER_CODE_LENGTH = 8
const NAME_LENGTH = 200

type DeviceLogin = {
    deviceCode: string
    /** Eight letters, as matched: no hyphen, upper case. */
    userCode: string
    name: string
    address: string | null
    startedAt: number
    expiresAt: number
    state: 'pending' | 'approved' | 'denied'
    seal: string | undefined
}

const BY_DEVICE_CODE = new ExpiringCodes<DeviceLogin>(LIFE_SECONDS * 1000, () =>
    randomToken(32, 'base64url'),
)
const BY_USER_CODE = new ExpiringCodes<DeviceLogin>(
    LIFE_SECONDS * 1000,
    newUserCode,
)

function ended(login: DeviceLogin): void {
    BY_DEVICE_CODE.delete(login.deviceCode)
    BY_USER_CODE.delete(login.userCode)
}

/** 26.30 — the login `typed` names as a code is matched: case, spaces and hyphens aside. */
function namedBy(typed: unknown): DeviceLogin | undefined {
    return BY_USER_CODE.get(userCodeOf(typed))
}

function userCodeOf(typed: unknown): string {
    return typeof typed === 'string'
        ? typed.toUpperCase().replace(/[\s-]/g, '')
        : ''
}

/** The code as a person reads it: two runs of four. */
function shownCode(userCode: string): string {
    return `${userCode.slice(0, 4)}-${userCode.slice(4)}`
}

/** Eight letters of `USER_CODE_LETTERS`, each drawn evenly: a byte past the last whole run of 20 is drawn again. */
function newUserCode(): string {
    let code = ''
    while (code.length < USER_CODE_LENGTH)
        for (const byte of crypto.getRandomValues(
            new Uint8Array(USER_CODE_LENGTH),
        ))
            if (byte < 240 && code.length < USER_CODE_LENGTH)
                code += USER_CODE_LETTERS[byte % USER_CODE_LETTERS.length]
    return code
}

/** The page's own address on the app's origin, carrying `query`. */
function pageAddress(query: Record<string, string>): string {
    const page = pageSetting(DEVICE_ADDRESS, request().url)
    for (const [name, value] of Object.entries(query))
        page.searchParams.set(name, value)
    return page.href
}

/** 26.30, 26.42 — a device login started for the `name` the one asking gives. */
export const startDeviceLogin = rpc.POST(
    (args: { name?: unknown } | undefined) => {
        if (BY_DEVICE_CODE.size >= PENDING_CAP)
            return refuse(
                503,
                'Too many device logins are pending. Try again in a few minutes. RULEBOOK 26.42.',
            )
        const from = request.ip()
        const now = Date.now()
        const login: DeviceLogin = {
            deviceCode: '',
            userCode: '',
            name:
                typeof args?.name === 'string' && args.name.trim() !== ''
                    ? args.name.trim().slice(0, NAME_LENGTH)
                    : 'A device',
            address:
                typeof from === 'object' && from !== null ? from.address : null,
            startedAt: now,
            expiresAt: now + LIFE_SECONDS * 1000,
            state: 'pending',
            seal: undefined,
        }
        login.deviceCode = BY_DEVICE_CODE.hold(login).code
        login.userCode = BY_USER_CODE.hold(login).code
        return {
            deviceCode: login.deviceCode,
            userCode: shownCode(login.userCode),
            verificationUri: pageAddress({}),
            verificationUriComplete: pageAddress({
                code: shownCode(login.userCode),
            }),
            expiresIn: LIFE_SECONDS,
            interval: INTERVAL_SECONDS,
        }
    },
    UNLISTED,
)

/** 26.43 — what the one asking is answered at each poll, ending a login decided or lapsed. */
export const pollDeviceLogin = rpc.POST(
    (args: { deviceCode?: unknown } | undefined) => {
        const login =
            typeof args?.deviceCode === 'string'
                ? BY_DEVICE_CODE.get(args.deviceCode)
                : undefined
        if (login === undefined)
            return { state: 'ended' as const, seal: undefined }
        if (login.state !== 'pending') ended(login)
        return { state: login.state, seal: login.seal }
    },
    UNLISTED,
)

/** 26.44 — the login a person's `code` names, or the refusal saying why there is none to show. */
async function shownLogin(
    code: unknown,
): Promise<DeviceLogin | Failed<'HttpError', undefined>> {
    if (!(await signedInPerson()))
        return refuse(
            401,
            'Log in to the app to see a device login. RULEBOOK 26.44.',
        )
    return (
        namedBy(code) ??
        refuse(
            404,
            'No device login is pending for that code: it lapsed, ended or was never started. RULEBOOK 26.44.',
        )
    )
}

/** 26.44 — what a page shows of a device login. */
function described(login: DeviceLogin): DeviceRequest {
    return {
        userCode: shownCode(login.userCode),
        name: login.name,
        address: login.address,
        startedAt: new Date(login.startedAt).toISOString(),
        expiresAt: new Date(login.expiresAt).toISOString(),
        state: login.state,
    }
}

/** 26.44 — the device login `code` names, as this request's caller may read it. */
async function requested(
    code: unknown,
): Promise<DeviceRequest | Failed<'HttpError', undefined>> {
    const login = await shownLogin(code)
    return isFailed(login) ? login : described(login)
}

/** 26.45 — the pending login `code` names approved or denied by the person signed in. */
async function decide(
    code: unknown,
    state: 'approved' | 'denied',
): Promise<DeviceRequest | Failed<'HttpError', undefined>> {
    const seal = await handedSeal()
    if (seal === undefined)
        return refuse(
            401,
            'Log in to the app to approve or deny a device login. RULEBOOK 26.45.',
        )
    const login = namedBy(code)
    if (login === undefined)
        return refuse(
            404,
            'No device login is pending for that code: it lapsed, ended or was never started. RULEBOOK 26.45.',
        )
    if (login.state !== 'pending')
        return refuse(
            409,
            `That device login was already ${login.state}. RULEBOOK 26.45.`,
        )
    login.state = state
    login.seal = state === 'approved' ? seal : undefined
    return described(login)
}

const requestHandler = rpc(
    (args: { code?: unknown } | undefined) => requested(args?.code),
    UNLISTED,
)

function decided(state: 'approved' | 'denied') {
    return rpc.POST(
        (args: { code?: unknown } | undefined) => decide(args?.code, state),
        UNLISTED,
    )
}

/** 26.48, 26.49 — `principal.device` on a server: these same reads and decisions, in this request. */
export const SERVER_PRINCIPAL_DEVICE: typeof PRINCIPAL_DEVICE = {
    request: requested,
    decide: async (code, state) => {
        const decision = await decide(code, state)
        if (isFailed(decision)) throw decision
    },
}

/** 26.46 — the approval page: the app's where it names one, else abide's own (26.47). */
const pageHandler = rpc(
    async (args: { code?: unknown; returned?: unknown } | undefined) => {
        const asked = new URL(request().url)
        const own = deviceUrl()
        if (own !== undefined) {
            const page = pageSetting(own, asked)
            for (const [name, value] of asked.searchParams)
                page.searchParams.set(name, value)
            return redirected(page.href)
        }
        const code = userCodeOf(args?.code)
        if (!(await signedInPerson())) {
            const login = loginUrl()
            if (login === undefined || args?.returned !== undefined)
                return refuse(
                    401,
                    login === undefined
                        ? 'This app has no login (ABIDE_LOGIN_URL). RULEBOOK 26.46.'
                        : 'Log in to the app in this browser, then try again. RULEBOOK 26.46.',
                )
            const page = pageSetting(login, asked)
            page.searchParams.set(
                'return',
                pageAddress(
                    code === ''
                        ? { returned: '1' }
                        : { code: shownCode(code), returned: '1' },
                ),
            )
            return redirected(page.href)
        }
        return new Response(
            approvalPage(code, code === '' ? undefined : namedBy(code)),
            {
                headers: {
                    'content-type': 'text/html; charset=utf-8',
                    'cache-control': 'no-store',
                    'content-security-policy': "frame-ancestors 'none'",
                },
            },
        )
    },
    UNLISTED,
)

/** A 303 to `location`, never stored. */
function redirected(location: string): undefined {
    responseWritten('login').headers.set('cache-control', 'no-store')
    return response.redirect(location, 303)
}

/** 26.47 — abide's own approval page, for `code` typed and the login it names, if any. */
function approvalPage(code: string, login: DeviceLogin | undefined): string {
    const state =
        code === '' ? 'enter' : login === undefined ? 'ended' : login.state
    let body: string
    if (login === undefined)
        body = `<p data-device-approval-status>${
            state === 'enter'
                ? 'Enter the code the device shows you.'
                : 'That code has lapsed, was already used, or was never issued. Start the sign-in again on the device.'
        }</p>
<form method="get" action="${escapeAttribute(mounted(DEVICE_ADDRESS))}">
<label>Code <input data-device-approval-code name="code" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" required></label>
<button>Continue</button>
</form>`
    else {
        const seconds = Math.max(
            0,
            Math.round((Date.now() - login.startedAt) / 1000),
        )
        const hidden = `<input type="hidden" name="code" value="${escapeAttribute(shownCode(login.userCode))}">`
        body = `<p data-device-approval-status>${
            state === 'pending'
                ? 'Approve only a sign-in you started yourself, on a device you are using now.'
                : state === 'approved'
                  ? 'Approved. The device is signed in, and you can close this page.'
                  : 'Denied. The device was not signed in.'
        }</p>
<dl data-device-approval-request>
<dt>Code</dt><dd>${escapeText(shownCode(login.userCode))}</dd>
<dt>Asking</dt><dd>${escapeText(login.name)}</dd>
<dt>From</dt><dd>${escapeText(login.address ?? 'this server')}</dd>
<dt>Started</dt><dd>${seconds} seconds ago</dd>
</dl>${
            state === 'pending'
                ? `
<div data-device-approval-actions>
<form method="post" action="${escapeAttribute(mounted(DEVICE_APPROVE_ADDRESS))}">${hidden}<button>Approve</button></form>
<form method="post" action="${escapeAttribute(mounted(DEVICE_DENY_ADDRESS))}">${hidden}<button>Deny</button></form>
</div>`
                : ''
        }`
    }
    return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Approve a sign-in</title></head>
<body>
<main data-device-approval data-state="${state}">
<h1>Approve a sign-in</h1>
${body}
</main>
</body>
</html>
`
}

/** The handlers a device login is answered by, mounted among abide's own. */
export const DEVICE_MOUNTS = [
    mountedOwn(DEVICE_ADDRESS, 'device', pageHandler),
    mountedOwn(DEVICE_CODE_ADDRESS, 'deviceCode', startDeviceLogin, 'POST'),
    mountedOwn(DEVICE_TOKEN_ADDRESS, 'deviceToken', pollDeviceLogin, 'POST'),
    mountedOwn(DEVICE_REQUEST_ADDRESS, 'deviceRequest', requestHandler),
    mountedOwn(
        DEVICE_APPROVE_ADDRESS,
        'deviceApprove',
        decided('approved'),
        'POST',
    ),
    mountedOwn(DEVICE_DENY_ADDRESS, 'deviceDeny', decided('denied'), 'POST'),
] as const
