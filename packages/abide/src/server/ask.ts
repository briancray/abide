import { FFIType } from 'bun:ffi'

import {
    blockOnce,
    created,
    type Id,
    nsString,
    objcClass,
    send,
    sendPair,
    stringOf,
} from './appKit.ts'

/**
 * 38.178 — an `NSAlert` with `message`, a sheet on `window`; `answered` hears whether it was
 * accepted, and what its field holds where it has one — given `field`, its text to start with.
 */
export function ask(
    window: Id,
    message: Id,
    cancellable: boolean,
    answered: (accepted: boolean, text: string) => void = () => {},
    field?: string,
): void {
    const panel = created('NSAlert')
    send(panel, 'setMessageText:', message)
    send(panel, 'addButtonWithTitle:', nsString('OK'))
    if (cancellable) send(panel, 'addButtonWithTitle:', nsString('Cancel'))
    const input =
        field === undefined
            ? null
            : send(
                  objcClass('NSTextField'),
                  'textFieldWithString:',
                  nsString(field),
              )
    if (input !== null) {
        sendPair(input, 'setFrameSize:', 260, 24)
        send(panel, 'setAccessoryView:', input)
        send(panel, 'layout')
        send(send(panel, 'window'), 'setInitialFirstResponder:', input)
    }
    send(
        panel,
        'beginSheetModalForWindow:completionHandler:',
        window,
        // NSAlertFirstButtonReturn.
        blockOnce([FFIType.i64], (response: bigint) =>
            answered(
                Number(response) === 1000,
                input === null ? '' : stringOf(send(input, 'stringValue')),
            ),
        ),
    )
}
