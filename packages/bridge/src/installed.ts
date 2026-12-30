// WHERE INSTALL PUT WHAT THE HANDLER USES, and how the handler reaches it: a leaf both read, since the
// handler is bundled into one file and carries none of what builds it.

import { APP_NAME } from './APP_NAME.ts'

/** What the desktop knows the bridge's handler by: its bundle on macOS, its app model id on Windows. */
export const IDENTIFIER = 'abide.bridge'

/** The variables a notification's words are handed over in, never written into a script. */
export const NOTICE_VARIABLES = {
    title: 'ABIDE_BRIDGE_NOTICE_TITLE',
    address: 'ABIDE_BRIDGE_NOTICE_ADDRESS',
    body: 'ABIDE_BRIDGE_NOTICE_BODY',
    icon: 'ABIDE_BRIDGE_NOTICE_ICON',
} as const

/** The app install writes into `directory`, on macOS. */
export function appIn(directory: string): string {
    return `${directory}/${APP_NAME}.app`
}

/** The bridge's icon install writes into `directory`, which a notification about a site with none has. */
export function iconIn(directory: string): string {
    return `${directory}/icon.png`
}

/** Where the handler keeps the icon of `site` in `directory`: kept, since a desktop reads it as it shows it. */
export function siteIconIn(directory: string, site: string): string {
    return `${directory}/icons/${Bun.hash(site).toString(36)}.png`
}
