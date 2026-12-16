// 38.316-38.320 — THE VISIONOS APP: a window on `APP_URL`, built by `swiftc` against the visionOS SDK
// where Xcode carries it, refused where the app configures no `APP_URL`, and run in the Simulator by
// `abide dev --visionos` where one is installed.

import { afterAll, expect, test } from 'bun:test'

import { spawned } from '@abide/harness/gate'

import { visionPlist, visionSdk, visionSimulator } from '#server/visionApp.ts'

import { appFixture, BIN } from './builtApp.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

afterAll(removeTemporaryModules)

const IDENTITY = { name: 'garden', version: '1.2.0' }

// 38.317 — THE ADDRESS THE WINDOW OPENS IS IN ITS `Info.plist`, beside the platform it was built for.
// THE REVERT: drop the address entry from `visionPlist`; the app opens `about:blank`, and the
// address is not in the list.
test('the visionOS app names the address it opens and the platform it was built for — 38.317', () => {
    const simulator = visionPlist(
        {
            executable: 'garden',
            name: 'Garden',
            identity: IDENTITY,
            address: 'https://garden.example',
        },
        false,
    )
    expect(simulator).toMatch(
        /<key>AbideAddress<\/key>\s*<string>https:\/\/garden\.example<\/string>/,
    )
    expect(simulator).toContain('<string>XRSimulator</string>')
    expect(simulator).toContain('<string>abide.app.garden</string>')
    expect(
        visionPlist(
            {
                executable: 'garden',
                name: 'Garden',
                identity: IDENTITY,
                address: 'https://garden.example',
            },
            true,
        ),
    ).toContain('<string>XROS</string>')
})

// 38.318 — THE APP OPENS `APP_URL`, so an app configuring none is refused before anything is built.
// THE REVERT: drop the refusal from `visionosApp`; the build goes on to a window on nothing. On
// macOS alone, where the visionOS app is made at all: elsewhere 38.77 refuses it first.
test.skipIf(process.platform !== 'darwin')(
    'abide build --visionos is refused where the app configures no APP_URL — 38.318',
    async () => {
        const refused = await spawned(
            [
                'bun',
                BIN,
                'build',
                '--visionos',
                '--root',
                appFixture({ 'index.abide': '<main>garden</main>' }),
                '--out',
                temporaryModule({}),
            ],
            { env: { ...process.env, APP_URL: undefined } },
        )
        expect(refused.exitCode).toBe(1)
        expect(refused.stderr).toContain('RULEBOOK 38.318')
    },
)

// 38.316, 38.317, 38.226 — `abide build --visionos` WRITES THE APP: its executable built for the
// Simulator, its `Info.plist` abide's under the author's, the address the window opens beside it.
// Skipped where Xcode carries no visionOS SDK, which only a Mac with Xcode's visionOS platform does.
// THE REVERT: build the executable for macOS (`-target arm64-apple-macos`); `file` reads a Mac
// executable, and the platform test fails.
test.skipIf((await visionSdk('xrsimulator')) === undefined)(
    'abide build --visionos writes the app for the Simulator, opening APP_URL — 38.316, 38.317',
    async () => {
        const out = temporaryModule({})
        const built = await spawned(
            [
                'bun',
                BIN,
                'build',
                '--visionos',
                '--root',
                appFixture({
                    'index.abide': '<main>garden</main>',
                    'visionos/lib/Info.plist':
                        '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>GardenKey</key><string>kept</string></dict></plist>\n',
                }),
                '--out',
                out,
            ],
            {
                env: {
                    ...process.env,
                    APP_URL: 'https://garden.example',
                    ABIDE_SIGN_IDENTITY: undefined,
                    ABIDE_PROVISIONING_PROFILE: undefined,
                },
            },
        )
        expect(built.stderr).toBe('')
        expect(built.exitCode).toBe(0)
        const [bundle] = [
            ...new Bun.Glob('*.app').scanSync({
                cwd: `${out}/visionos`,
                onlyFiles: false,
            }),
        ]
        const app = `${out}/visionos/${bundle}`
        expect(built.stdout).toContain(`${app}, for the Simulator`)
        const plist = await Bun.file(`${app}/Info.plist`).text()
        expect(plist).toContain('https://garden.example')
        expect(plist).toContain('GardenKey')
        const described = await spawned([
            'xcrun',
            'vtool',
            '-show-build',
            `${app}/fixture`,
        ])
        expect(described.stdout).toContain('VISIONOSSIMULATOR')
    },
    120_000,
)

// 38.320 — WITH NO VISIONOS SIMULATOR INSTALLED, `abide dev --visionos` IS REFUSED NAMING WHAT TO
// INSTALL, before anything is served. Skipped where one is installed, which this case cannot read.
// THE REVERT: drop the refusal from `dev`; the web build is served and the process stays up.
test.skipIf(!((await visionSimulator()) instanceof Error))(
    'abide dev --visionos is refused where no visionOS simulator is installed — 38.320',
    async () => {
        const refused = await spawned(
            [
                'bun',
                BIN,
                'dev',
                '--visionos',
                '--root',
                appFixture({ 'index.abide': '<main>garden</main>' }),
            ],
            { deadline: 30_000 },
        )
        expect(refused.exitCode).toBe(1)
        expect(refused.stderr).toContain('RULEBOOK 38.320')
    },
    60_000,
)
