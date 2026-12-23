// Apart from `windowThread` so it is read with no AppKit loaded: a test of it runs on every platform,
// where importing `windowThread` opens the Objective-C runtime.

import { MENU_BAR_ICONS, type MenuBarIcons } from '#shared/NATIVE_FILES.ts'

import type { MenuBarIcon } from './menuBarExtra.ts'

/**
 * 38.166 — what the menu bar extra is drawn from: the first of `icons` the app publishes — the public
 * `/icon-menubar.png` as a template the platform tints, else `/icon.png` as it is — else nothing.
 */
export async function menuBarIcon(
    published: Map<string, string>,
    icons: MenuBarIcons = MENU_BAR_ICONS,
): Promise<MenuBarIcon | undefined> {
    for (const [address, template] of icons) {
        const path = published.get(address.slice(1))
        if (path !== undefined)
            return { bytes: await Bun.file(path).bytes(), template }
    }
    return undefined
}
