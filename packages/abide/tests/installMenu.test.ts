// 38.383 — THE MENU BAR AS AppKit BUILDS IT, asked with the key events a keyboard sends. AppKit is
// a Mac's alone, so the file runs there and nowhere else.

import { FFIType } from 'bun:ffi'
import { expect, test } from 'bun:test'

import { EVENT_MODIFIER } from '#server/EVENT_MODIFIER.ts'

const KEY_DOWN = 10

// THE REVERT: drop `unshiftedPlus` from `installMenu` — `=` picks nothing.
test.skipIf(process.platform !== 'darwin')(
    'a menu item on + is picked by = as well, and by nothing where it asks for Shift — 38.383',
    async () => {
        // Imported here: loading it loads AppKit.
        const { flagOf, nsString, objcClass, send, sendTyped } =
            await import('#server/appKit.ts')
        const { installMenu } = await import('#server/installMenu.ts')
        const picked: string[] = []
        const press = (key: string, typed: string, modifiers: number) => {
            installMenu(
                [
                    {
                        label: 'View',
                        items: [{ label: 'Zoom In', role: 'zoomIn', key }],
                    },
                ],
                (item) => picked.push(item.label),
                undefined,
            )
            const event = sendTyped(
                objcClass('NSEvent'),
                'keyEventWithType:location:modifierFlags:timestamp:windowNumber:context:characters:charactersIgnoringModifiers:isARepeat:keyCode:',
                [
                    FFIType.u64,
                    FFIType.f64,
                    FFIType.f64,
                    FFIType.u64,
                    FFIType.f64,
                    FFIType.i64,
                    FFIType.ptr,
                    FFIType.ptr,
                    FFIType.ptr,
                    FFIType.bool,
                    FFIType.u16,
                ],
                FFIType.ptr,
                KEY_DOWN,
                0,
                0,
                modifiers,
                0,
                0,
                null,
                nsString(typed),
                nsString(typed),
                false,
                24,
            ) as number
            const bar = send(
                send(objcClass('NSApplication'), 'sharedApplication'),
                'mainMenu',
            )
            flagOf(bar, 'performKeyEquivalent:', event)
            return picked.splice(0)
        }
        const { COMMAND, SHIFT } = EVENT_MODIFIER
        expect(press('cmd++', '=', COMMAND)).toEqual(['Zoom In'])
        expect(press('cmd++', '+', COMMAND | SHIFT)).toEqual(['Zoom In'])
        expect(press('cmd+shift++', '=', COMMAND)).toEqual([])
    },
)
