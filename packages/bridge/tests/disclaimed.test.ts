import { expect, test } from 'bun:test'
import { mkdtempSync, rmSync } from 'node:fs' // bun has no temporary directory of its own

import { spawned } from '@abide/harness/gate'

import { disclaimed } from '../src/disclaimed.ts'

// The command reports who macOS holds responsible for it, and whose child it is: the spawner's, with no
// process between, is what keeps the pipes `Bun.spawn` gave it on the command itself.
const PROBE = `const { dlopen } = require('bun:ffi')
const system = dlopen('/usr/lib/libSystem.B.dylib', {
    responsibility_get_pid_responsible_for_pid: { args: ['i32'], returns: 'i32' },
}).symbols
console.log(JSON.stringify({
    responsible: system.responsibility_get_pid_responsible_for_pid(process.pid) === process.pid,
    parent: process.ppid,
    bunBeBun: process.env.BUN_BE_BUN ?? null,
}))`

// THE REVERT: `disclaimed` answering `cmd` as given, as `Bun.spawn` ran `claude` before — the command is
// the spawner's responsibility, `responsible: false`.
test.skipIf(process.platform !== 'darwin')(
    'a disclaimed command is its own responsibility, and the spawner’s own child — 44.125',
    async () => {
        const { cmd, env } = disclaimed(
            [process.execPath, '-e', PROBE],
            process.env,
        )
        const ran = await spawned(cmd, { env })
        expect(ran.stderr).toBe('')
        expect(JSON.parse(ran.stdout)).toEqual({
            responsible: true,
            parent: process.pid,
            bunBeBun: null,
        })
    },
)

test.skipIf(process.platform !== 'darwin')(
    'a disclaimed command nothing on the PATH names fails, saying so — 44.125',
    async () => {
        const { cmd, env } = disclaimed(['no-such-claude'], {
            ...process.env,
        })
        const ran = await spawned(cmd, { env })
        expect(ran.exitCode).toBe(127)
        expect(ran.stderr).toContain('no no-such-claude on the PATH')
    },
)

// IN A COMPILED APP, `process.execPath` IS THE APP: the command runs through it only while
// `BUN_BE_BUN` makes it answer as bun. Built as `abide native` builds its executable — bytecode, ESM
// — whose entry refuses to run a second time, the way a native app would start a second copy of
// itself. THE REVERT: drop `BUN_BE_BUN` from `disclaimed`'s environment; the entry runs again,
// `entry ran twice`.
test.skipIf(process.platform !== 'darwin')(
    'a compiled app runs a disclaimed command as bun, never as itself — 44.125',
    async () => {
        const directory = mkdtempSync(
            `${Bun.env.TMPDIR ?? '/tmp'}/abide-disclaimed-`,
        )
        try {
            await Bun.write(
                `${directory}/entry.ts`,
                `import { disclaimed } from ${JSON.stringify(Bun.fileURLToPath(new URL('../src/disclaimed.ts', import.meta.url)))}
await Promise.resolve()
if (process.env.ABIDE_DISCLAIMED_ENTRY !== undefined) {
    console.log('entry ran twice')
    process.exit(1)
}
const { cmd, env } = disclaimed(
    [${JSON.stringify(process.execPath)}, '-e', ${JSON.stringify(PROBE)}],
    { ...process.env, ABIDE_DISCLAIMED_ENTRY: '1' },
)
const child = Bun.spawn({ cmd, env, stdout: 'pipe', stderr: 'pipe' })
const said = await new Response(child.stdout).text()
await child.exited
console.log(JSON.stringify({ spawner: process.pid, said: JSON.parse(said), stderr: await new Response(child.stderr).text() }))
`,
            )
            const compiled = await Bun.build({
                entrypoints: [`${directory}/entry.ts`],
                target: 'bun',
                format: 'esm',
                bytecode: true,
                compile: { outfile: `${directory}/app` },
            })
            expect(compiled.success).toBe(true)
            const ran = await spawned([`${directory}/app`])
            expect(ran.stdout).not.toContain('entry ran twice')
            const { spawner, said, stderr } = JSON.parse(ran.stdout)
            expect(stderr).toBe('')
            expect(said).toEqual({
                responsible: true,
                parent: spawner,
                bunBeBun: null,
            })
        } finally {
            rmSync(directory, { recursive: true, force: true })
        }
    },
    60_000,
)
