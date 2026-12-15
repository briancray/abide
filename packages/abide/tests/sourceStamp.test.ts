// 38.315 — WHAT A REBUILD COMPARES: the sources below a package's directory, past what every walk of
// the app skips (`skipped`) — cargo's output beside the crate among it — and nothing else.

import { afterAll, expect, test } from 'bun:test'

import { sourceStamp } from '#server/sourceStamp.ts'

import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

afterAll(() => {
    removeTemporaryModules()
})

const RUST = (file: string) => file.endsWith('.rs') || file.endsWith('.toml')

// CARGO'S OUTPUT BESIDE THE CRATE is never read, and a module named as it is, deeper, is a source.
// THE REVERT: pass the walk's own path where the path below the root goes; `lib/target` is never
// matched, and what cargo wrote there is stamped.
test('a crate is stamped past cargo’s output beside it, and a module named target is not — 38.315', async () => {
    const app = temporaryModule({
        'src/lib/Cargo.toml': '[package]\n',
        'src/lib/src/lib.rs': 'pub mod target;\n',
        'src/lib/src/target/mod.rs': 'pub fn aimed() {}\n',
        'src/lib/target/release/build/out/generated.rs':
            '// cargo wrote this\n',
    })
    const first = await sourceStamp(`${app}/src`, 'lib', RUST)
    expect(first.files).toEqual([
        'Cargo.toml',
        'src/lib.rs',
        'src/target/mod.rs',
    ])
    await Bun.sleep(5)
    await Bun.write(
        `${app}/src/lib/target/release/build/out/generated.rs`,
        '// cargo wrote this again\n',
    )
    expect((await sourceStamp(`${app}/src`, 'lib', RUST)).stamp).toBe(
        first.stamp,
    )
})
