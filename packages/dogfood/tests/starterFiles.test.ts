// THE STARTER THE HOME PAGE'S EDITOR SHOWS IS ITS SOURCE, and nothing a build leaves beside it: the whole
// of what this answers crosses to the browser on every visit.

import { expect, test } from 'bun:test'

import { starterFiles } from '../src/lib/starterFiles.server.ts'
import { STARTERS } from '../src/lib/STARTERS.ts'

// THE REVERT: drop `dist` from `LEFT_BESIDE`; each starter lists its executable, 79 MB read as text, and
// the server answers nobody else for the seconds that takes.
test.each(STARTERS.map((one) => one.name))(
    'the %s starter lists its source and nothing its build wrote',
    async (name) => {
        const files = await starterFiles({ name })
        const names = files.map((file) => file.name)
        expect(names).toContain('src/index.abide')
        expect(
            names.filter(
                (file) => !file.startsWith('src/') && file.includes('/'),
            ),
        ).toEqual([])
    },
)
