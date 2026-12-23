import type { Build } from '#shared/BUILDS.ts'

/**
 * 38.47, 38.354 — the platforms `abide build` writes an executable of `made` for: each one `target`
 * names, comma-separated, else this machine (`undefined`) — save the Linux build, which is Linux's
 * wherever it is made, so off Linux it is for Linux on this machine's architecture.
 */
export function executableTargets(
    made: Build,
    target: string | undefined,
    platform: string = process.platform,
    architecture: string = process.arch,
): (string | undefined)[] {
    if (target !== undefined) return target.split(',')
    return [
        made === 'linux' && platform !== 'linux'
            ? `linux-${architecture}`
            : undefined,
    ]
}
