// 38.4, 38.11 — A KEPT CHECKER HEALS ITSELF: one whose project moved is closed and another opened,
// and one a question threw from is dropped, so `abide dev` and `abide lsp` each just ask for a live
// one. Asserted on the WORK — how many checkers were opened and closed — over a stand-in for
// `openChecker`, so nothing here spawns a checker or boots either server.

import { afterAll, expect, test } from 'bun:test'

import type { AppChecker } from '#compiler/compileApp.ts'
import { KeptChecker } from '#compiler/KeptChecker.ts'

import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

afterAll(removeTemporaryModules)

/** An opener of stand-in checkers, counting each opened and closed, and every move each was told. */
function opener(): {
    open: (root: string) => Promise<AppChecker>
    opened: number
    closed: number
    stale: boolean
    seen: (string | undefined)[]
} {
    const counts = {
        opened: 0,
        closed: 0,
        stale: false,
        seen: [] as (string | undefined)[],
        open: async (root: string): Promise<AppChecker> => {
            counts.opened += 1
            return {
                root,
                session: undefined as unknown as AppChecker['session'],
                saw: (path) => void counts.seen.push(path),
                layout: () => Promise.reject(new Error('unasked')),
                current: () => !counts.stale,
                close: async () => {
                    counts.closed += 1
                },
            }
        },
    }
    return counts
}

// THE REVERT: answer the kept checker from `live` without asking `current`; the second ask gets the
// stale one back, 1 opened where 2 are due and none closed.
test('a checker whose project moved is closed and another opened — 38.4', async () => {
    const counts = opener()
    const kept = new KeptChecker(temporaryModule({}), () => {}, counts.open)
    try {
        const first = await kept.live()
        expect(await kept.live()).toBe(first)
        counts.stale = true
        const second = await kept.live()
        counts.stale = false
        expect(second).not.toBe(first)
        expect({ opened: counts.opened, closed: counts.closed }).toEqual({
            opened: 2,
            closed: 1,
        })
    } finally {
        await kept.close()
    }
})

// THE REVERT: drop the `drop()` in `run`'s catch; the next question is asked of the checker that
// threw, 1 opened where 2 are due.
test('a checker a question threw from is dropped, and the next opens another — 38.11', async () => {
    const counts = opener()
    const kept = new KeptChecker(temporaryModule({}), () => {}, counts.open)
    try {
        const failed = await kept.live()
        await expect(
            kept.run(async () => {
                throw new Error('the checker died')
            }),
        ).rejects.toThrow('the checker died')
        expect(counts.closed).toBe(1)
        expect(await kept.run(async (checker) => checker)).not.toBe(failed)
        expect(counts.opened).toBe(2)
    } finally {
        await kept.close()
    }
})

// THE REVERT: drop the checker's `saw` from `KeptChecker.saw`; the move is heard and the checker is
// never told, `[]` where the path is due.
test('a move is told to the checker before whoever asked to hear it — 38.4', async () => {
    const counts = opener()
    let heard = 0
    const root = temporaryModule({})
    const kept = new KeptChecker(root, () => void (heard += 1), counts.open)
    try {
        await kept.live()
        kept.saw(`${root}/index.abide`)
        await kept.live()
        expect({ seen: counts.seen, heard }).toEqual({
            seen: [`${root}/index.abide`],
            heard: 1,
        })
    } finally {
        await kept.close()
    }
})

// A WATCHER HEARS A COPY'S SOURCE AS WELL AS A WRITE on macOS — a build copying every file under
// `public` reports each as renamed — so a file heard for the first time is a move only where it
// changed after it was watched. Asserted on the moves that reached `heard`: the copies none, the
// write one. THE REVERT, run: answer `true` from `moved` for a path not heard before; the copies
// are moves, afterCopies 2 where 0 is due.
test('a file only copied is no move, and one written after it was watched is — 38.4', async () => {
    const root = temporaryModule({
        'public/one.txt': 'one',
        'public/two.txt': 'two',
    })
    // Older than the watcher, as an app's files are when `abide dev` starts.
    await Bun.sleep(20)
    let heard = 0
    const kept = new KeptChecker(root, () => void (heard += 1), opener().open)
    try {
        const out = temporaryModule({})
        await Bun.write(`${out}/one.txt`, Bun.file(`${root}/public/one.txt`))
        await Bun.write(`${out}/two.txt`, Bun.file(`${root}/public/two.txt`))
        await Bun.sleep(200)
        const afterCopies = heard
        await Bun.write(`${root}/public/one.txt`, 'one, again')
        await Bun.sleep(200)
        expect({ afterCopies, afterWrite: heard > afterCopies }).toEqual({
            afterCopies: 0,
            afterWrite: true,
        })
    } finally {
        await kept.close()
    }
})

// 38.255 — A FILE ABIDE WRITES INTO THE BUILD DIRECTORY IS NOT A MOVE, where the root is the package
// and the build directory stands inside it; a source written beside it still is. THE REVERT: drop the
// build directory's early return in `watch`; the declaration a compile writes is heard, 2 moves
// where none are due, and `abide dev` replaced its worker half a second after a fresh start.
test('a write into the build directory is not heard as a move, and a source write is — 38.255', async () => {
    const root = temporaryModule({ 'package.json': '{}' })
    // Past the fixture's own writes, which a watcher started in the same instant can still report.
    await Bun.sleep(100)
    let heard = 0
    const kept = new KeptChecker(root, () => void (heard += 1), opener().open)
    try {
        await Bun.write(`${root}/.abide/types/config.d.ts`, 'export {}\n')
        await Bun.sleep(300)
        const fromBuild = heard
        await Bun.write(`${root}/page.abide`, '<main>moved</main>')
        for (let waited = 0; heard === fromBuild && waited < 3000; waited += 50)
            await Bun.sleep(50)
        expect({ fromBuild, fromSource: heard > fromBuild }).toEqual({
            fromBuild: 0,
            fromSource: true,
        })
    } finally {
        await kept.close()
    }
})

// 38.278 — A SAVE UNDER THE OTHER BUILD'S DIRECTORY IS NO MOVE to the build that does not hold it, and
// one beside it still is. THE REVERT: drop the caller's directories from `ignored` in the constructor;
// the native file is heard, `native` true where false is due.
test('a write under a directory the caller ignores is not heard, and a shared one is — 38.278', async () => {
    const root = temporaryModule({
        'index.abide': '<p>shared</p>',
        'native/only.abide': '<p>native</p>',
    })
    await Bun.sleep(100)
    let heard = 0
    const kept = new KeptChecker(root, () => void (heard += 1), opener().open, [
        `${root}/native`,
    ])
    try {
        await Bun.write(`${root}/native/only.abide`, '<p>native, again</p>')
        await Bun.sleep(200)
        const native = heard > 0
        await Bun.write(`${root}/index.abide`, '<p>shared, again</p>')
        await Bun.sleep(200)
        expect({ native, shared: heard > 0 }).toEqual({
            native: false,
            shared: true,
        })
    } finally {
        await kept.close()
    }
})
