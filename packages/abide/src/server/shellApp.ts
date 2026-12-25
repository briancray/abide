// 38.316-38.320, 38.336-38.338 — THE SHELL APPS: the visionOS app and the iOS app, each a window onto a
// server, since Bun does not run on either device. A SwiftUI scene holding a `WKWebView` on the address
// the app is built for — `ABIDE_URL`, the address a launcher's connect offers first (38.285) — compiled
// by `swiftc` against the platform's SDK, its `Info.plist` and entitlements abide's under the author's
// (`src/<platform>/lib/`, 38.225's merge).
//
// NO XCODE PROJECT: one Swift file and a bundle of a few files is what the app is, and `swiftc` makes
// it in seconds where a generated project would be one more format abide writes and keeps up.
// SIGNED FOR THE DEVICE where an identity and a provisioning profile are named, as the Mac app reads
// them (38.218, 38.229); otherwise built for the Simulator and signed ad hoc, which it runs.
//
// THE PAGE BRIDGE IS THE MAC WINDOW'S OWN: `pageBridge` posts the same messages to `abidePage` and
// hears the same events back, and the shell answers them in Swift where the Mac answers them over
// `bun:ffi` (38.337).

import { mkdir, rm } from 'node:fs/promises' // bun exposes no directory creation or recursive removal of its own

import { escapeText } from '#shared/escapeText.ts'
import { messageOf } from '#shared/messageOf.ts'
import {
    SHELL_ENTITLEMENTS_PLIST,
    SHELL_INFO_PLIST,
} from '#shared/NATIVE_FILES.ts'

import { appBundlePath } from './appBundlePath.ts'
import type { AppPackage } from './config.ts'
import {
    bundleEntries,
    bundleIdentifier,
    plistOf,
    usageEntries,
} from './infoPlist.ts'
import { mergedPlist, plistValue } from './mergedPlist.ts'
import { NOTIFICATION_PERMISSION_KEY } from './NOTIFICATION_PERMISSION_KEY.ts'
import { pageBridge } from './pageBridge.ts'
import { ran, ranAnyway } from './ran.ts'
import { WEB_SCHEMES } from './WEB_SCHEMES.ts'

/** A platform abide makes a shell app for. */
export type ShellPlatform = 'visionos' | 'ios'

/**
 * What each shell platform is built as: its SDKs for the device and the Simulator, the target triple
 * and lowest release it runs on, the platform names its `Info.plist` carries for each, the device
 * families, the Simulator runtimes it runs in, and the keys its `Info.plist` adds to the shared ones.
 */
const SHELL_PLATFORMS: Readonly<
    Record<
        ShellPlatform,
        {
            name: string
            sdk: { device: string; simulator: string }
            target: string
            release: string
            supported: { device: string; simulator: string }
            families: number[]
            runtime: RegExp
            entries: [string, string][]
        }
    >
> = {
    visionos: {
        name: 'visionOS',
        sdk: { device: 'xros', simulator: 'xrsimulator' },
        target: 'xros',
        release: '2.0',
        supported: { device: 'XROS', simulator: 'XRSimulator' },
        families: [7],
        runtime: /xrOS|visionOS/,
        entries: [
            [
                'UIApplicationSceneManifest',
                '<dict><key>UIApplicationSupportsMultipleScenes</key><true/></dict>',
            ],
        ],
    },
    ios: {
        name: 'iOS',
        sdk: { device: 'iphoneos', simulator: 'iphonesimulator' },
        target: 'ios',
        release: '17.0',
        supported: { device: 'iPhoneOS', simulator: 'iPhoneSimulator' },
        families: [1, 2],
        runtime: /iOS/,
        entries: [
            ['LSRequiresIPhoneOS', '<true/>'],
            // Without it the app is drawn at the size of the oldest iPhone, letterboxed.
            ['UILaunchScreen', '<dict/>'],
            [
                'UISupportedInterfaceOrientations',
                '<array><string>UIInterfaceOrientationPortrait</string><string>UIInterfaceOrientationLandscapeLeft</string><string>UIInterfaceOrientationLandscapeRight</string></array>',
            ],
            [
                'UISupportedInterfaceOrientations~ipad',
                '<array><string>UIInterfaceOrientationPortrait</string><string>UIInterfaceOrientationPortraitUpsideDown</string><string>UIInterfaceOrientationLandscapeLeft</string><string>UIInterfaceOrientationLandscapeRight</string></array>',
            ],
        ],
    },
}

/** 38.317 — the `Info.plist` key the app reads the address it opens from. */
const ADDRESS_KEY = 'AbideAddress'

/** 38.320 — the `Info.plist` key that makes the page inspectable from Safari's Develop menu. */
const INSPECTABLE_KEY = 'AbideInspectable'

/** 38.337 — the bundle's file holding the page bridge, which the shell installs in every page. */
const PAGE_BRIDGE_FILE = 'abide-page.js'

/** The keys abide writes that the author's `Info.plist` may not set. 38.317. */
const RESERVED_SHELL_KEYS = [
    'CFBundleExecutable',
    'CFBundleIdentifier',
    'CFBundlePackageType',
    'CFBundleSupportedPlatforms',
    ADDRESS_KEY,
    INSPECTABLE_KEY,
]

/** What `shellApp` builds. */
type ShellApp = {
    platform: ShellPlatform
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
    /** 38.320 — whether the page is inspectable from Safari's Develop menu, as `abide dev` builds it. */
    inspectable: boolean
    /** 38.336 — the PNG the iOS app's icon is drawn from, where the app publishes one. */
    icon: string | undefined
    /** 38.319 — signed for the device with these, else built for the Simulator. */
    signer: { identity: string; profile: string } | undefined
}

/**
 * Builds the shell app into `directory`, answering its path, or the refusal where the SDK is
 * missing, the author's property lists are refused, or the compile or the signature fails.
 */
export async function shellApp(app: ShellApp): Promise<string | Error> {
    const facts = SHELL_PLATFORMS[app.platform]
    const device = app.signer !== undefined
    const sdk = device ? facts.sdk.device : facts.sdk.simulator
    if ((await appleSdk(sdk)) === undefined)
        return new Error(
            `the ${facts.name} app is built with Xcode's ${sdk} SDK, and xcrun finds none: install Xcode with ${facts.name} from its Settings → Components. RULEBOOK 38.316.`,
        )
    const out = appBundlePath(app.directory, app.name)
    await rm(out, { recursive: true, force: true })
    await mkdir(out, { recursive: true })
    const source = `${out}.swift`
    await Bun.write(source, SHELL_SWIFT)
    try {
        await ran([
            'xcrun',
            '-sdk',
            sdk,
            'swiftc',
            '-parse-as-library',
            '-O',
            '-target',
            `arm64-apple-${facts.target}${facts.release}${device ? '' : '-simulator'}`,
            source,
            '-o',
            `${out}/${app.executable}`,
        ])
    } catch (thrown) {
        return new Error(
            `the ${facts.name} app's Swift did not compile: ${messageOf(thrown)}`,
        )
    } finally {
        await rm(source, { force: true })
    }
    // 38.337 — the Mac window's page bridge, as a function of the permission the page starts with.
    await Bun.write(`${out}/${PAGE_BRIDGE_FILE}`, pageBridge.toString())
    const icons =
        app.platform === 'ios' && app.icon !== undefined
            ? await compiledIcon(app.icon, out, sdk, facts.release)
            : undefined
    if (icons instanceof Error) return icons
    const plist = `${out}/Info.plist`
    const entitlements = `${out}.entitlements`
    try {
        const refusal =
            (await mergedPlist(
                plist,
                shellPlist(app, device),
                `${app.root}/${app.platform}/${SHELL_INFO_PLIST}`,
                RESERVED_SHELL_KEYS,
            )) ??
            (await mergedPlist(
                entitlements,
                app.signer === undefined
                    ? plistOf([])
                    : await profileEntitlements(
                          app.signer.profile,
                          bundleIdentifier(app.executable),
                      ),
                `${app.root}/${app.platform}/${SHELL_ENTITLEMENTS_PLIST}`,
                [],
            ))
        if (refusal !== undefined) return new Error(refusal)
        // Beneath the author's keys, as abide's own are: an icon the author names stands.
        if (icons !== undefined)
            await ran([
                '/usr/libexec/PlistBuddy',
                '-c',
                `Merge "${icons}"`,
                plist,
            ])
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
            `the ${facts.name} app could not be signed: ${messageOf(thrown)}`,
        )
    } finally {
        await rm(entitlements, { force: true })
        if (icons !== undefined) await rm(icons, { force: true })
    }
    return out
}

/**
 * 38.336 — compiles `png` into the bundle at `out` as the app's icon, an asset catalog `actool` draws
 * every size from, answering the property list naming it, or the refusal where `actool` fails.
 */
async function compiledIcon(
    png: string,
    out: string,
    sdk: string,
    release: string,
): Promise<string | Error> {
    const catalog = `${out}.xcassets`
    const set = `${catalog}/AppIcon.appiconset`
    await rm(catalog, { recursive: true, force: true })
    await mkdir(set, { recursive: true })
    await Bun.write(`${set}/icon.png`, Bun.file(png))
    await Bun.write(
        `${set}/Contents.json`,
        JSON.stringify({
            images: [
                {
                    filename: 'icon.png',
                    idiom: 'universal',
                    platform: 'ios',
                    size: '1024x1024',
                },
            ],
            info: { author: 'xcode', version: 1 },
        }),
    )
    await Bun.write(
        `${catalog}/Contents.json`,
        JSON.stringify({ info: { author: 'xcode', version: 1 } }),
    )
    const named = `${out}.icons.plist`
    try {
        await ran([
            'xcrun',
            'actool',
            '--compile',
            out,
            '--platform',
            sdk,
            '--minimum-deployment-target',
            release,
            '--app-icon',
            'AppIcon',
            '--target-device',
            'iphone',
            '--target-device',
            'ipad',
            '--output-partial-info-plist',
            named,
            catalog,
        ])
    } catch (thrown) {
        return new Error(
            `the iOS app's icon could not be drawn from ${png}: ${messageOf(thrown)}`,
        )
    } finally {
        await rm(catalog, { recursive: true, force: true })
    }
    return named
}

/**
 * 38.319 — the entitlements a device build is signed with beneath the author's: the application
 * identifier, the team and the debugging the provisioning profile grants, its wildcard resolved to
 * `identifier`. Every other entitlement a profile lists is one it permits, not one the app asks for.
 */
export async function profileEntitlements(
    profile: string,
    identifier: string,
): Promise<string> {
    const decoded = `${profile}.decoded.plist`
    try {
        await Bun.write(
            decoded,
            await ran(['security', 'cms', '-D', '-i', profile]),
        )
        const team = await plistValue(decoded, 'TeamIdentifier.0')
        const debugs = await plistValue(decoded, 'Entitlements.get-task-allow')
            .then((value) => value === 'true')
            .catch(() => false)
        return plistOf([
            [
                'application-identifier',
                `<string>${escapeText(`${team}.${identifier}`)}</string>`,
            ],
            [
                'com.apple.developer.team-identifier',
                `<string>${escapeText(team)}</string>`,
            ],
            ['get-task-allow', debugs ? '<true/>' : '<false/>'],
        ])
    } finally {
        await rm(decoded, { force: true })
    }
}

/**
 * 38.320 — the Simulator device `abide dev` runs the shell app in: the first available one of the
 * platform's runtime, or the refusal naming what to install.
 */
export async function shellSimulator(
    platform: ShellPlatform,
): Promise<string | Error> {
    const facts = SHELL_PLATFORMS[platform]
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
            `the ${facts.name} app runs in Xcode’s Simulator, and xcrun simctl answered nothing: install Xcode. RULEBOOK 38.320.`,
        )
    }
    for (const [runtime, devices] of Object.entries(listed.devices))
        if (facts.runtime.test(runtime))
            for (const device of devices)
                if (device.isAvailable) return device.udid
    return new Error(
        `the ${facts.name} app runs in the Simulator, and no ${facts.name} simulator is installed: add the ${facts.name} platform in Xcode’s Settings → Components. RULEBOOK 38.320.`,
    )
}

/**
 * 38.320 — boots `device`, opens the Simulator on it, and installs and launches the app at `app`,
 * answering why not where a step fails.
 *
 * THE SIMULATOR'S WINDOW BY ITS IDENTIFIER, AND ONLY WHERE THERE IS ONE: it lives inside Xcode, where
 * Launch Services may not have it by name, and an Xcode may carry none — the device runs without it.
 */
export async function launchInSimulator(
    device: string,
    app: string,
    identifier: string,
): Promise<Error | undefined> {
    try {
        await ranAnyway(['xcrun', 'simctl', 'boot', device])
        await ranAnyway(['open', '-b', 'com.apple.iphonesimulator'])
        await ran(['xcrun', 'simctl', 'install', device, app])
        await ran(['xcrun', 'simctl', 'launch', device, identifier])
        return undefined
    } catch (thrown) {
        return new Error(
            `the app did not open in the Simulator: ${messageOf(thrown)}`,
        )
    }
}

/** The path of the Apple SDK `sdk` names, or `undefined` where xcrun finds none. */
export async function appleSdk(sdk: string): Promise<string | undefined> {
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
 * 38.317 — the `Info.plist` abide writes the shell app with: its executable, identity and the
 * address it opens, for the device or the Simulator.
 */
export function shellPlist(
    app: Pick<
        ShellApp,
        | 'platform'
        | 'executable'
        | 'name'
        | 'identity'
        | 'address'
        | 'inspectable'
    >,
    device: boolean,
): string {
    const facts = SHELL_PLATFORMS[app.platform]
    let families = ''
    for (const family of facts.families)
        families += `<integer>${family}</integer>`
    return plistOf([
        ...bundleEntries(app.executable, app.name, app.identity),
        ['CFBundleInfoDictionaryVersion', '<string>6.0</string>'],
        [
            'CFBundleSupportedPlatforms',
            `<array><string>${device ? facts.supported.device : facts.supported.simulator}</string></array>`,
        ],
        ['MinimumOSVersion', `<string>${facts.release}</string>`],
        ['UIDeviceFamily', `<array>${families}</array>`],
        ...facts.entries,
        ...usageEntries(app.name),
        [ADDRESS_KEY, `<string>${escapeText(app.address)}</string>`],
        [INSPECTABLE_KEY, app.inspectable ? '<true/>' : '<false/>'],
    ])
}

// 38.317, 38.337, 38.338, 38.339 — the app: one scene, the page at the address its `Info.plist`
// names, with the page bridge installed in every page it loads and answered here. Raw, so Swift's
// `\(` stands.
const SHELL_SWIFT = String.raw`import SwiftUI
import UIKit
import UserNotifications
import WebKit

// What the web view loads itself; any other scheme is the system's to open.
let webSchemes: Set<String> = ${JSON.stringify([...WEB_SCHEMES])}

func infoValue(_ key: String) -> Any? { Bundle.main.object(forInfoDictionaryKey: key) }

// The page at the address the bundle names, and everything the page asks of the app around it.
@MainActor
final class Shell: NSObject, WKScriptMessageHandler, WKUIDelegate, WKNavigationDelegate, UNUserNotificationCenterDelegate {
    let address = URL(string: infoValue("${ADDRESS_KEY}") as? String ?? "") ?? URL(string: "about:blank")!
    let view: WKWebView
    let center = UNUserNotificationCenter.current()
    // The page bridge, a function of the permission the page starts with.
    let bridge = Bundle.main.url(forResource: "${PAGE_BRIDGE_FILE}", withExtension: nil)
        .flatMap { try? String(contentsOf: $0, encoding: .utf8) } ?? ""

    override init() {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        view = WKWebView(frame: .zero, configuration: configuration)
        super.init()
        view.isInspectable = infoValue("${INSPECTABLE_KEY}") as? Bool ?? false
        view.uiDelegate = self
        view.navigationDelegate = self
        configuration.userContentController.add(self, name: "abidePage")
        center.delegate = self
        // The page starts at what the person last chose, kept with the app's settings, and loads at
        // once: the system's own answer can be slow to come, and is told the page when it does.
        install(UserDefaults.standard.string(forKey: permissionKey) ?? "default")
        NSLog("abide: opening %@", address.absoluteString)
        view.load(URLRequest(url: address))
        center.getNotificationSettings { settings in
            let answer = switch settings.authorizationStatus {
            case .notDetermined: "default"
            case .denied: "denied"
            default: "granted"
            }
            Task { @MainActor in
                if UserDefaults.standard.string(forKey: self.permissionKey) ?? "default" != answer {
                    self.answered(answer)
                }
            }
        }
    }

    let permissionKey = ${JSON.stringify(NOTIFICATION_PERMISSION_KEY)}

    // What the person chose: kept, installed for every page the view loads next, and told the page
    // it shows.
    func answered(_ permission: String) {
        UserDefaults.standard.set(permission, forKey: permissionKey)
        install(permission)
        tell("permission", "\"\(permission)\"")
    }

    // The page bridge every page the view loads from now on starts with.
    func install(_ permission: String) {
        let controller = view.configuration.userContentController
        controller.removeAllUserScripts()
        controller.addUserScript(WKUserScript(
            source: "(\(bridge))(\"\(permission)\")",
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
    }

    func tell(_ type: String, _ detail: String) {
        view.evaluateJavaScript("dispatchEvent(new CustomEvent('abide:\(type)', { detail: \(detail) }))")
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let body = message.body as? String else { return }
        let space = body.firstIndex(of: " ")
        let kind = space.map { String(body[..<$0]) } ?? body
        let rest = space.map { String(body[body.index(after: $0)...]) } ?? ""
        switch kind {
        case "badge":
            center.setBadgeCount(rest == "" ? 0 : rest == "flag" ? 1 : Int(rest) ?? 0)
        case "print":
            let printer = UIPrintInteractionController.shared
            printer.printFormatter = view.viewPrintFormatter()
            printer.present(animated: true)
        case "permission":
            Task {
                let granted = (try? await center.requestAuthorization(options: [.alert, .sound, .badge])) ?? false
                let answer = granted ? "granted" : "denied"
                answered(answer)
            }
        case "notify":
            guard let data = rest.data(using: .utf8),
                  let shown = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let id = shown["id"] as? String else { return }
            let content = UNMutableNotificationContent()
            content.title = shown["title"] as? String ?? ""
            content.body = shown["body"] as? String ?? ""
            if shown["silent"] as? Bool != true { content.sound = .default }
            center.add(UNNotificationRequest(identifier: id, content: content, trigger: nil))
        case "close":
            center.removeDeliveredNotifications(withIdentifiers: [rest])
            center.removePendingNotificationRequests(withIdentifiers: [rest])
        default:
            break
        }
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        willPresent notification: UNNotification
    ) async -> UNNotificationPresentationOptions {
        [.banner, .list, .sound]
    }

    nonisolated func userNotificationCenter(
        _ center: UNUserNotificationCenter,
        didReceive response: UNNotificationResponse
    ) async {
        let id = response.notification.request.identifier
        let detail = String(data: try! JSONSerialization.data(withJSONObject: ["id": id, "type": "click"]), encoding: .utf8)!
        await MainActor.run { tell("notification", detail) }
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
    ) {
        if let url = action.request.url, let scheme = url.scheme, !webSchemes.contains(scheme) {
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
        } else {
            decisionHandler(.allow)
        }
    }

    // A page that cannot load says why, where a blank window would not.
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        NSLog("abide: %@ did not load: %@", webView.url?.absoluteString ?? address.absoluteString, error.localizedDescription)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        NSLog("abide: %@ did not load: %@", webView.url?.absoluteString ?? address.absoluteString, error.localizedDescription)
    }

    // A new window onto the app shows in the view; one onto anywhere else opens in the browser.
    func webView(
        _ webView: WKWebView,
        createWebViewWith configuration: WKWebViewConfiguration,
        for action: WKNavigationAction,
        windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        guard let url = action.request.url else { return nil }
        let base = address.absoluteString.hasSuffix("/") ? address.absoluteString : "\(address.absoluteString)/"
        if "\(url.scheme ?? "")://\(url.host ?? "")\(url.port.map { ":\($0)" } ?? "")\(url.path)/".hasPrefix(base) {
            webView.load(action.request)
        } else {
            UIApplication.shared.open(url)
        }
        return nil
    }

    // 38.339 — the camera and the microphone are the system's to ask for, with the bundle's reason,
    // rather than WebKit's prompt before it. Location takes WebKit's prompt and then the system's:
    // the delegate method that would skip it is private to WebKit.
    func webView(
        _ webView: WKWebView,
        requestMediaCapturePermissionFor origin: WKSecurityOrigin,
        initiatedByFrame frame: WKFrameInfo,
        type: WKMediaCaptureType,
        decisionHandler: @escaping @MainActor (WKPermissionDecision) -> Void
    ) {
        decisionHandler(.grant)
    }

    func ask(_ message: String, cancels: Bool, field: String?, answer: @escaping (Bool, String?) -> Void) {
        var shown = view.window?.rootViewController
        while let presented = shown?.presentedViewController { shown = presented }
        guard let shown else {
            NSLog("abide: no window to ask on: %@", message)
            return answer(false, nil)
        }
        let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
        if let field { alert.addTextField { $0.text = field } }
        if cancels { alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in answer(false, nil) }) }
        alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in answer(true, alert.textFields?.first?.text) })
        shown.present(alert, animated: true)
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping @MainActor () -> Void
    ) {
        ask(message, cancels: false, field: nil) { _, _ in completionHandler() }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping @MainActor (Bool) -> Void
    ) {
        ask(message, cancels: true, field: nil) { accepted, _ in completionHandler(accepted) }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptTextInputPanelWithPrompt prompt: String,
        defaultText: String?,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping @MainActor (String?) -> Void
    ) {
        ask(prompt, cancels: true, field: defaultText ?? "") { accepted, text in completionHandler(accepted ? text : nil) }
    }
}

struct Page: UIViewRepresentable {
    func makeCoordinator() -> Shell { Shell() }
    func makeUIView(context: Context) -> WKWebView { context.coordinator.view }
    func updateUIView(_ view: WKWebView, context: Context) {}
}

@main
struct App: SwiftUI.App {
    var body: some Scene {
        WindowGroup { Page() }
    }
}
`
