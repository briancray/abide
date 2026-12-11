#!/usr/bin/env bun
/*
Moves the zed extension's grammar pin to the last commit that touched `editors/tree-sitter-abide`.
Zed fetches the grammar at the pinned commit, and a commit cannot name its own hash, so a grammar
change is always followed by a commit that moves the pin — `packages/abide/tests/grammarPin.test.ts`
fails until it is.
*/
import { $ } from 'bun'

export const GRAMMAR_DIRECTORY = 'editors/tree-sitter-abide'
export const EXTENSION_MANIFEST = 'editors/zed/extension.toml'
const PIN = /^(\[grammars\.abide\][^[]*?^commit = ")([0-9a-f]{40})(")/m

export async function lastGrammarCommit(root: string): Promise<string> {
    return (
        await $`git log -1 --format=%H -- ${GRAMMAR_DIRECTORY}`.cwd(root).text()
    ).trim()
}

export function pinnedCommit(manifest: string): string | undefined {
    return PIN.exec(manifest)?.[2]
}

if (import.meta.main) {
    const root = (await $`git rev-parse --show-toplevel`.text()).trim()
    const path = `${root}/${EXTENSION_MANIFEST}`
    const manifest = await Bun.file(path).text()
    const latest = await lastGrammarCommit(root)
    const pinned = pinnedCommit(manifest)
    if (pinned === undefined)
        throw new Error(
            `no \`commit\` under [grammars.abide] in ${EXTENSION_MANIFEST}`,
        )
    if (pinned === latest) {
        console.log(`grammar pin already at ${latest.slice(0, 9)}`)
    } else {
        await Bun.write(path, manifest.replace(PIN, `$1${latest}$3`))
        console.log(
            `grammar pin ${pinned.slice(0, 9)} -> ${latest.slice(0, 9)} — commit ${EXTENSION_MANIFEST}`,
        )
    }
}
