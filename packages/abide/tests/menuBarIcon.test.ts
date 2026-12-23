// 38.166, 38.353 — WHICH PUBLIC FILE THE MENU BAR EXTRA IS DRAWN FROM, in the built app and in the window
// `abide dev --macos` opens beside it.

import { afterAll, expect, test } from 'bun:test'
import { rm } from 'node:fs/promises' // bun has no recursive removal of its own

import { menuBarIcon } from '#server/windowThread.ts'
import { DEV_MENU_BAR_ICONS } from '#shared/NATIVE_FILES.ts'

const DIRECTORY = `${Bun.env.TMPDIR ?? '/tmp'}/abide-menu-bar-icon-${process.pid}`
afterAll(() => rm(DIRECTORY, { recursive: true, force: true }))

/** A published file each of `names` answers at, holding its own name. */
async function publishing(...names: string[]): Promise<Map<string, string>> {
    const published = new Map<string, string>()
    for (const name of names) {
        await Bun.write(`${DIRECTORY}/${name}`, name)
        published.set(name, `${DIRECTORY}/${name}`)
    }
    return published
}

const drawn = async (
    icon: ReturnType<typeof menuBarIcon>,
): Promise<string | undefined> => {
    const found = await icon
    return found && `${new TextDecoder().decode(found.bytes)} ${found.template}`
}

// THE REVERT: put the dev file in `MENU_BAR_ICONS`, and the built app draws it too.
test('the dev icon is drawn by abide dev’s window alone — 38.166, 38.353', async () => {
    const all = await publishing(
        'icon-menubar-dev.png',
        'icon-menubar.png',
        'icon.png',
    )
    expect(await drawn(menuBarIcon(all))).toBe('icon-menubar.png true')
    expect(await drawn(menuBarIcon(all, DEV_MENU_BAR_ICONS))).toBe(
        'icon-menubar-dev.png true',
    )
    const without = await publishing('icon.png')
    expect(await drawn(menuBarIcon(without, DEV_MENU_BAR_ICONS))).toBe(
        'icon.png false',
    )
})
