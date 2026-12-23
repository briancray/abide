// 44.69 — THIS BROWSER'S PAIRING WITH A BRIDGE, and the click that pairs one, read off
// `/__abide/pairing`, the handler abide mounts (44.67), so an app writes neither the handler nor the
// click.
//
// 44.75 — READ ONCE, THEN FOLLOWED over the mux the page already holds, which sends a refresh
// whenever the pairing changes or its code expires (18.36) — so watching a pairing for the life of
// a page holds no http connection. ONE COPY PER PAGE, however many `pairing` read it: a follow is one
// per handler and args (18.3), and it ends with the last reader (44.73).
//
// THE CLICK OPENS AN `abide-bridge:` LINK, and a browser cannot say whether a link of a scheme opened
// anything. The app that opens it taking focus blurs the page, so a click that blurs nothing and pairs
// nothing within `PAIR_WAIT` had no app to open it, and `step` offers the command that installs one
// (44.71). `step` is the WHOLE of where the pairing stands — offline, unreachable, slow, paired — so a
// page renders one arm per step and decides none of it (53.41).
//
// PURE at import, for `health`'s reason: an app that never names `pairing` does not ship it.

import { PAIRING_ADDRESS } from './ADDRESSES.ts'
import { answered, answerOf } from './answerOf.ts'
import type { BridgeStatus } from './BridgeStatus.ts'
import { copyToClipboard } from './copyToClipboard.ts'
import type { Failed } from './Failed.ts'
import { isServer } from './isServer.ts'
import { mounted } from './mount.ts'
import { MUX_FOLLOWS } from './MUX_FOLLOWS.ts'
import { online } from './online.ts'
import { onPrincipalRotated } from './principalRotated.ts'
import { cellOf } from './reactive/cellShape.ts'
import { reactive } from './reactive/index.ts'
import type { Reactive } from './reactive/Reactive.ts'
import { collectWatches, owned, unowned, watch } from './reactive/watch.ts'
import { rpcRequest } from './rpcRequest.ts'

/** How long a click waits for the page to blur, or the bridge to pair, before offering the install. */
const PAIR_WAIT = 2500
/** How long `copied` holds once the install command is on the clipboard. */
const COPIED_FOR = 1200
/** 53.48 — how long connecting lasts before the step is `slow`, where `slowAfter` is not given. */
const SLOW_AFTER = 8000

/** Where a pairing stands, as the one thing a page shows for it (53.41). */
export type PairingStep =
    | 'connecting'
    | 'slow'
    | 'offline'
    | 'unavailable'
    | 'click'
    | 'waiting'
    | 'install'
    | 'paired'

/** What the click offers while the bridge is reachable and not paired. */
type Asked = 'click' | 'waiting' | 'install'

/** What a read of `/__abide/pairing` fails with: it declares no refusal, so the transport's (16.8). */
type PairingStatus = Reactive<
    BridgeStatus | undefined,
    BridgeStatus | undefined,
    Failed<'HttpError', undefined>
>

/** This browser's pairing with a bridge, and the click that pairs one. */
export function pairing(
    options: {
        /** 53.48 — milliseconds of connecting before the step is `slow`. `8000` by default. */
        slowAfter?: number | undefined
    } = {},
): {
    /** The bridge's pairing as this browser last read it. */
    status: PairingStatus
    /** 53.41 — where the pairing stands, for the page to show. */
    step: Reactive<PairingStep>
    /** 44.72 — whether the install command was just copied, true for 1200 ms. */
    copied: Reactive<boolean>
    /** 44.70 — opens the bridge's pairing link, where `status` holds one. */
    start: () => void
    /** 44.131 — opens the link as `start` does, asking the visitor which agent to pair again. */
    change: () => void
    /** 44.102 — reads the pairing again, over a read in flight. */
    retry: () => void
    /** 44.72 — copies the bridge's install command to the clipboard. */
    copyInstall: () => Promise<void>
    /** 44.73 — stops reading and following the pairing. */
    stop: () => void
    /** 44.73 — stops it, as `stop` does, where it is held with `using`. */
    [Symbol.dispose]: () => void
} {
    // 44.69 — A SERVER HOLDS `undefined`, AND NOTHING IN FLIGHT: the copy is the browser's, and with
    // no read there is no sink for a render to hold open (3.4), where a read in flight would be one.
    const read = isServer() ? undefined : readPairing()
    // 44.73 — WHAT IS BUILT HERE STOPS WITH `stop`, collected rather than listed: the watch
    // writing the status, the watch timing `copied` out that ends the install step. `stop` is
    // then handed to whatever owns this call, so a setup's dispose runs it, and a `pairing` built
    // anywhere else — a click handler — is stopped by its caller. A server's request already owns
    // all of it (12.5), so nothing is collected there to be stopped twice.
    const stops: (() => void)[] = []
    const previous = read === undefined ? undefined : collectWatches(stops)
    let built: ReturnType<typeof setUp>
    try {
        built = setUp(read, options.slowAfter ?? SLOW_AFTER)
    } finally {
        if (read !== undefined) collectWatches(previous)
    }
    const { status, step, asked, slow, copied } = built
    let waiting: ReturnType<typeof setTimeout> | undefined
    let onBlur: (() => void) | undefined
    const stopWaiting = (): void => {
        clearTimeout(waiting)
        waiting = undefined
        if (onBlur !== undefined) window.removeEventListener('blur', onBlur)
        onBlur = undefined
    }
    let disposed = false
    const stop = (): void => {
        if (disposed) return
        disposed = true
        read?.release()
        stopWaiting()
        for (const stopOne of stops) stopOne()
    }
    owned(stop)
    // 44.70, 44.71.
    const open = (asking: string): void => {
        const link = status.peek()?.link
        if (link === undefined || disposed) return
        stopWaiting()
        asked.set('waiting')
        let blurred = false
        const blur = (): void => {
            blurred = true
        }
        onBlur = blur
        window.addEventListener('blur', blur, { once: true })
        location.assign(`${link}${asking}`)
        waiting = setTimeout(() => {
            stopWaiting()
            // Paired already: a reconnect that opened no app leaves the old bridge answering.
            asked.set(blurred || status.peek()?.paired ? 'click' : 'install')
        }, PAIR_WAIT)
    }
    return {
        status,
        step,
        copied,
        start: () => open(''),
        // 44.131.
        change: () => open('&choose=1'),
        // 44.102 — the pairing asked for again, over a read in flight that is taking too long.
        retry() {
            slow.set(false)
            read?.copy.refresh()
        },
        // 44.72.
        async copyInstall() {
            const install = status.peek()?.install
            if (install === undefined) return
            // 44.72, 53.22 — a page served over plain http copies too.
            if ((await copyToClipboard(install)) && !disposed) copied.set(true)
        },
        // 44.73.
        stop,
        [Symbol.dispose]: stop,
    }
}

/** A pairing's values over `read`, the page's copy, or over nothing on a server. */
function setUp(
    read: ReturnType<typeof readPairing> | undefined,
    slowAfter: number,
): {
    status: PairingStatus
    step: Reactive<PairingStep>
    asked: Reactive<Asked>
    slow: Reactive<boolean>
    copied: Reactive<boolean>
} {
    // 44.69 — A VALUE EACH READ OF THE COPY IS WRITTEN INTO, not a derivation of it. It opens on
    // `undefined` (4.15), so a page's arm for no status yet is the one it paints; the first read is a
    // load written into it (4.2), busy over that `undefined` until it settles, which is what `await
    // status` waits for; and a read that failed is a write refused (4.10) — its failure is `error()`,
    // what is held goes on being served (2.3), and no read of `status` throws. A derivation answering
    // the copy read `NotLanded` in flight, which left a template expression empty (32.23), and threw
    // the failure out of every read outside an `.error()` arm (2.2).
    const status: PairingStatus = reactive<BridgeStatus | undefined>(undefined)
    // 38.199 — named for the load `settled` waits on, as the copy below is.
    cellOf(status).label = 'pairing.status'
    if (read !== undefined) {
        const { copy } = read
        status.set(
            new Promise<BridgeStatus>((settle, fail) => {
                copy.then(settle, fail)
            }),
        )
        watch(() => {
            const failure = copy.error()
            if (failure !== undefined) status.set(Promise.reject(failure))
            else if (copy.ready()) status.set(copy.get())
        })
    }
    const asked = reactive<Asked>('click')
    // 44.72 — `false` again `COPIED_FOR` after a copy, and that is what ends the install step. The
    // timer is the watch's, so a stop clears it with the watch (44.73).
    const copied = reactive(false)
    watch([copied], () => {
        if (!copied.peek()) {
            asked.set('click')
            return
        }
        const timer = setTimeout(() => copied.set(false), COPIED_FOR)
        return () => clearTimeout(timer)
    })
    // 53.48 — connecting for longer than `slowAfter`. A server is never slow: it renders `connecting`.
    const slow = reactive(false)
    if (read !== undefined)
        watch(() => {
            const connecting = status.get() === undefined && !status.error()
            if (!connecting) {
                slow.set(false)
                return
            }
            const timer = setTimeout(() => slow.set(true), slowAfter)
            return () => clearTimeout(timer)
        })
    // 53.49 — no network is said before anything else, since nothing below it can change until it
    // returns.
    const step = reactive((): PairingStep => {
        if (!online.get()) return 'offline'
        if (status.error() !== undefined) return 'unavailable'
        const value = status.get()
        if (value === undefined) return slow.get() ? 'slow' : 'connecting'
        if (value.paired) return 'paired'
        return asked.get()
    })
    return { status, step, asked, slow, copied }
}

/** The page's one copy of its pairing, and how many `pairing` read it. */
let reading:
    | {
          copy: Reactive<BridgeStatus>
          readers: number
          aborted: AbortController
      }
    | undefined
// Whether a sign-in in any tab reads the pairing again (26.24): heard once a page reads one.
let listening = false

/**
 * The page's copy of `/__abide/pairing` — made by the first reader, released by the last — and what
 * releases this reader's hold on it.
 */
function readPairing(): {
    copy: Reactive<BridgeStatus>
    release: () => void
} {
    if (reading === undefined) {
        const address = mounted(PAIRING_ADDRESS)
        const aborted = new AbortController()
        // UNOWNED: it outlives the reader that made it, and ends with the last one.
        const copy: Reactive<BridgeStatus> = unowned(() =>
            reactive(async () => {
                // 44.73 — a refresh the follow sends after the last reader went reads nothing.
                if (aborted.signal.aborted) return copy.peek() as BridgeStatus
                // 44.74 — no tools: the server's `ABIDE_BRIDGE_TOOLS` decides what a pairing grants.
                const request = rpcRequest('GET', address, undefined)
                const answer = await answerOf(request, false, aborted.signal)
                if (answer.ok && !aborted.signal.aborted)
                    MUX_FOLLOWS.follow?.(
                        address,
                        undefined,
                        answer.version,
                        answer.life,
                        () => copy,
                    )
                return answered(answer, request) as BridgeStatus
            }),
        )
        cellOf(copy).label = 'pairing'
        reading = { copy, readers: 0, aborted }
        // 44.34 — WHOEVER SIGNS IN AT THE BROWSER IS THE PAIRING READ FROM THEN ON: the mux reopens
        // as them (18.25), and the copy reads the pairing again as them — with everything else the
        // tab holds where the sign-in was not a `GET` (26.24).
        if (!listening) {
            listening = true
            onPrincipalRotated((everything) => {
                if (!everything) reading?.copy.refresh()
            }, true)
        }
    }
    const held = reading
    held.readers += 1
    let released = false
    return {
        copy: held.copy,
        release() {
            if (released) return
            released = true
            held.readers -= 1
            if (held.readers > 0 || reading !== held) return
            reading = undefined
            held.aborted.abort()
            MUX_FOLLOWS.unfollow?.(mounted(PAIRING_ADDRESS), undefined)
        },
    }
}
