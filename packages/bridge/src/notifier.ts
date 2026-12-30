// WHAT THE VISITOR IS NOTIFIED OF, out of the lines a bridge a link opened says: each under the site it is
// about, one at a time, and a connection lost only once it has stayed lost (44.150, 44.151). Every line
// reaches the log whatever is shown (`opened.ts`).

/**
 * One notification: what it is about, and what happened. `address` is the site's host where `title` is
 * the name it gives itself, which could be any other's.
 */
export type Notice = {
    title: string
    address: string | undefined
    body: string
}

/** How long a connection stays lost before the visitor is told: a redial mostly takes under a second. */
const LOST_MILLISECONDS = 5_000

// As every release a link can name says them, naming the host or not.
const LOST = /^Lost .*Reconnecting…$/
const RECONNECTED = /^Reconnected\b/

/** `line` as a notification about `host`, which a bridge writes ahead of what it says, by its app's `name`. */
export function noticeOf(
    line: string,
    host: string,
    name: string | undefined,
): Notice {
    const prefix = `${host}: `
    return {
        title: name ?? host,
        address: name === undefined ? undefined : host,
        body: line.startsWith(prefix) ? line.slice(prefix.length) : line,
    }
}

/**
 * Shows notices with `post`, coalesced: one at a time, and one arriving while another shows replaces any
 * still waiting, so a burst on the bridge's stderr is never read at its pace. A lost connection is held
 * for `lostMilliseconds` and dropped where anything is said within them, and its return is shown only
 * where its loss was.
 */
export function notifier(
    post: (notice: Notice) => Promise<void>,
    lostMilliseconds: number = LOST_MILLISECONDS,
): { show(notice: Notice): void; settled(): Promise<void> } {
    let waiting: Notice | undefined
    let showing: Promise<void> | undefined
    let held: ReturnType<typeof setTimeout> | undefined
    let saidLost = false
    async function drain(): Promise<void> {
        while (waiting !== undefined) {
            const notice = waiting
            waiting = undefined
            await post(notice)
        }
        showing = undefined
    }
    function display(notice: Notice): void {
        waiting = notice
        showing ??= drain()
    }
    return {
        show(notice) {
            clearTimeout(held)
            if (LOST.test(notice.body)) {
                held = setTimeout(() => {
                    saidLost = true
                    display(notice)
                }, lostMilliseconds)
                return
            }
            if (RECONNECTED.test(notice.body)) {
                if (!saidLost) return
                saidLost = false
            }
            display(notice)
        },
        async settled() {
            clearTimeout(held)
            await showing
        },
    }
}
