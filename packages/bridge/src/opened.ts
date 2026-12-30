// WHAT RUNS WHEN A PAIRING LINK IS OPENED: the handler `abide-bridge install` bundles beside the app it
// registers, started with the link — or, installed from a checkout (44.89), the checkout's own, which
// then runs the checkout's bridge whatever release the link names. It asks the visitor first (44.42) — unless they always allow the
// site for whoever the link's code was minted for (44.62) — then runs the release of the bridge the
// link names, as the command a site shows would — so a site is answered by the bridge that speaks its
// relay, while what asks is the one the visitor installed.
//
// RUN BY THE DESKTOP, NOT A SHELL: nothing of the visitor's login is here, so `bun` and the `PATH`
// each agent is looked for on are what install found (`settings.json`) — an npm-installed `claude` is a `node` script, and
// finds `node` only on the PATH it was installed from. Every line the bridge says is written to the
// log in the install directory, and shown as a notification as `notifier.ts` says.

import { appendFile } from 'node:fs/promises' // bun has no append of its own

import { type InstalledAgent, installedAgents } from './agent.ts'
import { type AgentName, AGENTS } from './AGENTS.ts'
import {
    allowAlways,
    allowedAs,
    allowedIn,
    allowedSites,
} from './allowedSites.ts'
import { APP_NAME } from './APP_NAME.ts'
import { BRIDGE_PATH } from './BRIDGE_PATH.ts'
import { namesPermissionMode } from './claudeTurn.ts'
import { type Answer, ask, choose, notify, type Question } from './desktop.ts'
import { grantFor, serversNamed } from './grant.ts'
import { siteIconIn } from './installed.ts'
import { messageOf } from './messageOf.ts'
import { noticeOf, notifier } from './notifier.ts'
import { type Pairing, pairingOf, withoutScheme } from './pairingLink.ts'
import { readLines } from './readLines.ts'
import { requestedLines } from './requestedLines.ts'
import { siteTls } from './siteTls.ts'

/**
 * What install found, kept beside this file: `bun` and the `PATH` it was run on — and what the visitor
 * gave it for every link (44.44): the agent its `--agent` named, the options after its `--` and each `--env`.
 */
export type HandlerSettings = {
    bun: string
    agent?: InstalledAgent
    path: string
    args: string[]
    /** `abide-bridge install --full`: every link's bridge is run `--full` (44.82). */
    full: boolean
    /** The bridge package install was run from, where it is a checkout rather than a release (44.89). */
    checkout?: string
    env: Record<string, string>
}

/** What a release that knew Claude Code alone kept in place of `args`, with where it found `claude`. */
type EarlierSettings = Omit<HandlerSettings, 'args'> & {
    claude: string
    claudeArgs: string[]
}

/**
 * The settings `kept` holds and the agents they run, looked for as the link opens so one installed
 * since is offered (44.137) — and where an earlier release found `claude`, that one still.
 */
export function agentsOf(kept: HandlerSettings | EarlierSettings): {
    settings: HandlerSettings
    agents: InstalledAgent[]
} {
    const earlier = 'claude' in kept
    const settings = earlier ? { ...kept, args: kept.claudeArgs } : kept
    if (settings.agent !== undefined)
        return { settings, agents: [settings.agent] }
    const agents = installedAgents(settings.env.PATH ?? settings.path)
    if (!earlier || Bun.which(kept.claude) === null) return { settings, agents }
    return {
        settings,
        agents: [
            { name: 'claudeCode', command: kept.claude },
            ...agents.filter(({ name }) => name !== 'claudeCode'),
        ],
    }
}

/** Whether the bridge a link runs knows every agent: a checkout's, or a release whose site said so. 44.136. */
function runsEveryAgent(pairing: Pairing, settings: HandlerSettings): boolean {
    return pairing.agents || settings.checkout !== undefined
}

/** Whether the visitor's options leave Claude Code in auto mode (44.81). */
function inAutoMode(args: readonly string[]): boolean {
    return !(
        namesPermissionMode(args) ||
        args.some((arg) => arg.startsWith('--dangerously-skip-permissions'))
    )
}

/**
 * Whether the question for `pairing` offers the site's own tools alone: where it asks for anything of
 * this machine's, and install did not already give every site everything. 44.86.
 */
export function offersSiteTools(
    pairing: Pairing,
    settings: HandlerSettings,
): boolean {
    return !settings.full && (pairing.full || pairing.tools.length > 0)
}

/**
 * What the visitor is asked before `pairing` runs (44.42), by the app `asker` names beside its site
 * where the site names one, with its `note` as its own words (44.91): a site asking for full access is named as asking for it, and none of its tools
 * (44.85); else each tool it asks for, and each MCP tool of a server their agent is not
 * configured with, `unserved` (44.65). Its icon is the caller's to lay on.
 */
export function question(
    pairing: Pairing,
    settings: HandlerSettings,
    unserved: readonly string[] = [],
    {
        name,
        note,
    }: { name?: string | undefined; note?: string | undefined } = {},
    agent: AgentName = 'claudeCode',
): Question {
    const { label, addServer } = AGENTS[agent]
    const site = withoutScheme(pairing.site)
    // The name is the site's to choose, so the site it is served from is always beside it.
    const asker = name === undefined ? site : `${name} (${site})`
    const owner = name ?? site
    // Held to the site's tools and the visitor's MCP servers, another agent asks before each of those.
    const auto =
        agent !== 'claudeCode'
            ? `${label} will ask you before anything risky.`
            : inAutoMode(settings.args)
              ? 'Claude Code will run with permissions in auto mode: it will do safe steps on its own and ask you before anything risky.'
              : ''
    // One headline at every level, and what is asked for read in the body, each level alike.
    const headline = `${asker} is requesting access to ${label}.`
    // 44.92 — what it asks of this machine, as what that lets it do, never a list of tool names.
    const said = [
        settings.full
            ? 'Requested from this computer: full access, which you gave every site when you installed the bridge.'
            : pairing.full
              ? `Requested from this computer: full access to everything ${label} can do.`
              : pairing.tools.length === 0
                ? 'Requested from this computer: nothing. It uses only its own tools.'
                : `Requested from this computer:\n• ${requestedLines(pairing.tools).join('\n• ')}`,
    ]
    // The site's own tools are approved without asking (44.81), so auto mode is said only of this machine's.
    if (settings.full || pairing.full || pairing.tools.length > 0)
        said.push(auto)
    if (unserved.length > 0 && !pairing.full && !settings.full)
        said.push(
            `You don’t have a ${serversNamed(unserved)} MCP server, so its tools won’t work. Add it with \`${addServer}\` first.`,
        )
    if (offersSiteTools(pairing, settings))
        said.push(
            'Only Site Tools is the safest option but may limit full functionality.',
        )
    // 44.91 — the app's own words, said to be its own, ahead of what the bridge says.
    if (note !== undefined) said.unshift(`From ${owner}: ${note}`)
    // A variable's value is only named, never shown: it is as likely a token as a host.
    const kept = [...settings.args, ...Object.keys(settings.env)]
    if (kept.length > 0)
        said.push(
            `It also gets what you gave install for every site: ${kept.join(' ')}.`,
        )
    let body = ''
    for (const paragraph of said)
        if (paragraph.trim() !== '')
            body += `${body === '' ? '' : '\n\n'}${paragraph.trim()}`
    return { title: owner, headline, body, icon: undefined }
}

/**
 * The bridge the link names, run as the command a site shows would run it (44.32), with the options
 * install kept ahead of the link's tools (44.44).
 */
export function bridgeArguments(
    pairing: Pairing,
    settings: HandlerSettings,
    agent: InstalledAgent,
): string[] {
    const args = argsOf(pairing, settings)
    return [
        settings.bun,
        ...(settings.checkout === undefined
            ? ['x', `@abide/bridge@${pairing.version}`]
            : [`${settings.checkout}/bin/abideBridge.ts`]),
        pairing.site,
        pairing.code,
        ...(runsEveryAgent(pairing, settings)
            ? [
                  '--agent',
                  `${AGENTS[agent.name].flag}=${agent.command}`,
                  '--from-link',
              ]
            : ['--claude', agent.command]),
        ...(settings.full || pairing.full ? ['--full'] : []),
        ...(args.length === 0 ? [] : ['--', ...args]),
    ]
}

/** The options after `--` the bridge for `pairing` is run with: install's, then the link's tools. */
function argsOf(pairing: Pairing, settings: HandlerSettings): string[] {
    const args = [...settings.args]
    if (pairing.tools.length > 0) args.push('--tools', pairing.tools.join(','))
    return args
}

/**
 * The `PATH` the bridge runs on: the directories of `bun` and `agent`, then the one install was run
 * on, joined by the platform's separator — `;` on Windows.
 */
export function searchPath(
    settings: HandlerSettings,
    agent: InstalledAgent,
): string {
    const separator = process.platform === 'win32' ? ';' : ':'
    const directories: string[] = []
    for (const directory of [
        directoryOf(settings.bun),
        directoryOf(agent.command),
        ...settings.path.split(separator),
    ])
        if (directory !== '' && !directories.includes(directory))
            directories.push(directory)
    return directories.join(separator)
}

function directoryOf(file: string): string {
    return file.slice(
        0,
        Math.max(file.lastIndexOf('/'), file.lastIndexOf('\\')),
    )
}

/** The longest app name the question shows; a longer one is cut, so it cannot push the site out of view. */
const LONGEST_NAME = 60
/** The longest note the question shows: a sentence on why, never a page that buries the question. 44.91. */
const LONGEST_NOTE = 200

/**
 * What a site wrote, as one line a reader sees: each control character a space, each run of spaces one,
 * and cut at `longest` with an ellipsis where it ran past — or `undefined` where nothing is left.
 */
function oneLine(written: unknown, longest: number): string | undefined {
    if (typeof written !== 'string') return undefined
    const line = written
        .replace(/\p{Cc}/gu, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    if (line === '') return undefined
    return line.length > longest ? `${line.slice(0, longest - 1)}…` : line
}

/** Told the name and the icon of the app a link is from. */
type Met = (name: string | undefined, icon: Uint8Array | undefined) => void

const NO_ASKER = { holder: undefined, name: undefined, note: undefined }

/**
 * Who `pairing`'s code was minted for, as `/__abide/bridge` names them (44.63), the app's name and the
 * note the code was minted with (44.91), or `undefined` for each the site names none of — a release
 * before it did, or a code it did not mint.
 */
export async function askerOf(
    pairing: Pick<Pairing, 'site' | 'code'>,
): Promise<{
    holder: string | undefined
    name: string | undefined
    note: string | undefined
}> {
    try {
        const answer = await fetch(
            `${pairing.site}${BRIDGE_PATH}?holder=${encodeURIComponent(pairing.code)}`,
            { tls: siteTls(), signal: AbortSignal.timeout(10_000) },
        )
        if (!answer.ok) {
            await answer.body?.cancel()
            return NO_ASKER
        }
        const { holder, name, note } = (await answer.json()) as {
            holder?: unknown
            name?: unknown
            note?: unknown
        }
        return {
            holder:
                typeof holder === 'string' && holder !== ''
                    ? holder
                    : undefined,
            name: oneLine(name, LONGEST_NAME),
            note: oneLine(note, LONGEST_NOTE),
        }
    } catch {
        return NO_ASKER
    }
}

/** The largest icon the question shows: an app icon is a few hundred kilobytes at most. */
const LARGEST_ICON = 1024 * 1024
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

/**
 * The icon `site` publishes at `/icon.png`, abide's app icon (44.90), or `undefined` where
 * it publishes none, it is no PNG, or it is larger than any app icon — the question waits on it, so it
 * is given three seconds.
 */
export async function iconOf(site: string): Promise<Uint8Array | undefined> {
    try {
        const answer = await fetch(`${site}/icon.png`, {
            tls: siteTls(),
            signal: AbortSignal.timeout(3_000),
        })
        const declared = Number(answer.headers.get('content-length') ?? 0)
        if (!answer.ok || declared > LARGEST_ICON) {
            await answer.body?.cancel()
            return undefined
        }
        const bytes = await answer.bytes()
        if (bytes.length > LARGEST_ICON) return undefined
        for (let at = 0; at < PNG_SIGNATURE.length; at++)
            if (bytes[at] !== PNG_SIGNATURE[at]) return undefined
        return bytes
    } catch {
        return undefined
    }
}

/** The MCP tools `pairing` asks for whose server the visitor's `agent` is not configured with. 44.65. */
export async function unservedOf(
    pairing: Pairing,
    settings: HandlerSettings,
    agent: AgentName,
): Promise<string[]> {
    // An unreadable config is no server here: the bridge says why when it runs.
    const { grant } = await grantFor(
        pairing.tools,
        argsOf(pairing, settings),
        settings.full,
        agent,
        () => {},
    )
    return grant.unserved
}

/** `pairing` with only the site's own tools: none of this machine's, and not full. 44.86. */
function siteToolsOnly(pairing: Pairing): Pairing {
    return { ...pairing, tools: [], full: false }
}

/**
 * `pairing` as the visitor allows it, or `undefined` where they do not: unasked where they allowed its
 * site before for the holder its code was minted for, as they allowed it then (44.62), else as
 * `askVisitor` answers — offering the site's own tools alone where it asks for anything of this
 * machine's (44.86) — keeping what they allowed in `allowedFile` where the site named a holder (44.88).
 * `met` is told the app's name and icon before anything is said of it.
 */
export async function consented(
    pairing: Pairing,
    settings: HandlerSettings,
    installed: readonly InstalledAgent[],
    allowedFile: string,
    askVisitor: (
        question: Question,
        offerSiteTools: boolean,
    ) => Promise<Answer>,
    askAgent: (
        site: Pick<Question, 'title' | 'icon'>,
        agents: readonly InstalledAgent[],
    ) => Promise<InstalledAgent | undefined>,
    say: (line: string) => void,
    met: Met,
): Promise<{ pairing: Pairing; agent: InstalledAgent } | undefined> {
    // None waits on another, and the asker and the icon are each a round trip to the site.
    const [asker, icon, allowed] = await Promise.all([
        askerOf(pairing),
        iconOf(pairing.site),
        allowedSites(allowedFile),
    ])
    met(asker.name, icon)
    const owner = asker.name ?? withoutScheme(pairing.site)
    const every = runsEveryAgent(pairing, settings)
    // 44.140 — the one the site names, whichever others are here.
    const only = every ? pairing.agent : 'claudeCode'
    const agents =
        only === undefined
            ? installed
            : installed.filter(({ name }) => name === only)
    if (agents.length === 0) {
        say(
            pairing.agent !== undefined
                ? settings.agent !== undefined &&
                  settings.agent.name !== pairing.agent
                    ? `${owner} pairs with ${AGENTS[pairing.agent].label} alone, and abide-bridge install named ${AGENTS[settings.agent.name].label}. Run install again without --agent, or with --agent ${AGENTS[pairing.agent].flag}.`
                    : `${owner} pairs with ${AGENTS[pairing.agent].label} alone. It is not installed here.`
                : every
                  ? 'No agent is installed here. Install Claude Code, Codex or Antigravity, sign in, and open the link again.'
                  : `${owner} runs an older release, which works with Claude Code alone. It is not installed here.`,
        )
        return undefined
    }
    // 44.130 — picked once, before what it may do is asked: what each may be given is its own.
    const kept = allowed.find(
        (site) =>
            site.site === pairing.site &&
            site.holder === asker.holder &&
            site.agent !== undefined,
    )?.agent
    const picked = pairing.choose
        ? undefined
        : agents.find(({ name }) => name === kept)
    const agent =
        picked ??
        (agents.length > 1
            ? await askAgent({ title: owner, icon }, agents)
            : agents[0])
    if (agent === undefined) return undefined
    // An install run `--full` gives full access to every link, so a link's ask for it is moot.
    const asksFull = pairing.full && !settings.full
    const { holder } = asker
    const before =
        holder === undefined
            ? undefined
            : allowedAs(
                  allowed,
                  pairing.site,
                  holder,
                  {
                      tools: pairing.tools,
                      full: asksFull,
                  },
                  agent.name,
              )
    if (before !== undefined && holder !== undefined) {
        say(`Pairing with ${owner}, which you always allow.`)
        if (agent.name !== kept)
            await allowAlways(
                allowedFile,
                pairing.site,
                holder,
                [],
                undefined,
                agent.name,
            )
        return {
            pairing:
                before.granted === 'siteTools'
                    ? siteToolsOnly(pairing)
                    : pairing,
            agent,
        }
    }
    const unserved = await unservedOf(pairing, settings, agent.name)
    const answer = await askVisitor(
        {
            ...question(pairing, settings, unserved, asker, agent.name),
            icon,
        },
        offersSiteTools(pairing, settings),
    )
    if (answer === 'deny') return undefined
    const allowedAsAnswered =
        answer === 'siteTools' ? siteToolsOnly(pairing) : pairing
    if (holder !== undefined)
        await allowAlways(
            allowedFile,
            pairing.site,
            holder,
            allowedAsAnswered.tools,
            answer === 'siteTools'
                ? 'siteTools'
                : asksFull
                  ? 'full'
                  : undefined,
            agent.name,
        )
    return { pairing: allowedAsAnswered, agent }
}

/**
 * Opens `link` with the settings and the allowed sites kept in `directory`: asks the visitor, then runs
 * the bridge until it ends. Answers the exit code.
 */
export async function open(link: string, directory: string): Promise<number> {
    const pairing = pairingOf(link)
    // A link that names no site is the bridge's own to speak of.
    const about = pairing === undefined ? APP_NAME : new URL(pairing.site).host
    const installed = `${directory}/..`
    let name: string | undefined
    let siteIcon: Promise<string | undefined> = Promise.resolve(undefined)
    const notifications = notifier(async (notice) =>
        notify(notice, installed, await siteIcon),
    )
    const log = `${installed}/bridge.log`
    let logged = Promise.resolve()
    /** Writes `line` to the log alone. */
    function record(line: string): void {
        console.error(line)
        logged = logged.then(() =>
            appendFile(log, `${new Date().toISOString()} ${line}\n`).catch(
                () => {},
            ),
        )
    }
    function say(line: string): void {
        record(line)
        notifications.show(noticeOf(line, about, name))
    }
    /** Titles what is said from here by the app, and keeps its icon where a notification can show one. */
    function met(
        named: string | undefined,
        icon: Uint8Array | undefined,
    ): void {
        name = named
        if (
            pairing === undefined ||
            icon === undefined ||
            process.platform === 'darwin'
        )
            return
        const file = siteIconIn(installed, pairing.site)
        siteIcon = Bun.write(file, icon).then(
            () => file,
            () => undefined,
        )
    }
    async function settled(code: number): Promise<number> {
        await notifications.settled()
        await logged
        return code
    }
    try {
        return settled(await pairWith(pairing, directory, say, record, met))
    } catch (thrown) {
        // The applet discards this process's output, so a throw is only seen if it is said.
        say(`The bridge could not open: ${messageOf(thrown)}`)
        return settled(1)
    }
}

async function pairWith(
    pairing: Pairing | undefined,
    directory: string,
    say: (line: string) => void,
    record: (line: string) => void,
    met: Met,
): Promise<number> {
    if (pairing === undefined) {
        say('That link isn’t one this bridge can pair with.')
        return 1
    }
    const { settings, agents } = agentsOf(
        await Bun.file(`${directory}/settings.json`).json(),
    )
    record(`${pairing.site} asks for @abide/bridge ${pairing.version}.`)
    const allowed = await consented(
        pairing,
        settings,
        agents,
        allowedIn(directory),
        ask,
        choose,
        say,
        met,
    )
    if (allowed === undefined) return 0
    const running = Bun.spawn(
        bridgeArguments(allowed.pairing, settings, allowed.agent),
        {
            stdout: 'ignore',
            stderr: 'pipe',
            // The visitor's own `--env` last, so a `PATH` they gave install wins over the one it found.
            env: {
                ...Bun.env,
                PATH: searchPath(settings, allowed.agent),
                ...settings.env,
            },
        },
    )
    for await (const line of readLines(
        running.stderr as ReadableStream<Uint8Array>,
    )) {
        const said = line.trim()
        if (said !== '') say(said)
    }
    return running.exited
}

if (import.meta.main)
    process.exit(await open(process.argv[2] ?? '', import.meta.dir))
