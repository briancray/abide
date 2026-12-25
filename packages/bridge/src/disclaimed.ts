// 44.125 — CLAUDE CODE ANSWERS FOR ITSELF TO macOS. A process another one spawns is, by default, that
// process's responsibility: what it touches is asked of the spawner, by the spawner's signature. The
// disclaim is an attribute of `posix_spawn`, which `Bun.spawn` does not take, so what is spawned is
// THIS executable, which becomes the command (`disclaimedExec`).

import { DISCLAIMED_VARIABLE } from './DISCLAIMED_VARIABLE.ts'

// The root bun mounts a compiled executable's own files at.
const EXECUTABLE_ROOT = '/$bunfs/'

/** `cmd` run with `env`, as `Bun.spawn` is handed it to run with no responsibility of this process's. */
export function disclaimed(
    cmd: readonly string[],
    env: Record<string, string | undefined>,
): { cmd: string[]; env: Record<string, string | undefined> } {
    // Responsibility is macOS's alone.
    if (process.platform !== 'darwin') return { cmd: [...cmd], env }
    // bun is handed the file; a compiled app's entry holds it already.
    const script = Bun.main.startsWith(EXECUTABLE_ROOT)
        ? []
        : [Bun.fileURLToPath(new URL('./disclaimedExec.ts', import.meta.url))]
    return {
        cmd: [process.execPath, ...script, ...cmd],
        env: { ...env, [DISCLAIMED_VARIABLE]: '1' },
    }
}
