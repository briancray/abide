import { mkdtemp, rm } from 'node:fs/promises' // bun exposes no temporary directory or removal of its own
import { tmpdir } from 'node:os' // bun exposes no temporary directory of its own
import { dirname } from 'node:path' // bun exposes no path helpers of its own

import { spawned } from '@abide/harness/gate'

import { newUpdateKey } from '#server/updateFeed.ts'

import { BIN } from './builtApp.ts'

const made: string[] = []

/** A fresh directory outside the repo, removed by `removeWorkspaces`. */
export async function workspace(): Promise<string> {
    const directory = await mkdtemp(`${tmpdir()}/abide-native-`)
    made.push(directory)
    return directory
}

export async function removeWorkspaces(): Promise<void> {
    for (const directory of made)
        await rm(directory, { recursive: true, force: true })
    made.length = 0
}

/**
 * `abide build --native` on the app under `root`, writing the `.app` `out` names — which is
 * `<directory>/native/<Name>.app`, where 38.273 puts it below `--out <directory>` — with a fresh
 * update key and nothing of the machine's own to sign or notarize with, save what `environment` sets.
 */
export async function nativeBuild(
    root: string,
    out: string,
    flags: string[] = [],
    environment: Record<string, string | undefined> = {},
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
    return spawned(
        [
            'bun',
            BIN,
            'build',
            '--native',
            '--root',
            `${root}/src`,
            '--out',
            dirname(dirname(out)),
            ...flags,
        ],
        {
            // A Swift package built from nothing takes most of a minute alone, and longer beside
            // the rest of the gate.
            deadline: 240_000,
            cwd: dirname(dirname(out)),
            env: {
                ...process.env,
                ABIDE_UPDATE_KEY: await newUpdateKey(),
                ABIDE_SIGN_IDENTITY: undefined,
                ABIDE_PROVISIONING_PROFILE: undefined,
                ABIDE_NOTARY_PROFILE: undefined,
                ...environment,
            },
        },
    )
}
