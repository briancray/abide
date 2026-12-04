// 44.125 — CLAUDE CODE ANSWERS FOR ITSELF TO macOS. A process another one spawns is, by default, that
// process's responsibility: what it touches is asked of the spawner, by the spawner's signature. The
// disclaim is an attribute of `posix_spawn`, which `Bun.spawn` does not take, so the command runs
// through THIS executable as bun (`BUN_BE_BUN`, which a compiled app answers as bun does) with a
// script that `posix_spawn`s it with `POSIX_SPAWN_SETEXEC`: the script's process BECOMES the command,
// keeping its pid and its pipes, so the `Bun.Subprocess` that started it is the command's. Spawning a
// child of its own instead would leave the pipes on a process between the two.
//
// The script is written as text: a function's source does not survive a bytecode build.

// `0x40` is `POSIX_SPAWN_SETEXEC`, from `<spawn.h>`.
const SCRIPT = `const { dlopen, ptr } = require('bun:ffi')
const system = dlopen('/usr/lib/libSystem.B.dylib', {
    posix_spawnattr_init: { args: ['ptr'], returns: 'i32' },
    posix_spawnattr_setflags: { args: ['ptr', 'i16'], returns: 'i32' },
    responsibility_spawnattrs_setdisclaim: { args: ['ptr', 'i32'], returns: 'i32' },
    posix_spawn: { args: ['ptr', 'ptr', 'ptr', 'ptr', 'ptr', 'ptr'], returns: 'i32' },
}).symbols
const [, file, ...args] = process.argv
delete process.env.BUN_BE_BUN
const path = Bun.which(file, { PATH: process.env.PATH ?? '' })
if (path === null) {
    console.error(\`abide-bridge: no \${file} on the PATH\`)
    process.exit(127)
}
const held = []
const strings = (list) => {
    const pointers = new BigUint64Array(list.length + 1)
    for (let index = 0; index < list.length; index++) {
        const text = Buffer.from(\`\${list[index]}\\0\`)
        held.push(text)
        pointers[index] = BigInt(ptr(text))
    }
    return pointers
}
const environment = []
for (const [name, value] of Object.entries(process.env)) environment.push(\`\${name}=\${value}\`)
const attributes = new BigUint64Array(1)
system.posix_spawnattr_init(attributes)
system.posix_spawnattr_setflags(attributes, 0x40)
system.responsibility_spawnattrs_setdisclaim(attributes, 1)
const failed = system.posix_spawn(null, Buffer.from(\`\${path}\\0\`), null, attributes, strings([file, ...args]), strings(environment))
console.error(\`abide-bridge: could not start \${path}: errno \${failed}\`)
process.exit(126)
`

/** `cmd` run with `env`, as `Bun.spawn` is handed it to run with no responsibility of this process's. */
export function disclaimed(
    cmd: readonly string[],
    env: Record<string, string | undefined>,
): { cmd: string[]; env: Record<string, string | undefined> } {
    // Responsibility is macOS's alone.
    if (process.platform !== 'darwin') return { cmd: [...cmd], env }
    return {
        cmd: [process.execPath, '-e', SCRIPT, ...cmd],
        env: { ...env, BUN_BE_BUN: '1' },
    }
}
