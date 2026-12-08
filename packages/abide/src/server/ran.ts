/**
 * Runs `command`, answering what it wrote to stdout and throwing with what it said where it fails —
 * its stderr, and its stdout where a tool reports there too, as `swift build` reports a compile error.
 *
 * Both pipes are drained beside its exit, so a tool that fills one is not left waiting on a reader.
 */
export async function ran(command: string[]): Promise<string> {
    const child = Bun.spawn(command, { stdout: 'pipe', stderr: 'pipe' })
    const [code, written, said] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
    ])
    if (code !== 0) {
        const reported = `${said.trim()}\n${written.trim()}`.trim()
        throw new Error(`${command[0]} failed: ${reported || `exit ${code}`}`)
    }
    return written
}
