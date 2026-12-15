// 38.316-38.319 — THE VISIONOS APP: a window onto a server, since Bun does not run on the device.
// A SwiftUI scene holding a `WKWebView` on the address the app is built for — `APP_URL`, the address
// a launcher's connect offers first (38.285) — compiled by `swiftc` against the visionOS SDK, its
// `Info.plist` and entitlements abide's under the author's (`src/visionos/lib/`, 38.225's merge).
//
// NO XCODE PROJECT: one Swift file and a bundle of two files is what the app is, and `swiftc` makes
// it in seconds where a generated project would be one more format abide writes and keeps up.
// SIGNED FOR THE DEVICE where an identity and a provisioning profile are named, as the Mac app reads
// them (38.218, 38.229); otherwise built for the Simulator and signed ad hoc, which it runs.

import { mkdir, rm } from 'node:fs/promises' // bun exposes no directory creation or recursive removal of its own

import { escapeText } from '#shared/escapeText.ts'
import { messageOf } from '#shared/messageOf.ts'
import {
    VISIONOS_ENTITLEMENTS_PLIST,
    VISIONOS_INFO_PLIST,
} from '#shared/NATIVE_FILES.ts'

import { appBundlePath } from './appBundlePath.ts'
import type { AppPackage } from './config.ts'
import { bundleEntries, plistOf } from './infoPlist.ts'
import { mergedPlist } from './mergedPlist.ts'
import { ran, ranAnyway } from './ran.ts'

/** 38.316 — the visionOS release the app is built for, and the lowest it runs on. */
const VISION_OS = '2.0'

/** 38.317 — the `Info.plist` key the app reads the address it opens from. */
const ADDRESS_KEY = 'AbideAddress'

/** The keys abide writes that the author's `Info.plist` may not set. 38.317. */
const RESERVED_VISION_KEYS = [
    'CFBundleExecutable',
    'CFBundleIdentifier',
    'CFBundlePackageType',
    'CFBundleSupportedPlatforms',
    ADDRESS_KEY,
]

/** What `visionApp` builds. */
type VisionApp = {
    /** The app's source root. */
    root: string
    /** The directory the `.app` is written into. */
    directory: string
    /** The executable's file name, and the identifier's last part (38.87). */
    executable: string
    /** The name the person sees. */
    name: string
    identity: AppPackage
    /** 38.317 — the address the window opens. */
    address: string
    /** 38.319 — signed for the device with these, else built for the Simulator. */
    signer: { identity: string; profile: string } | undefined
}

/**
 * Builds the visionOS app into `directory`, answering its path, or the refusal where the SDK is
 * missing, the author's property lists are refused, or the compile or the signature fails.
 */
export async function visionApp(app: VisionApp): Promise<string | Error> {
    const device = app.signer !== undefined
    const sdk = device ? 'xros' : 'xrsimulator'
    const sdkPath = await visionSdk(sdk)
    if (sdkPath === undefined)
        return new Error(
            `the visionOS app is built with Xcode's ${sdk} SDK, and xcrun finds none: install Xcode with visionOS from its Settings → Components. RULEBOOK 38.316.`,
        )
    const out = appBundlePath(app.directory, app.name)
    await rm(out, { recursive: true, force: true })
    await mkdir(out, { recursive: true })
    const source = `${out}.swift`
    await Bun.write(source, VISION_SHELL)
    try {
        await ran([
            'xcrun',
            '-sdk',
            sdk,
            'swiftc',
            '-parse-as-library',
            '-O',
            '-target',
            `arm64-apple-xros${VISION_OS}${device ? '' : '-simulator'}`,
            source,
            '-o',
            `${out}/${app.executable}`,
        ])
    } catch (thrown) {
        return new Error(
            `the visionOS app's Swift did not compile: ${messageOf(thrown)}`,
        )
    } finally {
        await rm(source, { force: true })
    }
    const entitlements = `${out}.entitlements`
    const refusal =
        (await mergedPlist(
            `${out}/Info.plist`,
            visionPlist(app, device),
            `${app.root}/${VISIONOS_INFO_PLIST}`,
            RESERVED_VISION_KEYS,
        )) ??
        (await mergedPlist(
            entitlements,
            plistOf([]),
            `${app.root}/${VISIONOS_ENTITLEMENTS_PLIST}`,
            [],
        ))
    if (refusal !== undefined) {
        await rm(entitlements, { force: true })
        return new Error(refusal)
    }
    try {
        if (app.signer !== undefined)
            await Bun.write(
                `${out}/embedded.mobileprovision`,
                Bun.file(app.signer.profile),
            )
        await ran([
            'codesign',
            '--force',
            '--sign',
            app.signer?.identity ?? '-',
            '--entitlements',
            entitlements,
            out,
        ])
    } catch (thrown) {
        return new Error(
            `the visionOS app could not be signed: ${messageOf(thrown)}`,
        )
    } finally {
        await rm(entitlements, { force: true })
    }
    return out
}

/**
 * 38.320 — the visionOS Simulator device `abide dev --visionos` runs the app in: the first
 * available one of a visionOS runtime, or the refusal naming what to install.
 */
export async function visionSimulator(): Promise<string | Error> {
    let listed: {
        devices: Record<string, { udid: string; isAvailable: boolean }[]>
    }
    try {
        listed = JSON.parse(
            await ran([
                'xcrun',
                'simctl',
                'list',
                'devices',
                'available',
                '-j',
            ]),
        )
    } catch {
        return new Error(
            'the visionOS app runs in Xcode’s Simulator, and xcrun simctl answered nothing: install Xcode. RULEBOOK 38.320.',
        )
    }
    for (const [runtime, devices] of Object.entries(listed.devices))
        if (/xrOS|visionOS/.test(runtime))
            for (const device of devices)
                if (device.isAvailable) return device.udid
    return new Error(
        'the visionOS app runs in the Simulator, and no visionOS simulator is installed: add the visionOS platform in Xcode’s Settings → Components. RULEBOOK 38.320.',
    )
}

/** 38.320 — boots `device`, opens the Simulator on it, and installs and launches the app at `app`. */
export async function launchInSimulator(
    device: string,
    app: string,
    identifier: string,
): Promise<void> {
    await ranAnyway(['xcrun', 'simctl', 'boot', device])
    await ran(['open', '-a', 'Simulator'])
    await ran(['xcrun', 'simctl', 'install', device, app])
    await ran(['xcrun', 'simctl', 'launch', device, identifier])
}

/** The path of the visionOS SDK `sdk` names, or `undefined` where xcrun finds none. */
export async function visionSdk(sdk: string): Promise<string | undefined> {
    try {
        const path = (
            await ran(['xcrun', '--sdk', sdk, '--show-sdk-path'])
        ).trim()
        return path === '' ? undefined : path
    } catch {
        return undefined
    }
}

/**
 * 38.317 — the `Info.plist` abide writes the visionOS app with: its executable, identity and the
 * address it opens, for the device or the Simulator.
 */
export function visionPlist(
    app: Pick<VisionApp, 'executable' | 'name' | 'identity' | 'address'>,
    device: boolean,
): string {
    return plistOf([
        ...bundleEntries(app.executable, app.name, app.identity),
        ['CFBundleInfoDictionaryVersion', '<string>6.0</string>'],
        [
            'CFBundleSupportedPlatforms',
            `<array><string>${device ? 'XROS' : 'XRSimulator'}</string></array>`,
        ],
        ['MinimumOSVersion', `<string>${VISION_OS}</string>`],
        ['UIDeviceFamily', '<array><integer>7</integer></array>'],
        [
            'UIApplicationSceneManifest',
            '<dict><key>UIApplicationSupportsMultipleScenes</key><true/></dict>',
        ],
        [ADDRESS_KEY, `<string>${escapeText(app.address)}</string>`],
    ])
}

// The app: one window, the page at the address its `Info.plist` names.
const VISION_SHELL = `import SwiftUI
import WebKit

struct Page: UIViewRepresentable {
    let address: URL
    func makeUIView(context: Context) -> WKWebView {
        let view = WKWebView()
        view.load(URLRequest(url: address))
        return view
    }
    func updateUIView(_ view: WKWebView, context: Context) {}
}

@main
struct Shell: App {
    let address = URL(string: Bundle.main.object(forInfoDictionaryKey: "${ADDRESS_KEY}") as? String ?? "") ?? URL(string: "about:blank")!
    var body: some Scene {
        WindowGroup { Page(address: address) }
    }
}
`
