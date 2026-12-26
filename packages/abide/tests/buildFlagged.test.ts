// 38.267 — THE BUILD `--web` AND `--macos` NAME, read the one way by every command: the web one where
// both are given, as `BUILDS` lists it first, the Mac one where it alone is, and the fallback where
// neither is. Three readers once answered this three ways, the Mac build winning in one and the web
// one in another. THE REVERT: let `--macos` win where both are given; the first expectation fails.
import { expect, test } from 'bun:test'

import { spawned } from '@abide/harness/gate'

import { buildFlagged, BUILDS } from '#shared/BUILDS.ts'

import { UNBUNDLED_BUILD } from './builtApp.ts'

test('--web and --macos name one build, the web one where both are given — 38.267', () => {
    expect(buildFlagged({ web: true, macos: true }, 'macos')).toBe('web')
    expect(buildFlagged({ macos: true }, 'web')).toBe('macos')
    expect(buildFlagged({ web: true }, 'macos')).toBe('web')
    expect(buildFlagged({ linux: true }, 'macos')).toBe('linux')
    expect(buildFlagged({}, 'macos')).toBe('macos')
})

// 38.267 — `appBuild` SPAWNS THE UNBUNDLED BUILD WITH ANY BUILD'S FLAG. Given no `--root` it stops at once,
// past the flags. THE REVERT: drop `windows` from `BUILD_FLAGS`; that one is an unknown option.
test("the unbundled build takes every build's flag — 38.267", async () => {
    const said = await Promise.all(
        BUILDS.map((build) => spawned(['bun', UNBUNDLED_BUILD, `--${build}`])),
    )
    expect(said.map(({ stderr }) => stderr.trim())).toEqual(
        BUILDS.map(() => 'unbundledBuild: --root and --out are both required.'),
    )
})
