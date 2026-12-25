// The launcher's thread wakes the Windows window's main thread out of `GetMessageW` (`win32Window`)
// by posting to its message-only window, whose handle is the port.

import { dlopen, FFIType, type Pointer } from 'bun:ffi'

const USER32 = dlopen('user32.dll', {
    PostMessageW: {
        args: [FFIType.ptr, FFIType.u32, FFIType.u64, FFIType.i64],
        returns: FFIType.i32,
    },
})

// WM_APP: a message of the app's own, which the window's procedure leaves to Windows.
const WAKE = 0x8000

/** Wakes the main thread, so it takes what was posted to it. */
export function wakeWin32Window(port: number): void {
    USER32.symbols.PostMessageW(port as unknown as Pointer, WAKE, 0n, 0n)
}
