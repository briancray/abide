import { type Build, isNativeBuild, NATIVE_SYSTEMS } from '#shared/BUILDS.ts'

/**
 * 38.47, 38.354 — the platforms `abide build` writes an executable of `made` for: each one `target`
 * names, comma-separated, else this machine (`undefined`) — save a native build made off its own
 * operating system, which is for that system on this machine's architecture.
 */
export function executableTargets(
    made: Build,
    target: string | undefined,
    platform: string = process.platform,
    architecture: string = process.arch,
): (string | undefined)[] {
    if (target !== undefined) return target.split(',')
    if (!isNativeBuild(made)) return [undefined]
    const system = NATIVE_SYSTEMS[made]
    return [
        platform === system.process
            ? undefined
            : `${system.target}-${architecture}`,
    ]
}
