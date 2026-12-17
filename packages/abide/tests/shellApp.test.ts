// 38.316-38.320, 38.336, 38.337, 38.339 — THE SHELL APPS: the visionOS app and the iOS app, each a
// window on `APP_URL`, built by `swiftc` against the platform's SDK where Xcode carries it, refused
// where the app configures no `APP_URL`, and run in the Simulator by `abide dev` where one is
// installed.

import { afterAll, expect, test } from 'bun:test'

import { spawned } from '@abide/harness/gate'

import { pageBridge } from '#server/pageBridge.ts'
import {
    appleSdk,
    profileEntitlements,
    shellPlist,
    shellSimulator,
} from '#server/shellApp.ts'

import { appFixture, BIN } from './builtApp.ts'
import { removeTemporaryModules, temporaryModule } from './temporaryModule.ts'

afterAll(removeTemporaryModules)

const IDENTITY = { name: 'garden', version: '1.2.0' }

const SHELL = {
    executable: 'garden',
    name: 'Garden',
    identity: IDENTITY,
    address: 'https://garden.example',
    inspectable: false,
}

const DOGFOOD_ICON = new URL(
    '../../dogfood/src/public/icon.png',
    import.meta.url,
)

// 38.317 — THE ADDRESS THE WINDOW OPENS IS IN ITS `Info.plist`, beside the platform it was built for.
// THE REVERT: drop the address entry from `shellPlist`; the app opens `about:blank`, and the
// address is not in the list.
test('the visionOS app names the address it opens and the platform it was built for — 38.317', () => {
    const simulator = shellPlist({ ...SHELL, platform: 'visionos' }, false)
    expect(simulator).toMatch(
        /<key>AbideAddress<\/key>\s*<string>https:\/\/garden\.example<\/string>/,
    )
    expect(simulator).toContain('<string>XRSimulator</string>')
    expect(simulator).toContain('<string>abide.app.garden</string>')
    expect(shellPlist({ ...SHELL, platform: 'visionos' }, true)).toContain(
        '<string>XROS</string>',
    )
})

// 38.317 — THE IOS APP IS THE SAME WINDOW FOR THE PHONE AND THE TABLET, drawn at the screen's size.
// THE REVERT: give the iOS app visionOS's platform entries; it names XRSimulator and no launch screen.
test('the iOS app names the address it opens, the platform and both device families — 38.317', () => {
    const simulator = shellPlist({ ...SHELL, platform: 'ios' }, false)
    expect(simulator).toMatch(
        /<key>AbideAddress<\/key>\s*<string>https:\/\/garden\.example<\/string>/,
    )
    expect(simulator).toContain('<string>iPhoneSimulator</string>')
    expect(simulator).toMatch(
        /<key>UIDeviceFamily<\/key>\s*<array><integer>1<\/integer><integer>2<\/integer><\/array>/,
    )
    expect(simulator).toContain('<key>UILaunchScreen</key>')
    expect(shellPlist({ ...SHELL, platform: 'ios' }, true)).toContain(
        '<string>iPhoneOS</string>',
    )
})

// 38.320 — WHAT `abide dev` BUILDS IS INSPECTABLE, AND WHAT `abide build` BUILDS IS NOT.
// THE REVERT: write the inspectable entry true whatever is asked; the built app's page is inspectable.
test('a shell app is inspectable where it is asked to be alone — 38.320', () => {
    expect(shellPlist({ ...SHELL, platform: 'ios' }, false)).toMatch(
        /<key>AbideInspectable<\/key>\s*<false\/>/,
    )
    expect(
        shellPlist({ ...SHELL, platform: 'ios', inspectable: true }, false),
    ).toMatch(/<key>AbideInspectable<\/key>\s*<true\/>/)
})

// 38.339 — A PAGE IN A SHELL APP REACHES THE CAMERA, THE MICROPHONE AND THE PERSON'S LOCATION, which
// the platform asks for with a reason the bundle names.
// THE REVERT: drop `usageEntries` from `shellPlist`; neither platform names a reason, and the camera
// ends the app the moment a page asks for it.
test('both shell apps name the reasons the platform asks for the camera, the microphone and the location with — 38.339', () => {
    for (const platform of ['visionos', 'ios'] as const) {
        const plist = shellPlist({ ...SHELL, platform }, false)
        for (const key of [
            'NSCameraUsageDescription',
            'NSMicrophoneUsageDescription',
            'NSLocationWhenInUseUsageDescription',
        ])
            expect(plist).toMatch(
                new RegExp(`<key>${key}</key>\\s*<string>[^<]+</string>`),
            )
    }
})

// 38.318 — THE APP OPENS `APP_URL`, so an app configuring none is refused before anything is built.
// THE REVERT: drop the refusal from `shellBuild`; the build goes on to a window on nothing. On
// macOS alone, where a shell app is made at all: elsewhere 38.77 refuses it first.
for (const platform of ['visionos', 'ios'])
    test.skipIf(process.platform !== 'darwin')(
        `abide build --${platform} is refused where the app configures no APP_URL — 38.318`,
        async () => {
            const refused = await spawned(
                [
                    'bun',
                    BIN,
                    'build',
                    `--${platform}`,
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

// 38.316, 38.317, 38.336, 38.337 — `abide build --ios` WRITES THE APP: its executable built for the
// Simulator, its `Info.plist` abide's under the author's, the address the window opens beside it, its
// icon drawn from the web build's `/icon.png`, and the Mac window's page bridge in its bundle.
// Skipped where Xcode carries no iOS Simulator SDK.
// THE REVERTS: build the executable for macOS (`-target arm64-apple-macos`) and `vtool` reads a Mac
// executable; drop `compiledIcon` and the bundle names no icon; drop the page bridge's write and the
// bundle carries none.
test.skipIf((await appleSdk('iphonesimulator')) === undefined)(
    'abide build --ios writes the app for the Simulator, opening APP_URL, with its icon and the page bridge — 38.316, 38.336, 38.337',
    async () => {
        const out = temporaryModule({})
        const root = appFixture({
            'index.abide': '<main>garden</main>',
            'ios/lib/Info.plist':
                '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>GardenKey</key><string>kept</string></dict></plist>\n',
        })
        await Bun.write(`${root}/public/icon.png`, Bun.file(DOGFOOD_ICON))
        const built = await spawned(
            ['bun', BIN, 'build', '--ios', '--root', root, '--out', out],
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
                cwd: `${out}/ios`,
                onlyFiles: false,
            }),
        ]
        const app = `${out}/ios/${bundle}`
        expect(built.stdout).toContain(`${app}, for the Simulator`)
        const plist = await Bun.file(`${app}/Info.plist`).text()
        expect(plist).toContain('https://garden.example')
        expect(plist).toContain('GardenKey')
        expect(plist).toContain('<key>CFBundleIconName</key>')
        expect(await Bun.file(`${app}/Assets.car`).exists()).toBe(true)
        expect(await Bun.file(`${app}/abide-page.js`).text()).toBe(
            pageBridge.toString(),
        )
        const described = await spawned([
            'xcrun',
            'vtool',
            '-show-build',
            `${app}/fixture`,
        ])
        expect(described.stdout).toContain('IOSSIMULATOR')
    },
    120_000,
)

// 38.316 — `abide build --visionos` IS THE SAME BUILD FOR ITS OWN SDK. Skipped where Xcode carries no
// visionOS Simulator SDK.
// THE REVERT: build the visionOS app with the iOS facts; `vtool` reads an iOS Simulator executable.
test.skipIf((await appleSdk('xrsimulator')) === undefined)(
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

// 38.319 — A DEVICE BUILD IS SIGNED WITH THE IDENTIFIER, THE TEAM AND THE DEBUGGING ITS PROFILE
// GRANTS, the profile's wildcard resolved to the app's identifier, and nothing else the profile
// permits. The profile is a CMS envelope `openssl` signs here as Apple signs one; skipped where
// there is no `openssl`.
// THE REVERT: sign with an empty dictionary, as the visionOS app was; a device refuses to install an
// app whose entitlements name no application identifier, and this names none.
test.skipIf(Bun.which('openssl') === null || process.platform !== 'darwin')(
    'a device build is signed with the entitlements its profile grants the app — 38.319',
    async () => {
        const directory = temporaryModule({
            'profile.plist':
                '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0"><dict><key>TeamIdentifier</key><array><string>ABCDE12345</string></array><key>Entitlements</key><dict><key>application-identifier</key><string>ABCDE12345.*</string><key>get-task-allow</key><true/><key>com.apple.developer.associated-domains</key><string>*</string></dict></dict></plist>\n',
        })
        await spawned([
            'openssl',
            'req',
            '-x509',
            '-newkey',
            'rsa:2048',
            '-nodes',
            '-keyout',
            `${directory}/key.pem`,
            '-out',
            `${directory}/certificate.pem`,
            '-subj',
            '/CN=garden',
            '-days',
            '1',
        ])
        const signed = await spawned([
            'openssl',
            'cms',
            '-sign',
            '-binary',
            '-nodetach',
            '-outform',
            'DER',
            '-in',
            `${directory}/profile.plist`,
            '-signer',
            `${directory}/certificate.pem`,
            '-inkey',
            `${directory}/key.pem`,
            '-out',
            `${directory}/garden.mobileprovision`,
        ])
        expect(signed.exitCode).toBe(0)
        const entitlements = await profileEntitlements(
            `${directory}/garden.mobileprovision`,
            'abide.app.garden',
        )
        expect(entitlements).toMatch(
            /<key>application-identifier<\/key>\s*<string>ABCDE12345\.abide\.app\.garden<\/string>/,
        )
        expect(entitlements).toMatch(
            /<key>com\.apple\.developer\.team-identifier<\/key>\s*<string>ABCDE12345<\/string>/,
        )
        expect(entitlements).toMatch(/<key>get-task-allow<\/key>\s*<true\/>/)
        expect(entitlements).not.toContain('associated-domains')
    },
)

// 38.320 — WITH NO SIMULATOR OF ITS PLATFORM INSTALLED, `abide dev` IS REFUSED NAMING WHAT TO
// INSTALL, before anything is served. Each skipped where one is installed, which this case cannot read.
// THE REVERT: drop the refusal from `dev`; the web build is served and the process stays up.
for (const platform of ['visionos', 'ios'] as const)
    test.skipIf(!((await shellSimulator(platform)) instanceof Error))(
        `abide dev --${platform} is refused where no simulator of its platform is installed — 38.320`,
        async () => {
            const refused = await spawned(
                [
                    'bun',
                    BIN,
                    'dev',
                    `--${platform}`,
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
