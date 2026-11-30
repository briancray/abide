// 38.178 — the sheet shown while an update is checked for, on a real window in a child with no Dock
// icon: the window and every sheet on it are transparent, so nobody watching sees them.

import { expect, test } from 'bun:test'

import { spawned } from '@abide/harness/gate'

const WINDOW = `${import.meta.dir}/fixtures/updateChecker/window.ts`
const CHECKING = { text: 'Checking for Updates…', buttons: ['Cancel'], bars: 1 }
// Each step waits out a sheet opening or closing: longer than a test's default.
const TIMEOUT_MILLISECONDS = 45000

// THE REVERTS: the answer told whatever `checking` is, or told where any check is open, shows the
// cancelled read's answer as `staged`; no return where one is open reads the feed twice
// (`pickedAgain.reads` 2); the sheet left open is what `current` finds; and a sheet that prevents
// termination leaves `quitsAsked` at 0.
// The sheets shown on the screen of whoever runs the tests, as they are without `SheetHider`, are
// `mostVisible` 1.
test.skipIf(process.platform !== 'darwin')(
    'an update check shows a sheet until it finds something, is cancelled, or the app quits',
    async () => {
        const ran = await spawned(['bun', WINDOW], { deadline: 40000 })
        expect(ran.stderr).not.toContain('error')
        const { staged, ...found } = JSON.parse(ran.stdout.trim())
        expect({
            ...found,
            staged: { ...staged, buttons: staged.buttons.sort() },
        }).toEqual({
            checking: CHECKING,
            frontsAtOnce: 1,
            pickedAgain: { reads: 1, fronts: 2 },
            current: {
                text: 'Crm 1.0.0 is the latest version.',
                buttons: ['OK'],
                bars: 0,
            },
            cancelled: 'none',
            staleAnswer: CHECKING,
            staged: {
                text: 'Crm 1.1.0 is ready. Restart to install it now?',
                buttons: ['Cancel', 'OK'],
                bars: 0,
            },
            restarts: 1,
            lateAnswer: 'none',
            refused: {
                text: 'The update was refused: not signed.',
                buttons: ['OK'],
                bars: 0,
            },
            quitsAsked: 1,
            mostVisible: 0,
        })
    },
    TIMEOUT_MILLISECONDS,
)
