#!/usr/bin/env bun
// `abide-bridge <site> <code> [--agent <name>[=<path>]] [--full] [--env NAME=VALUE]... [-- <options>]` — the
// command an abide site shows you to connect an agent of yours to its assistant: Claude Code, Codex or
// Antigravity. `--agent` names which — `claude`, `codex` or `antigravity` — and its executable where it
// is not on PATH; with several here and none named, it asks. `--claude <path>` is `--agent
// claude=<path>`, as a handler installed before there was another passes it. Each `--env` sets a variable the agent runs with; whatever follows `--` is how you give
// a site what reaches this machine — `-- --tools WebSearch,WebFetch` for the built-in tools it asks for,
// or any option of Claude Code's own — and `--full` gives it everything your agent has.
//
// `abide-bridge install` takes the same options and builds and registers, on macOS, Linux or Windows,
// what opens the pairing link a site shows beside its command, so a click pairs instead of a terminal —
// every link it opens runs with the `--env` and the `--` options given here (44.44); `abide-bridge
// uninstall` takes it away. `abide-bridge forget [<site>]` stops always allowing a site, or every site.
// Run from a checkout — `bun packages/bridge/bin/abideBridge.ts install` — every link opens with the
// checkout's handler and runs its bridge, whatever release the link names (44.89).

import { type InstalledAgent, installedAgents } from '../src/agent.ts'
import { type AgentName, AGENTS } from '../src/AGENTS.ts'
import { allowedIn, forget } from '../src/allowedSites.ts'
import { bridge } from '../src/bridge.ts'
import {
    checkoutOf,
    handlerDirectory,
    install,
    installDirectory,
    uninstall,
} from '../src/install.ts'
import { messageOf } from '../src/messageOf.ts'

const USAGE =
    'usage: abide-bridge <site> <code> [--agent <claude|codex|antigravity>[=<path>]] [--full] [--env NAME=VALUE]... [-- <options>]\n       abide-bridge install [--agent <claude|codex|antigravity>[=<path>]] [--full] [--env NAME=VALUE]... [-- <options>]\n       abide-bridge uninstall\n       abide-bridge forget [<site>]'

const all = process.argv.slice(2)
const split = all.indexOf('--')
const args = split === -1 ? all : all.slice(0, split)
const visitorArgs = split === -1 ? [] : all.slice(split + 1)
let named: string | undefined
let full = false
// Passed by a link's handler that can ask the visitor which agent to run. 44.138.
let fromLink = false
const env: Record<string, string> = {}
const positional: string[] = []
let malformed = false
for (let index = 0; index < args.length; index++) {
    const arg = args[index] as string
    if (arg === '--agent' || arg === '--claude') {
        const value = args[++index]
        if (value === undefined) malformed = true
        else named = arg === '--claude' ? `claude=${value}` : value
    } else if (arg === '--full') full = true
    else if (arg === '--from-link') fromLink = true
    else if (arg === '--env') {
        const assignment = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/s.exec(
            args[++index] ?? '',
        )
        if (assignment === null) malformed = true
        else env[assignment[1] as string] = assignment[2] as string
    } else positional.push(arg)
}
const [site, code] = positional

if (
    malformed ||
    site === undefined ||
    (site !== 'uninstall' &&
        site !== 'install' &&
        site !== 'forget' &&
        code === undefined)
) {
    console.error(USAGE)
    process.exit(2)
}

/** The agent `--agent` names, found on this machine. */
function agentNamed(given: string): InstalledAgent {
    const [flag, path] = given.split(/=(.*)/s) as [string, string?]
    const name = (Object.keys(AGENTS) as AgentName[]).find(
        (agent) => AGENTS[agent].flag === flag,
    )
    if (name === undefined)
        throw new Error(
            `--agent ${flag} is none this bridge runs. Name claude, codex or antigravity.`,
        )
    const { command, label } = AGENTS[name]
    const found = Bun.which(path ?? command)
    if (found === null)
        throw new Error(
            path === undefined
                ? `${label} is not installed here: \`${command}\` is not on PATH. Install it, sign in, or name it with --agent ${flag}=<path>, and run this again.`
                : `${path} is no executable here. Name the path to ${label}, and run this again.`,
        )
    // Absolute, because an installed handler runs from no directory of the visitor's and on no shell's PATH.
    return { name, command: found }
}

/** The agents a run may use: the one named, or each found. */
function agentsHere(): InstalledAgent[] {
    if (named !== undefined) return [agentNamed(named)]
    const agents = installedAgents()
    if (agents.length === 0)
        throw new Error(
            'No agent is installed here: none of `claude`, `codex` and `agy` is on PATH. Install one, sign in, or name it with --agent <name>=<path>, and run this again.',
        )
    return agents
}

/** The one of `agents` this pairing runs, asked in the terminal where there are several. 44.130. */
function pickedOf(agents: readonly InstalledAgent[]): InstalledAgent {
    if (agents.length === 1) return agents[0] as InstalledAgent
    const flags = agents.map(({ name }) => AGENTS[name].flag).join(', ')
    if (!process.stdin.isTTY)
        throw new Error(
            `Several agents are installed here. Name one with --agent: ${flags}.`,
        )
    let listed = 'Which agent should this site use?\n'
    for (let index = 0; index < agents.length; index++)
        listed += `  ${index + 1}. ${AGENTS[(agents[index] as InstalledAgent).name].label}\n`
    console.error(listed)
    const agent = agents[Number(prompt('Number:')) - 1]
    if (agent === undefined)
        throw new Error(`None was picked. Name one with --agent: ${flags}.`)
    return agent
}

try {
    if (site === 'uninstall') {
        await uninstall()
        console.error(`Removed ${installDirectory()}.`)
    } else if (site === 'forget') {
        const forgotten = await forget(
            allowedIn(handlerDirectory(installDirectory())),
            code,
        )
        console.error(
            forgotten === 0
                ? `No site was always allowed${code === undefined ? '' : ` as ${code}`}.`
                : `Forgot ${forgotten === 1 ? 'one site' : `${forgotten} sites`}. The next link from ${forgotten === 1 ? 'it' : 'them'} asks you again.`,
        )
    } else {
        const agents = agentsHere()
        if (site === 'install') {
            const checkout = checkoutOf(import.meta.dir)
            const app = await install({
                bun: process.execPath,
                ...(named === undefined
                    ? {}
                    : { agent: agents[0] as InstalledAgent }),
                path: Bun.env.PATH ?? '',
                args: visitorArgs,
                full,
                env,
                ...(checkout === undefined ? {} : { checkout }),
            })
            console.error(
                `Installed ${app} for ${agents.map(({ name }) => AGENTS[name].label).join(', ')}. A site's pairing link now opens here, and asks you before it pairs. \`abide-bridge uninstall\` removes it.`,
            )
            if (checkout !== undefined)
                console.error(
                    `Every link runs the bridge in ${checkout}, whatever release it names, and your edits there are what the next link runs. Run install from a release to stop.`,
                )
        } else {
            const agent = pickedOf(agents)
            // The agent is started with this process's environment.
            Object.assign(process.env, env)
            await bridge({
                site,
                code: code as string,
                args: visitorArgs,
                full,
                agent,
                fromLink,
            })
        }
    }
    process.exit(0)
} catch (thrown) {
    console.error(messageOf(thrown))
    process.exit(1)
}
