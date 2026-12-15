// THE MAC APP'S FILES. Its two pages of its own sit in the root's `macos` directory, the Mac
// build's (23.34), found by name rather than by route (23.37); its bundle's files sit in that
// directory's `lib`, a fence (38.265); the icons are public files, so they are wherever the address
// they answer at says (36.10).

import type { Platform } from './BUILDS.ts'

/** The root's directory for what the Mac build alone carries. 23.34. */
export const MACOS_DIRECTORY = 'macos' satisfies Platform

/** Where the Mac app's bundle files sit: the Mac build's `lib`. 38.265. */
export const MACOS_BUNDLE_DIRECTORY = `${MACOS_DIRECTORY}/lib`

/** 38.266 — the directory the Mac build's files stood in before it was named for its platform. */
export const RETIRED_NATIVE_DIRECTORY = 'native'

/** The `.abide` the native launcher renders. 38.80, 38.82. */
export const LAUNCHER_PAGE = `${MACOS_DIRECTORY}/launcher.abide`

/** The `.abide` the menu bar extra's panel shows. 38.167. */
export const MENU_BAR_PAGE = `${MACOS_DIRECTORY}/menubar.abide`

/** The keys the native app's `Info.plist` carries over abide's own. 38.225. */
export const INFO_PLIST = `${MACOS_BUNDLE_DIRECTORY}/Info.plist`

/** The entitlements the native app is signed with over abide's own. 38.228. */
export const ENTITLEMENTS_PLIST = `${MACOS_BUNDLE_DIRECTORY}/entitlements.plist`

/** The addresses of the native app's icon, the `.icns` first. 38.79. */
export const ICON_ADDRESSES = { icns: '/icon.icns', png: '/icon.png' } as const

/** 38.166 — the public file the menu bar extra is drawn from, as a template image. */
export const MENU_BAR_ICON_ADDRESS = '/icon-menubar.png'
