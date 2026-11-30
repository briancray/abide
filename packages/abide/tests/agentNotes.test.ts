// 38.195-38.197 — AN APP'S NOTES FOR AN AGENT, checked as an author checks them: the CLI spawned over a
// fixture app whose `AGENTS.md` an earlier scaffold wrote and the app then added to. `before.md` is the
// scaffold's notes from before handlers were named `.handler.ts`, with the app's own lines among them.

import { afterAll, expect, test } from 'bun:test'

import { spawned } from '@abide/harness/gate'

import { paragraphsOf } from '#compiler/agentNotes.ts'
import { ABIDE_DIRECTORY } from '#server/ABIDE_DIRECTORY.ts'

import { BIN } from './builtApp.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

const BEFORE = await Bun.file(
    new URL('./fixtures/agentNotes/before.md', import.meta.url),
).text()

// The lines of `before.md` that open a paragraph an earlier scaffold wrote. Line 14, the app's own,
// sits between them, as do `bun run seed` (25), a handler line reworded for the app (37), and a
// fence holding a scaffold line word for word (57).
const RESTATED_LINES = [3, 6, 9, 11, 18, 26, 27, 31, 34, 38, 42, 49]

function fixtureApp(notes: string): string {
    return temporaryModule({
        'package.json': JSON.stringify({ name: 'ledger', type: 'module' }),
        'src/index.abide': '<main>home</main>',
        'AGENTS.md': notes,
    })
}

const abide = (app: string, ...words: string[]) =>
    spawned(['bun', BIN, ...words], { cwd: app })

afterAll(removeTemporaryModules)

// 38.196, 38.197 — EVERY PARAGRAPH WORD FOR WORD THE SCAFFOLD'S, AND NO OTHER, a warning, which
// leaves the exit alone (38.32). THE REVERT: drop `agentNoteFindings` from `check` in bin/abide.ts,
// and no line is warned at; drop the fence branch from `paragraphsOf`, and line 57 is warned at too.
test('abide check warns at each paragraph AGENTS.md restates of abide — 38.196, 38.197', async () => {
    const app = fixtureApp(BEFORE)
    const checked = await abide(app, 'check')
    const warned: number[] = []
    for (const match of checked.stdout.matchAll(
        /^AGENTS\.md:(\d+):1 - warning: .*RULEBOOK 38\.196\.$/gm,
    ))
        warned.push(Number(match[1]))
    expect(warned).toEqual(RESTATED_LINES)
    expect(checked.exitCode).toBe(0)
}, 30_000)

// 38.196 — WHAT THE SCAFFOLD WRITES NOW, AND THE APP'S OWN LINES, draw no warning: the pointer to
// `ABIDE.md` is in an earlier scaffold's notes too. THE REVERT: add a scaffold paragraph to `restated`
// rather than deleting it; the pointer is warned at.
test('abide check warns at nothing in the AGENTS.md abide scaffold writes — 38.196', async () => {
    const scaffolded = await Bun.file(
        `${ABIDE_DIRECTORY}scaffold/AGENTS.md`,
    ).text()
    const app = fixtureApp(
        `${scaffolded}\nThe ledger keeps one book per household.\n`,
    )
    const checked = await abide(app, 'check')
    expect(checked.stdout).not.toContain('AGENTS.md')
    expect(checked.exitCode).toBe(0)
}, 30_000)

// 38.195 — THE STARTER'S NOTES HOLD THE POINTER AND THE APP'S OWN LINES, and no paragraph `ABIDE.md`
// holds. THE REVERT: paste a bullet of `ABIDE.md` into `scaffold/AGENTS.md`, and it is named here.
test('the AGENTS.md abide scaffold writes states nothing of abide but where ABIDE.md is — 38.195', async () => {
    const owned = new Set<string>()
    for (const paragraph of paragraphsOf(
        (await Bun.file(`${ABIDE_DIRECTORY}ABIDE.md`).text()).split('\n'),
    ))
        if (!paragraph.heading) owned.add(paragraph.text)
    const notes = paragraphsOf(
        (await Bun.file(`${ABIDE_DIRECTORY}scaffold/AGENTS.md`).text()).split(
            '\n',
        ),
    )
    const restated: string[] = []
    for (const paragraph of notes)
        if (owned.has(paragraph.text)) restated.push(paragraph.text)
    expect(restated).toEqual([])
    // the one paragraph above the app's own section is the pointer
    const opening: string[] = []
    for (const paragraph of notes) {
        if (paragraph.text === '## This app') break
        if (!paragraph.heading) opening.push(paragraph.text)
    }
    expect(opening).toHaveLength(1)
    expect(opening[0]).toContain('`node_modules/@abide/abide/ABIDE.md`')
})
