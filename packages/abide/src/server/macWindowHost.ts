// THE MAC'S WINDOW HOST (`windowThread`): AppKit's wait woken by a Mach port, the window over AppKit
// and WebKit, and the platform's notification permission.

import { openWakePort } from './appKitLoop.ts'
import { requestNotificationPermission } from './nativeNotifications.ts'
import { openNativeWindow } from './openNativeWindow.ts'
import type { WindowHost } from './windowThread.ts'

/** The Mac's window, as `windowThread` asks a platform's for it. */
export function macWindowHost(): WindowHost {
    return { openWakePort, openNativeWindow, requestNotificationPermission }
}
