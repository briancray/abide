// A COMPILE THAT THROWS LEAVES REQUESTS IN FLIGHT, each awaited inside an async function whose promise
// nobody holds once the compile has unwound. Closing the checker under them rejected every one with
// nobody to hear it, and an unhandled rejection ended `abide dev` on a single parse error.
// THE REVERT: drop `host.trackRequests()` from `ShadowHost.open`; `close` ends the connection under
// the 50 reads sent here and each reaches `unhandledRejection`.

import { afterAll, expect, test } from 'bun:test'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs' // bun has no temp directory, sync removal or sync write of its own
import { tmpdir } from 'node:os' // bun exposes no temp directory of its own

import { ShadowHost } from '#compiler/ShadowHost.ts'

const directory = mkdtempSync(`${tmpdir()}/abandoned-`)
afterAll(() => rmSync(directory, { recursive: true, force: true }))

type Opened = {
    api: {
        updateSnapshot(params: unknown): Promise<{
            getProjects(): {
                program: { getSourceFile(path: string): Promise<unknown> }
            }[]
        }>
    }
}

test('reads nobody awaits any more land before the checker closes under them', async () => {
    const tsconfig = `${directory}/tsconfig.json`
    writeFileSync(tsconfig, '{ "compilerOptions": { "strict": true } }')
    writeFileSync(`${directory}/a.ts`, 'export const a = 1\n')
    const host = await ShadowHost.open(tsconfig)
    const { api } = host as unknown as Opened
    const snapshot = await api.updateSnapshot({ openProjects: [tsconfig] })
    const program = snapshot.getProjects()[0]?.program
    const unhandled: unknown[] = []
    const hear = (reason: unknown) => unhandled.push(reason)
    process.on('unhandledRejection', hear)
    try {
        for (let index = 0; index < 50; index++)
            void program?.getSourceFile(`${directory}/a.ts`)
        await host.close()
        await Bun.sleep(100)
    } finally {
        process.off('unhandledRejection', hear)
    }
    expect(unhandled.length).toBe(0)
})
