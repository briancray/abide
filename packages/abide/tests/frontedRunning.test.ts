// 38.362 — THE APP'S NAME TYPED WHILE THE APP IS OPEN brings the open one to the front. The Finder
// stands in for the open app: it is always running, from one path.

import { expect, test } from 'bun:test'

// THE REVERT: answer `false` from `isOpen`; the Finder is not found, and nothing is brought forward.
test.skipIf(process.platform !== 'darwin')(
    'an app already open is brought to the front, and one that is not is left alone — 38.362',
    async () => {
        // Imported here: it opens AppKit, which stands on a Mac alone.
        const { frontedRunning } = await import('#server/frontedRunning.ts')
        const fronted: string[] = []
        const front = (bundle: string): void => {
            fronted.push(bundle)
        }
        const finder = '/System/Library/CoreServices/Finder.app'
        expect(frontedRunning(`${finder}/Contents/MacOS/Finder`, front)).toBe(
            true,
        )
        expect(fronted).toEqual([finder])

        expect(
            frontedRunning('/Applications/None.app/Contents/MacOS/none', front),
        ).toBe(false)
        expect(frontedRunning('/usr/local/bin/none', front)).toBe(false)
        expect(fronted).toEqual([finder])
    },
)
