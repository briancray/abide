import type { NativeBuild } from '#shared/BUILDS.ts'
import { ICON_ADDRESSES } from '#shared/NATIVE_FILES.ts'

import { iconAccent } from './iconAccent.ts'
import { ran } from './ran.ts'

/**
 * The icon the launcher page shows, as a data URL, and the accent it takes from it, out of the public
 * files in `published` — or nothing where they hold no icon `made`'s app is drawn from.
 *
 * 38.101 — drawn small first: the accent is a fact about the picture, not its pixels. THE PNG WHERE
 * THERE IS ONE, though the Mac's own icon is the `.icns` first (38.79): `Bun.Image` reads no `.icns`,
 * so one alone is drawn by `sips`, into `scratch`.
 */
export async function launcherIcon(
    published: string,
    made: NativeBuild,
    scratch: string,
): Promise<{ icon: string; accent: string | undefined } | undefined> {
    const png = Bun.file(`${published}${ICON_ADDRESSES.png}`)
    const icns = `${published}${ICON_ADDRESSES.icns}`
    let drawn: (size: number) => Promise<Uint8Array>
    if (await png.exists()) {
        const bytes = await png.bytes()
        drawn = (size) => new Bun.Image(bytes).resize(size, size).png().bytes()
    } else if (made === 'macos' && (await Bun.file(icns).exists()))
        drawn = async (size) => {
            const path = `${scratch}/icon-${size}.png`
            const side = String(size)
            const format = ['-s', 'format', 'png', '-z', side, side]
            await ran(['sips', ...format, icns, '--out', path])
            return Bun.file(path).bytes()
        }
    else return undefined
    const warned = (thrown: Error): undefined => {
        console.warn(`abide build --${made}: ${thrown.message}`)
    }
    const [shown, sampled] = await Promise.all([
        drawn(256).catch(warned),
        drawn(64).catch(warned),
    ])
    if (shown === undefined) return undefined
    return {
        icon: `data:image/png;base64,${shown.toBase64()}`,
        accent: sampled === undefined ? undefined : iconAccent(sampled),
    }
}
