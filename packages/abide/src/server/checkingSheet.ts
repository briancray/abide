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

const BAR_WIDTH = 230
const BAR_HEIGHT = 20
// NSProgressIndicatorStyleBar.
const BAR_STYLE = 0

/**
 * 38.178 — the sheet shown on `window` while the feed is read, answering what closes it; `closed`
 * hears it close, whether by that or by its Cancel button.
 */
export function checkingSheet(window: Id, closed: () => void): () => void {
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
