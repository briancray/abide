// 38.267 — THE BUILD `--web` AND `--macos` NAME, read the one way by every command: the web one where
// both are given, as `BUILDS` lists it first, the Mac one where it alone is, and the fallback where
// neither is. Three readers once answered this three ways, the Mac build winning in one and the web
// one in another. THE REVERT: let `--macos` win where both are given; the first expectation fails.
import { expect, test } from 'bun:test'

import { buildFlagged } from '#shared/BUILDS.ts'

test('--web and --macos name one build, the web one where both are given — 38.267', () => {
    expect(buildFlagged({ web: true, macos: true }, 'macos')).toBe('web')
    expect(buildFlagged({ macos: true }, 'web')).toBe('macos')
    expect(buildFlagged({ web: true }, 'macos')).toBe('web')
    expect(buildFlagged({ linux: true }, 'macos')).toBe('linux')
    expect(buildFlagged({}, 'macos')).toBe('macos')
})
