// The launcher's thread wakes the Linux window's main thread out of `g_main_context_iteration`
// (`gtkWindow`): GLib's default context is the process's, and its wakeup is safe from any thread.

import { dlopen, FFIType } from 'bun:ffi'

const GLIB = dlopen('libglib-2.0.so.0', {
    g_main_context_default: { args: [], returns: FFIType.ptr },
    g_main_context_wakeup: { args: [FFIType.ptr], returns: FFIType.void },
})

/** Wakes the main thread; the port is GLib's own context, which needs no number. */
export function wakeGtkWindow(_port: number): void {
    GLIB.symbols.g_main_context_wakeup(GLIB.symbols.g_main_context_default())
}
