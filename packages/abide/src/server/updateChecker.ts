import { FFIType } from 'bun:ffi'

import {
    blockOnce,
    created,
    type Id,
    nsString,
    send,
    sendFlag,
    sendNumber,
    sendPair,
} from './appKit.ts'
import { ask } from './ask.ts'
import type { Checked, Staged } from './NativeUpdater.ts'

const BAR_WIDTH = 230
const BAR_HEIGHT = 20
// NSProgressIndicatorStyleBar.
const BAR_STYLE = 0

/**
 * What picking the `update` role does. 38.145 — a staged update is installed by restarting; with
 * none, the feed is read now and the person told what it found, in a sheet on `window` (38.178).
 */
export function updateChecker(
    window: Id,
    appName: string,
    version: string,
    updates: { readonly staged: Staged | undefined; check(): Promise<Checked> },
    front: () => void,
    restart: () => void,
): () => void {
    // The check whose sheet is open. A symbol, as a later alert can take the address of a released one.
    let checking: symbol | undefined
    const tell = (
        message: string,
        cancellable = false,
        answered?: (accepted: boolean) => void,
    ): void => ask(window, nsString(message), cancellable, answered)
    return () => {
        if (updates.staged !== undefined) return restart()
        front()
        if (checking !== undefined) return
        const check = Symbol()
        checking = check
        const closeSheet = checkingSheet(window, () => {
            checking = undefined
        })
        void updates.check().then((checked) => {
            // 38.178 — cancelled, and perhaps checked again since.
            if (checking !== check) return
            closeSheet()
            front()
            if (checked.outcome === 'current')
                tell(`${appName} ${version} is the latest version.`)
            else if (checked.outcome === 'unreachable')
                tell(`Updates could not be checked. ${checked.reason}.`)
            // 38.143 — reported by the launcher's thread, which read it.
            else if (checked.outcome === 'refused')
                tell(`The update was refused: ${checked.reason}.`)
            else
                tell(
                    `${appName} ${checked.staged.version} is ready. Restart to install it now?`,
                    true,
                    (accepted) => {
                        if (accepted) restart()
                    },
                )
        })
    }
}

/**
 * 38.178 — the sheet shown on `window` while the feed is read, answering what closes it; `closed`
 * hears it close, whether by that or by its Cancel button.
 */
function checkingSheet(window: Id, closed: () => void): () => void {
    const panel = created('NSAlert')
    send(panel, 'setMessageText:', nsString('Checking for Updates…'))
    send(panel, 'addButtonWithTitle:', nsString('Cancel'))
    const bar = created('NSProgressIndicator')
    sendNumber(bar, 'setStyle:', BAR_STYLE)
    sendFlag(bar, 'setIndeterminate:', true)
    sendPair(bar, 'setFrameSize:', BAR_WIDTH, BAR_HEIGHT)
    send(panel, 'setAccessoryView:', bar)
    // The panel holds it now.
    send(bar, 'release')
    send(bar, 'startAnimation:', null)
    const sheet = send(panel, 'window')
    // A download can keep the sheet open for minutes, and an alert's window refuses Quit.
    sendFlag(sheet, 'setPreventsApplicationTerminationWhenModal:', false)
    send(
        panel,
        'beginSheetModalForWindow:completionHandler:',
        window,
        blockOnce([FFIType.i64], () => {
            send(bar, 'stopAnimation:', null)
            send(panel, 'release')
            closed()
        }),
    )
    return () => void send(window, 'endSheet:', sheet)
}
