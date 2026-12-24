import { FFIType } from 'bun:ffi'

import { type Id, objcClass, send, sendTyped, stringOf } from './appKit.ts'
import { appOf } from './appOf.ts'
import { opened } from './opened.ts'

/**
 * Brings the `.app` `executable` is inside to the front where another process of it is already open,
 * and answers whether one was. 38.362.
 */
export function frontedRunning(
    executable: string,
    // Through `open`, so the app hears a reopen and shows a window it had closed (38.173).
    front: (bundle: string) => void = opened,
): boolean {
    const bundle = appOf(executable)
    if (bundle === undefined || !isOpen(bundle)) return false
    front(bundle)
    return true
}

// ASKED OF THE PLATFORM, not of `server.json`: an app connected elsewhere, or still on its launcher,
// serves nothing (38.280), and a command of the same executable (`mcp`) runs with no window.
function isOpen(bundle: string): boolean {
    const running = send(
        send(objcClass('NSWorkspace'), 'sharedWorkspace'),
        'runningApplications',
    )
    const count = Number(sendTyped(running, 'count', [], FFIType.u64))
    for (let index = 0; index < count; index += 1) {
        const application = sendTyped(
            running,
            'objectAtIndex:',
            [FFIType.u64],
            FFIType.ptr,
            index,
        ) as Id
        const pid = sendTyped(application, 'processIdentifier', [], FFIType.i32)
        if (
            pid !== process.pid &&
            stringOf(send(send(application, 'bundleURL'), 'path')) === bundle
        )
            return true
    }
    return false
}
