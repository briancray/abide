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
    variable: process.env.ABIDE_BRIDGE_DISCLAIMED ?? null,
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
            variable: null,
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

// IN A COMPILED APP, `process.execPath` IS THE APP, built without bun's command line (38.349), so it
// becomes the command through its entry's first import. Built as `abide build` builds its executable —
// bytecode, ESM, trimmed — whose entry refuses to run a second time, the way a native app would start
// a second copy of itself. THE REVERT: drop the entry's import of `disclaimedExec`; the entry runs
// again, `entry ran twice`.
test.skipIf(process.platform !== 'darwin')(
    'a compiled app becomes a disclaimed command, never a second copy of itself — 44.125',
    async () => {
        const directory = mkdtempSync(
            `${Bun.env.TMPDIR ?? '/tmp'}/abide-disclaimed-`,
        )
        try {
            await Bun.write(
                `${directory}/entry.ts`,
                `import ${JSON.stringify(Bun.fileURLToPath(new URL('../src/disclaimedExec.ts', import.meta.url)))}
import { disclaimed } from ${JSON.stringify(Bun.fileURLToPath(new URL('../src/disclaimed.ts', import.meta.url)))}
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
                compile: { outfile: `${directory}/app`, trim: true },
            })
            expect(compiled.success).toBe(true)
            const ran = await spawned([`${directory}/app`])
            expect(ran.stdout).not.toContain('entry ran twice')
            const { spawner, said, stderr } = JSON.parse(ran.stdout)
            expect(stderr).toBe('')
            expect(said).toEqual({
                responsible: true,
                parent: spawner,
                variable: null,
            })
        } finally {
            rmSync(directory, { recursive: true, force: true })
        }
    },
)
