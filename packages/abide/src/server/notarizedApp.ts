import { rm } from 'node:fs/promises' // bun exposes no file removal of its own

import { messageOf } from '#shared/messageOf.ts'

import { ran } from './ran.ts'

/**
 * 38.236, 38.238 — submits the signed `.app` at `app` to Apple's notary service with the
 * `notarytool` keychain profile `profile` names, waits for its answer, and staples the ticket to the
 * `.app`; answers the refusal where the service does not accept it.
 *
 * The answer is read off `--output-format json` rather than the exit code: a submission the service
 * rejects is reported on stdout, with the id `notarytool log` reads the reasons by.
 */
export async function notarizedApp(
    app: string,
    profile: string,
): Promise<string | undefined> {
    const submission = `${app}.notarize.zip`
    try {
        await ran(['ditto', '-c', '-k', '--keepParent', app, submission])
        const child = Bun.spawn(
            [
                'xcrun',
                'notarytool',
                'submit',
                submission,
                '--keychain-profile',
                profile,
                '--wait',
                '--output-format',
                'json',
            ],
            { stdout: 'pipe', stderr: 'pipe' },
        )
        const [, written, said] = await Promise.all([
            child.exited,
            new Response(child.stdout).text(),
            new Response(child.stderr).text(),
        ])
        let answer: { id?: string | undefined; status?: string | undefined } =
            {}
        try {
            answer = JSON.parse(written)
        } catch {}
        if (answer.status !== 'Accepted')
            return answer.id === undefined
                ? `the notary service took no submission with the keychain profile ${profile}: ${`${said.trim()}\n${written.trim()}`.trim()}`
                : `the notary service answered ${answer.status ?? 'nothing'} for submission ${answer.id}. \`xcrun notarytool log ${answer.id} --keychain-profile ${profile}\` reads why.`
        await ran(['xcrun', 'stapler', 'staple', app])
        return undefined
    } catch (thrown) {
        return messageOf(thrown)
    } finally {
        await rm(submission, { force: true })
    }
}
