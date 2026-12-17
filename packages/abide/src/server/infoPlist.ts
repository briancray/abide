import { escapeText } from '#shared/escapeText.ts'

import type { AppPackage } from './config.ts'
import { UNVERSIONED } from './UNVERSIONED.ts'

/** The identifier a bundle of `executable` is installed and kept by, on every platform. 38.87. */
export function bundleIdentifier(executable: string): string {
    return `abide.app.${executable.replace(/[^A-Za-z0-9.-]/g, '-')}`
}

/**
 * What every bundle abide writes names itself by, whatever the platform: its executable, its
 * identifier, the name the person sees and its version (38.87), and the loopback or remote server it
 * reaches over http (38.71).
 */
export function bundleEntries(
    executable: string,
    name: string,
    identity: AppPackage,
): [string, string][] {
    const version = identity.version ?? UNVERSIONED
    return [
        ['CFBundleExecutable', `<string>${escapeText(executable)}</string>`],
        [
            'CFBundleIdentifier',
            `<string>${bundleIdentifier(executable)}</string>`,
        ],
        ['CFBundleName', `<string>${escapeText(name)}</string>`],
        ['CFBundleDisplayName', `<string>${escapeText(name)}</string>`],
        ['CFBundlePackageType', '<string>APPL</string>'],
        ['CFBundleShortVersionString', `<string>${version}</string>`],
        ['CFBundleVersion', `<string>${version}</string>`],
        [
            'NSAppTransportSecurity',
            '<dict><key>NSAllowsArbitraryLoads</key><true/></dict>',
        ],
    ]
}

/**
 * The `Info.plist` a bundle names its executable, its identity and its icon in.
 *
 * 38.87 — `executable` names the file and the identifier, which the platform keys what it keeps
 * for the app by, and `name` what the person sees.
 */
export function infoPlist(
    executable: string,
    name: string,
    identity: AppPackage,
    icon: boolean,
): string {
    const entries: [string, string][] = [
        ...(icon
            ? ([['CFBundleIconFile', '<string>icon</string>']] as [
                  string,
                  string,
              ][])
            : []),
        ...bundleEntries(executable, name, identity),
        ['LSMinimumSystemVersion', '<string>13.0</string>'],
        ['NSHighResolutionCapable', '<true/>'],
        ['NSPrincipalClass', '<string>NSApplication</string>'],
        ...usageEntries(name),
    ]
    return plistOf(entries)
}

/**
 * 38.194, 38.339 — the reasons the platform shows as it asks for the camera, the microphone and the
 * person's location. WebKit offers a page none of the three where the bundle names no reason.
 */
export function usageEntries(name: string): [string, string][] {
    return [
        [
            'NSCameraUsageDescription',
            `<string>${escapeText(name)} uses the camera when a page of it asks.</string>`,
        ],
        [
            'NSMicrophoneUsageDescription',
            `<string>${escapeText(name)} uses the microphone when a page of it asks.</string>`,
        ],
        [
            'NSLocationUsageDescription',
            `<string>${escapeText(name)} uses your location when a page of it asks.</string>`,
        ],
        [
            'NSLocationWhenInUseUsageDescription',
            `<string>${escapeText(name)} uses your location when a page of it asks.</string>`,
        ],
    ]
}

/** A property list whose root dictionary holds `entries`, each value already written as XML. */
export function plistOf(
    entries: readonly (readonly [string, string])[],
): string {
    let body = ''
    for (const [key, value] of entries)
        body += `    <key>${key}</key>\n    ${value}\n`
    return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
${body}</dict>
</plist>
`
}
