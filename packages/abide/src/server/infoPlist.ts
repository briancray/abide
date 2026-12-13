import { escapeText } from '#shared/escapeText.ts'

import type { AppPackage } from './config.ts'
import { UNVERSIONED } from './UNVERSIONED.ts'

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
        ['CFBundleExecutable', `<string>${escapeText(executable)}</string>`],
        [
            'CFBundleIdentifier',
            `<string>abide.app.${executable.replace(/[^A-Za-z0-9.-]/g, '-')}</string>`,
        ],
        ['CFBundleName', `<string>${escapeText(name)}</string>`],
        ['CFBundleDisplayName', `<string>${escapeText(name)}</string>`],
        ['CFBundlePackageType', '<string>APPL</string>'],
        [
            'CFBundleShortVersionString',
            `<string>${identity.version ?? UNVERSIONED}</string>`,
        ],
        [
            'CFBundleVersion',
            `<string>${identity.version ?? UNVERSIONED}</string>`,
        ],
        ['LSMinimumSystemVersion', '<string>13.0</string>'],
        ['NSHighResolutionCapable', '<true/>'],
        ['NSPrincipalClass', '<string>NSApplication</string>'],
        // 38.71 — the app served on loopback over http, and one connected to wherever it runs.
        [
            'NSAppTransportSecurity',
            '<dict><key>NSAllowsArbitraryLoads</key><true/></dict>',
        ],
        // 38.194 — the reasons the platform shows as it asks; WebKit offers a page none of the
        // three where the bundle names no reason.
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
    return plistOf(entries)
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
