// 44.13 — THE RELAY BETWEEN A PAGE AND THE AGENT ON ITS VISITOR'S MACHINE. A browser cannot reach
// a process on its own machine from an https page — Safari refuses it as mixed content, and Chrome
// asks a local-network permission of every site — so the bridge dials OUT, to this address:
//
//   GET  /__abide/bridge?code=…   the pairing, answered by a server-sent stream of what the bridge is
//                                 to do: the token it posts with, each turn, each call, each tool
//                                 reply, a cancel. `&agent=…` names the agent it runs
//                                 (44.134), `&calls=1` says the bridge makes calls (44.96),
//                                 `&connects=1` that it keeps a server open for them (44.112).
//   GET  /__abide/bridge?holder=… who a code was minted for, as an opaque string, without spending it, the app's name and the note it was minted with
//                                 (44.63): what a bridge always allowing a site checks a link against.
//   GET  /__abide/bridge          the same stream, resumed by the token after it dropped (44.26).
//   POST /__abide/bridge          what the bridge reports, one frame per line: a turn's events, the
//                                 MCP requests and permission prompts its agent made, the turn's
//                                 end or failure, a call's answer or refusal, and the tools the
//                                 pairing asked for that it cannot give (44.61).
//
// A PAIRING IS TO A BROWSER — the `abide-caller` its page carries (26.5) — and to whoever was signed
// in there when its code was minted (44.33), for as long as the bridge's stream is open, or
// resumable. HELD IN THIS PROCESS: an app served by several needs a visitor's requests to reach the
// one its bridge dialed.
//
// Every frame on that stream is written here; what the rest of the server sees is a turn run, a
// pairing's status as it changes, and a pairing code.
//
// 44.77 — THE NATIVE APP'S OWN BRIDGE is one more `Bridge`, filed under no pairing: its frames are
// read in this process by the same core a bridge runs (`@abide/bridge/serveTurns`), and its reports
// land here as a post's would. It stands in for any pairing a request from the window asks after.

import { type InstalledAgent, installedAgents } from '@abide/bridge/agent'
import { type AgentName, AGENTS } from '@abide/bridge/AGENTS'
import {
    QUESTION_TOOL,
    serverOf,
    takeFlag,
    visitorServers,
} from '@abide/bridge/grant'

import type { BridgeStatus } from '#shared/BridgeStatus.ts'
import { isFailed } from '#shared/Failed.ts'
import { appName, namedLogger } from '#shared/log.ts'
import { randomToken } from '#shared/randomToken.ts'
import { refuse } from '#shared/refuse.ts'

import { answered } from './answerFailure.ts'
import { bodyWithin } from './answerRpc.ts'
import { framed } from './answerValue.ts'
import type { AgentEvent, ToolAnswer } from './assistant.ts'
import { bearerOf } from './bearerOf.ts'
import { callerOf } from './callerOf.ts'
import { APP_PACKAGE, config } from './config.ts'
import { ExpiringCodes } from './ExpiringCodes.ts'
import { fileIn } from './fileIn.ts'
import { HOOKS, inOrder } from './hooks.ts'
import { Inbox } from './Inbox.ts'
import { holdWindowCredential } from './nativeWindow.ts'
import { OWN_BRIDGE_APP } from './OWN_BRIDGE_APP.ts'
import { holderOf, signedInAs } from './principal.ts'
import { RESUME_MILLISECONDS } from './RESUME_MILLISECONDS.ts'
import { onSignInChanged } from './signInChanged.ts'

/**
 * What a turn hears from the bridge, in the order the bridge posted it: an event, an MCP request, a
 * permission prompt — the tool it asks for as `method`, its input as `params` — the end, or a failure;
 * and what a call hears: its answer, as `event`, or its refusal. ONE SHAPE for all seven, every field
 * set, since one is built per streamed chunk.
 */
type TurnItem = {
    kind: 'event' | 'mcp' | 'permission' | 'end' | 'fail' | 'answer' | 'refused'
    event: unknown
    id: number
    method: string
    params: unknown
    message: string
    /** Of a call's failure: whether its server may have run it. 44.107. */
    sent: boolean
}

/** One paired bridge: what it is sent, and the turns it is answering. */
type Bridge = {
    /** The browser and the sign-in it is paired to (`pairingKey`). 44.33. */
    key: string
    token: string
    frames: Inbox<unknown>
    turns: Map<string, Inbox<TurnItem>>
    // 44.83 — each permission prompt the page has yet to answer, by the id its event carries.
    prompts: Map<string, { turn: string; id: number; tool: string }>
    // Whether a page has watched this pairing: only a watched bridge is sent away when it goes idle.
    watched: boolean
    idle: ReturnType<typeof setTimeout> | undefined
    // Set while the stream is dropped and the pairing waits to be resumed (44.26).
    held: ReturnType<typeof setTimeout> | undefined
    // What its code asked for of the visitor's machine, and of that what it reported it cannot give.
    asked: string[]
    missing: string[]
    // 44.134 — the agent it said, as it paired, that it runs; the native app's own, its last turn's.
    agent: AgentName
    // 44.138 — whether it said the link that started it can ask for another.
    canChange: boolean
    // 44.96 — whether it said, as it paired, that it makes calls.
    calls: boolean
    // 44.112 — and that it keeps a server open for a connection's.
    connects: boolean
}

/** A pairing as a status stream says it: whether a bridge is paired, the agent it runs, the code that pairs one, and what it cannot give. */
type PairingState<Missing = string[]> = Pick<
    BridgeStatus,
    'paired' | 'agent' | 'canChange'
> & { code: string; missing: Missing }

const RELAY_LOG = namedLogger('abide:assistant')

/** How long a pairing code stands unused. */
const CODE_LIFETIME = 10 * 60_000
// How long a bridge outlives the last page watching it, so a reload does not end it.
const IDLE_GRACE = 30_000

// Each code minted and unspent: the pairing it is for, who it was minted for, what it asks, the
// app's note on why (44.91), and the one agent it pairs where the site names one (44.139).
const CODES = new ExpiringCodes<{
    key: string
    holder: string
    tools: string[]
    note: string | undefined
    agent: AgentName | undefined
}>(CODE_LIFETIME)
const BY_KEY = new Map<string, Bridge>()
const BY_TOKEN = new Map<string, Bridge>()
const WATCHERS = new Map<string, Set<() => void>>()
const FOLLOWERS = new Map<
    string,
    Set<(caller: string, signedIn: string) => void>
>()

// 44.77 — the native app's own bridge: the bridge once a turn has started it, the MCP servers 44.58
// last found in the user scope and in each `--mcp-config` an `onAgentArguments` named (44.78), and the
// arguments each of its turns runs with, until it ends.
const LOCAL: {
    bridge: Bridge | undefined
    servers: ReadonlySet<string>
    sourced: Map<string, ReadonlySet<string>>
    args: Map<string, readonly string[]>
} = {
    bridge: undefined,
    servers: new Set(),
    sourced: new Map(),
    args: new Map(),
}

/** Who asks of a pairing: the browser (44.13), the principal signed in, and whether the request is from the native app's window (`fromNativeWindow`, 44.77). */
export type Asker = { caller: string; signedIn: string; local: boolean }

/**
 * Lends this machine's agent to every request carrying `secret` in `NATIVE_COOKIE` — the
 * native app's window onto the app it started. 44.77, 44.79. Settles once the user scope's MCP
 * servers are read (44.58); a page watching before then is told when they are.
 */
export function serveLocally(secret: string): Promise<void> {
    holdWindowCredential(secret)
    return refreshLocalServers()
}

/** The agent `ABIDE_BRIDGE_AGENT` names, by its `--agent` flag, or `undefined` where it names none this bridge runs. */
export function settingAgent(): AgentName | undefined {
    const named = config.peek()?.ABIDE_BRIDGE_AGENT
    if (typeof named !== 'string' || named === '') return undefined
    for (const name of Object.keys(AGENTS) as AgentName[])
        if (AGENTS[name].flag === named) return name
    return undefined
}

/**
 * The agent the native app's own bridge runs: the one `ABIDE_BRIDGE_AGENT` names, and none where it is
 * not on this machine, else the first that is — looked for again each time, so one installed since is
 * found. 44.135.
 */
export function localAgent(): InstalledAgent | undefined {
    const agents = installedAgents()
    const named = settingAgent()
    if (named === undefined) return agents[0]
    for (const agent of agents) if (agent.name === named) return agent
    return undefined
}

/**
 * The pairing filed under `key` as it stands, `code` the one that pairs it: of the bridge a code paired, or
 * of the native app's own.
 */
function pairingState(
    key: string,
    local: boolean,
    tools: readonly string[],
    code: string,
): PairingState<string[] | Promise<string[]>> {
    const bridge = BY_KEY.get(key)
    const agent = bridge?.agent ?? (local ? localAgent()?.name : undefined)
    return {
        paired: agent !== undefined,
        agent,
        canChange: bridge?.canChange === true,
        code,
        missing: agent === undefined ? [] : missingFor(bridge, tools),
    }
}

/**
 * What of `tools` `bridge`, or the native app's own where there is none, cannot make available. 44.60.
 *
 * A promise only where the native app's own bridge has an `--mcp-config` to read first, and the
 * request's `onAgentArguments` arguments read before anything is awaited: one reading `principal` throws
 * there until it has landed, and only a throw before the handler's first await is retried.
 */
function missingFor(
    bridge: Bridge | undefined,
    tools: readonly string[],
): string[] | Promise<string[]> {
    if (bridge !== undefined) return missingOf(tools, bridge.missing)
    const outside: string[] = []
    // 44.78 — given every tool asked for, it lacks only an MCP tool whose server is neither in the
    // user scope nor in an `--mcp-config` the request's `onAgentArguments` arguments name.
    for (const tool of tools) {
        const server = serverOf(tool)
        if (server !== undefined && !LOCAL.servers.has(server))
            outside.push(tool)
    }
    if (outside.length === 0) return outside
    return unsourced(outside, pairingArgs())
}

/** Of `tools`, each whose server no `--mcp-config` in `args` holds, each read where it has not been. */
async function unsourced(
    tools: readonly string[],
    args: string[],
): Promise<string[]> {
    const sources = takeFlag(args, ['--mcp-config']) ?? []
    for (const source of sources)
        if (!LOCAL.sourced.has(source))
            LOCAL.sourced.set(source, await serversOf(source))
    const missing: string[] = []
    for (const tool of tools) {
        let found = false
        for (const source of sources)
            if (LOCAL.sourced.get(source)?.has(serverOf(tool) as string))
                found = true
        if (!found) missing.push(tool)
    }
    return missing
}

/** The agent whose configuration holds the native app's visitor's MCP servers. */
function localName(): AgentName {
    return localAgent()?.name ?? 'claudeCode'
}

/** The names of the MCP servers `source` holds — none where it cannot be read, as the agent will say at the turn. */
async function serversOf(source: string): Promise<ReadonlySet<string>> {
    const servers = await visitorServers([source], localName()).catch(
        () => new Map<string, unknown>(),
    )
    return new Set(servers.keys())
}

/**
 * Reads the MCP servers of the user scope and of each `--mcp-config` an `onAgentArguments` named again, and
 * tells every page watching where they changed. 44.58, 44.61, 44.78.
 */
async function refreshLocalServers(): Promise<void> {
    const before = serversSaid()
    LOCAL.servers = new Set(
        (await visitorServers(undefined, localName())).keys(),
    )
    for (const source of LOCAL.sourced.keys())
        LOCAL.sourced.set(source, await serversOf(source))
    if (serversSaid() === before) return
    for (const wakes of WATCHERS.values()) for (const wake of wakes) wake()
}

/** The servers `refreshLocalServers` last found, as one string to tell a change by. */
function serversSaid(): string {
    let said = [...LOCAL.servers].join(',')
    for (const [source, servers] of LOCAL.sourced)
        said += `\n${source}:${[...servers].join(',')}`
    return said
}

/** Every `onAgentArguments`'s arguments, in 37.7's order, asked in the request's scope. 44.76, 44.78. */
export function pairingArgs(): string[] {
    const args: string[] = []
    for (const answer of inOrder(HOOKS.pairing)) args.push(...answer())
    return args
}

/** The native app's own bridge, started on its first turn. */
async function localBridge(): Promise<Bridge> {
    if (LOCAL.bridge !== undefined) return LOCAL.bridge
    const { serveTurns } = await import('@abide/bridge/serveTurns')
    if (LOCAL.bridge !== undefined) return LOCAL.bridge
    // 44.126 — the agent inherits it, and so does the app's own `mcp` it finds in the user scope.
    process.env[OWN_BRIDGE_APP] = APP_PACKAGE.current.name ?? ''
    const bridge = newBridge('', '', {
        watched: false,
        asked: [],
        agent: localName(),
        canChange: false,
        calls: true,
        connects: true,
    })
    LOCAL.bridge = bridge
    const core = serveTurns({
        site: 'this app',
        agent: () => {
            const agent = localAgent()
            if (agent === undefined)
                throw new Error('No agent is installed on this machine now.')
            return agent
        },
        // 44.78 — what the turn's own request answered, held from when it was sent.
        args: (turn) => LOCAL.args.get(turn.id) ?? [],
        full: true,
        report: (report) => delivered(bridge, report),
        say: (line) => RELAY_LOG.debug(line),
        beforeTurn: refreshLocalServers,
    })
    // 44.30 — the runs end with the process.
    process.once('exit', core.stop)
    void (async () => {
        for await (const frame of bridge.frames)
            core.take(frame as Parameters<typeof core.take>[0])
    })()
    return bridge
}

// 44.34 — A STATUS STREAM OPENED BEFORE A SIGN-IN carries the cookies it was opened with, so it hears
// of the new one, or of the caller a sign-out rotated it to (26.9), here rather than off its own
// request.
onSignInChanged((caller, now, signedIn) => {
    for (const follow of FOLLOWERS.get(caller) ?? []) follow(now, signedIn)
})

/**
 * What a pairing is filed under: the browser, and who was signed in there (`signedInAs`).
 *
 * 44.33 — ONE PER SIGN-IN, so pairing at a browser replaces only that sign-in's own bridge, and a
 * page watching for one sign-in neither reaches another's nor keeps it from going idle (44.22).
 */
function pairingKey(caller: string, signedIn: string): string {
    return `${caller}\n${signedIn}`
}

// 44.19 — the relay answers once the app has handed out a pairing code, and never before.
let minted = false

/**
 * A single-use pairing code for `caller` signed in as `signedIn`, asking for `tools` of the visitor's
 * machine and pairing `agent` alone where it names one, and when it stops standing. 44.14, 44.139.
 */
export function mintCode(
    caller: string,
    signedIn: string,
    tools: readonly string[] = [],
    note?: string,
    agent?: AgentName,
): { code: string; expires: number } {
    const held = CODES.hold({
        key: pairingKey(caller, signedIn),
        holder: holderOf(caller, signedIn),
        tools: [...tools],
        note,
        agent,
    })
    minted = true
    return held
}

/**
 * One turn on the bridge paired to `caller` signed in as `signedIn`: sent `prompt` under `config`,
 * yielding the events its agent reports, each MCP request it makes handed to `answer` and the
 * reply sent back. 44.13, 44.17, 44.21.
 */
export async function* runTurn({
    caller,
    signedIn,
    prompt,
    config,
    maxTurns,
    answer,
    signal,
    local,
    chat,
}: Asker & {
    prompt: unknown[]
    config: unknown
    maxTurns: number
    /** Never rejects: its failure is a reply too. */
    answer: (method: string, params: unknown) => Promise<unknown>
    signal: AbortSignal
    chat?: OpenChat | undefined
}): AsyncGenerator<AgentEvent> {
    const bridge = await pairedBridge(caller, signedIn, local)
    const { turn, inbox } = opened(bridge)
    if (chat !== undefined) {
        // One moved to another bridge leaves nothing open on the last.
        if (chat.bridge !== bridge) closeChat(chat)
        chat.bridge = bridge
        chat.turn = turn
    }
    // `bridge.frames` is read at each push: a resumed stream (44.26) replaces it.
    bridge.frames.push({
        type: 'turn',
        id: turn,
        prompt,
        config,
        maxTurns,
        ...(chat === undefined
            ? {}
            : { chat: { id: chat.id, key: chat.key, ...chat.continuing } }),
    })
    // 44.18 — a caller hanging up ends the run on the bridge: its signal, aborted already where the bridge
    // took a while to find, or its leaving the events half read.
    let over = false
    const cancel = (): void => {
        if (over) return
        over = true
        bridge.frames.push({ type: 'cancel', turn })
    }
    signal.addEventListener('abort', cancel)
    if (signal.aborted) cancel()
    try {
        for await (const item of inbox) {
            if (item.kind === 'end' || item.kind === 'fail') over = true
            if (item.kind === 'event') yield item.event as AgentEvent
            else if (item.kind === 'mcp')
                void answer(item.method, item.params).then((reply) => {
                    bridge.frames.push({
                        type: 'reply',
                        turn,
                        id: item.id,
                        reply,
                    })
                })
            else if (item.kind === 'permission') {
                // 44.81 — a prompt is the page's to answer, by `permit`.
                const id = `${turn}.${item.id}`
                bridge.prompts.set(id, {
                    turn,
                    id: item.id,
                    tool: item.method,
                })
                yield {
                    type: 'permission',
                    id,
                    name: item.method,
                    input: item.params,
                }
            } else if (item.kind === 'end') return
            else
                throw refuse(
                    502,
                    `${AGENTS[bridge.agent].label} failed: ${item.message}`,
                )
        }
    } finally {
        signal.removeEventListener('abort', cancel)
        cancel()
        closed(bridge, turn)
        // The bridge answers what is left as the run ends.
        for (const [id, prompt] of bridge.prompts)
            if (prompt.turn === turn) bridge.prompts.delete(id)
    }
}

/**
 * The bridge paired to `caller` signed in as `signedIn`, or the native app's own where `local` stands
 * for it. 44.13.
 *
 * Throws 409 where neither is.
 */
async function pairedBridge(
    caller: string,
    signedIn: string,
    local: boolean,
): Promise<Bridge> {
    const bridge =
        BY_KEY.get(pairingKey(caller, signedIn)) ??
        (local && localAgent() !== undefined ? await localBridge() : undefined)
    // 44.13, 44.33 — nothing paired by this sign-in is the page's cue to show the command.
    if (bridge === undefined)
        throw refuse(
            409,
            'No agent is paired with this browser as the one signed in. agent.bridge.pairing() answers the command that pairs one.',
        )
    return bridge
}

/** A fresh turn or call on `bridge`: its id, and the inbox what the bridge reports of it lands in. */
function opened(bridge: Bridge): { turn: string; inbox: Inbox<TurnItem> } {
    const turn = randomToken(9, 'base64url')
    const inbox = new Inbox<TurnItem>()
    bridge.turns.set(turn, inbox)
    // 44.22 — it is running a turn, so the grace starts again when that ends (`closed`).
    clearTimeout(bridge.idle)
    bridge.idle = undefined
    if (bridge === LOCAL.bridge) {
        // 44.78 — what the asking request answers, held from when it was sent.
        LOCAL.args.set(turn, pairingArgs())
        // 44.135 — whichever it runs now.
        bridge.agent = localName()
    }
    return { turn, inbox }
}

/** Forgets the turn or call `turn` of `bridge`, and lets the bridge go idle where nothing else holds it. */
function closed(bridge: Bridge, turn: string): void {
    bridge.turns.delete(turn)
    LOCAL.args.delete(turn)
    if (!WATCHERS.has(bridge.key)) armIdle(bridge.key)
}

/**
 * One call of the MCP tool `name` with `input` on the bridge paired to `caller` signed in as
 * `signedIn` — `local` as `runTurn` reads it — with no model: what the tool answered. 44.93.
 *
 * Answers `undefined` where the bridge could not make it — a release that makes no calls (44.96), or
 * a server it could not start or reach (44.95) — for a turn to make instead (44.99). Throws 409 where
 * nothing is paired, 403 where the bridge refused it (44.94) and 502 where its server may have run it
 * and nothing says so (44.107), and ends the call where `signal` aborts.
 */
export async function runCall({
    caller,
    signedIn,
    local,
    name,
    input,
    signal,
    connection,
}: Asker & {
    name: string
    input: unknown
    signal: AbortSignal
    connection?: CallConnection | undefined
}): Promise<ToolAnswer | undefined> {
    const bridge = await pairedBridge(caller, signedIn, local)
    if (signal.aborted) throw refuse.aborted()
    if (connection !== undefined) bind(connection, bridge)
    // 44.96 — a bridge that never said it makes calls would leave one waiting forever.
    else if (!bridge.calls) return undefined
    const { turn, inbox } = opened(bridge)
    bridge.frames.push({
        type: 'call',
        id: turn,
        name,
        input,
        ...(connection === undefined ? {} : { connection: connection.id }),
    })
    // 44.98 — a caller hanging up ends the call on the bridge.
    const cancel = (): void => {
        bridge.frames.push({ type: 'cancel', turn })
    }
    signal.addEventListener('abort', cancel)
    try {
        for await (const item of inbox) {
            if (item.kind === 'answer') return item.event as ToolAnswer
            if (item.kind === 'refused') throw refuse(403, item.message)
            if (item.kind === 'fail') {
                // 44.98 — a caller gone wants no turn to make it either.
                if (signal.aborted) throw refuse.aborted()
                // 44.107 — nor is one its server may have run made twice.
                // A connection's is made by no turn: what its server holds is there alone (44.108).
                if (item.sent || connection !== undefined)
                    throw refuse(502, `The call failed: ${item.message}`)
                return undefined
            }
        }
        return undefined
    } finally {
        signal.removeEventListener('abort', cancel)
        closed(bridge, turn)
    }
}

/**
 * 44.117 — an open chat as the relay knows it: the bridge its last turn ran on and that turn, what has
 * to be as it was for the next to go on from it, and how it would.
 */
export type OpenChat = {
    id: string
    key: string
    bridge: Bridge | undefined
    turn: string
    continuing: { continues: string; next: unknown[] } | undefined
}

/** Ends the agent `chat` keeps open on its bridge, once the turn it is running ends. 44.117. */
export function closeChat(chat: OpenChat): void {
    chat.bridge?.frames.push({ type: 'close', chat: chat.id })
}

/** 44.108 — a connection as the relay knows it: its id on the bridge its first call reached. */
export type CallConnection = {
    id: string
    server: string
    bridge: Bridge | undefined
}

/**
 * Holds `connection` to `bridge`, where its first call reached it.
 *
 * Throws 409 where it is held to another, or `bridge` keeps no server open. 44.109, 44.112.
 */
function bind(connection: CallConnection, bridge: Bridge): void {
    if (connection.bridge === undefined && bridge.connects)
        connection.bridge = bridge
    if (connection.bridge === bridge) return
    throw refuse(
        409,
        connection.bridge === undefined
            ? `The agent paired with this browser keeps no connection open: its bridge is an older release.`
            : `This connection to ${connection.server} was opened on another bridge. Connect again.`,
    )
}

/** Ends what `connection` keeps open on its bridge. 44.108. */
export function disconnect(connection: CallConnection): void {
    connection.bridge?.frames.push({
        type: 'disconnect',
        connection: connection.id,
    })
}

/**
 * Answers the permission prompt `id` of a turn on the bridge paired to `caller` signed in as
 * `signedIn` — `local` as `runTurn` reads it — allowing the call or not, with the person's `answers`
 * where it is a question. 44.83, 44.129.
 *
 * Throws 404 where that bridge has no such prompt waiting, and 400 where one given `answers` asks no
 * question.
 */
export function permit({
    caller,
    signedIn,
    local,
    id,
    allow,
    answers,
}: Asker & {
    id: string
    allow: boolean
    answers?: Record<string, string> | undefined
}): void {
    const bridge =
        BY_KEY.get(pairingKey(caller, signedIn)) ??
        (local ? LOCAL.bridge : undefined)
    const prompt = bridge?.prompts.get(id)
    if (bridge === undefined || prompt === undefined)
        throw refuse(
            404,
            'No permission prompt of that id is waiting on the agent paired with this browser.',
        )
    if (answers !== undefined && prompt.tool !== QUESTION_TOOL)
        throw refuse(
            400,
            `This prompt asks whether ${prompt.tool} may run, and answers are ${QUESTION_TOOL}'s alone.`,
        )
    bridge.prompts.delete(id)
    bridge.frames.push({
        type: 'permit',
        turn: prompt.turn,
        id: prompt.id,
        allow,
        answers,
    })
}

/**
 * The pairing of `caller` signed in as `signedIn` as it changes, until `signal` aborts: whether a bridge
 * is paired, what it reported it cannot give of `tools`, and always a code asking for `tools` that pairs
 * one — in place of the one paired, where one is (44.59). A code that expires or is spent is replaced
 * with a fresh one. 44.20.
 *
 * 44.34 — IT FOLLOWS WHOEVER SIGNS IN AT THE BROWSER: a sign-in or a sign-out made since is the
 * pairing it watches from then on, and the code it offers is that sign-in's.
 */
export async function* pairingStatus(
    caller: string,
    signedIn: string,
    tools: readonly string[],
    note: string | undefined,
    agent: AgentName | undefined,
    signal: AbortSignal,
    local: boolean,
): AsyncGenerator<PairingState> {
    // A change landing while the loop was not waiting — paused at its `yield` — stays queued, so it
    // looks again; a look that finds nothing new yields nothing.
    const changes = new Inbox<undefined>()
    const waiting = changes[Symbol.asyncIterator]()
    const rouse = (): void => changes.push(undefined)
    const follow = (now: string, next: string): void => {
        caller = now
        signedIn = next
        rouse()
    }
    let watchingKey = ''
    let unwatch = (): void => {}
    let unfollow = (): void => {}
    let pairing: { code: string; expires: number } | undefined
    // `undefined` until the first is said.
    let said: string | undefined
    signal.addEventListener('abort', rouse)
    try {
        while (!signal.aborted) {
            const key = pairingKey(caller, signedIn)
            if (key !== watchingKey) {
                unwatch()
                unfollow()
                unwatch = watchPairing(key, rouse)
                unfollow = fileIn(FOLLOWERS, caller, follow, undefined)
                watchingKey = key
                pairing = undefined
            }
            if (pairing === undefined || CODES.get(pairing.code) === undefined)
                pairing = mintCode(caller, signedIn, tools, note, agent)
            // 44.60 — of what this stream's code asks for: two on one page may ask for different tools.
            const state = pairingState(key, local, tools, pairing.code)
            const missing = await state.missing
            const saying = `${state.agent} ${state.canChange} ${state.code} ${missing.join(',')}`
            if (saying !== said) {
                said = saying
                yield { ...state, missing }
            }
            const renew = setTimeout(rouse, pairing.expires - Date.now())
            await waiting.next()
            clearTimeout(renew)
        }
    } finally {
        signal.removeEventListener('abort', rouse)
        unwatch()
        unfollow()
    }
}

// 44.75 — EACH PAIRING'S STANDING CODE, by its pairing and the tools it asks for, with the timer that
// tells whoever follows it once it expires: what `/__abide/pairing` answers, rather than a code per call.
const STANDING = new Map<
    string,
    { code: string; expires: number; expiry: ReturnType<typeof setTimeout> }
>()

/**
 * The pairing of `caller` signed in as `signedIn` as it stands, with a code asking for `tools` that
 * pairs one — the one it answered last, while that is unspent and unexpired. 44.67.
 *
 * 44.75 — A CODE THAT EXPIRES IS SAID TO WHOEVER FOLLOWS THE PAIRING, which reads it again and is
 * answered a fresh one; one a bridge spends is said by the pairing that spends it (`wakeWatchers`).
 */
export function pairingNow(
    caller: string,
    signedIn: string,
    tools: readonly string[],
    note: string | undefined,
    agent: AgentName | undefined,
    local: boolean,
): PairingState<string[] | Promise<string[]>> {
    const key = pairingKey(caller, signedIn)
    const at = `${key}\n${tools.join(',')}\n${note ?? ''}\n${agent ?? ''}`
    let standing = STANDING.get(at)
    if (standing === undefined || CODES.get(standing.code) === undefined) {
        if (standing !== undefined) clearTimeout(standing.expiry)
        const { code, expires } = mintCode(caller, signedIn, tools, note, agent)
        const expiry = setTimeout(() => {
            if (STANDING.get(at)?.code === code) STANDING.delete(at)
            wakeWatchers(key)
        }, expires - Date.now())
        // Nothing to say once the process is stopping.
        expiry.unref()
        standing = { code, expires, expiry }
        STANDING.set(at, standing)
    }
    return pairingState(key, local, tools, standing.code)
}

/**
 * Watches the pairing a follow of `/__abide/pairing` reads, in its connection's scope — the browser
 * and the sign-in its upgrade carried — refreshing that follow alone whenever the pairing changes.
 *
 * 18.36, 44.75 — and 44.22: a page following is a page watching, so the bridge goes idle once none does.
 */
export function watchFollowedPairing(
    poke: (member: 'refresh') => void,
): () => void {
    const caller = callerOf()
    if (caller === undefined) return () => {}
    return watchPairing(pairingKey(caller, signedInAs()), () => poke('refresh'))
}

/** Registers `wake` to run whenever the pairing filed under `key` changes; the returned function undoes it. */
function watchPairing(key: string, wake: () => void): () => void {
    const unwatch = fileIn(WATCHERS, key, wake, () => armIdle(key))
    const bridge = BY_KEY.get(key)
    if (bridge !== undefined) {
        bridge.watched = true
        clearTimeout(bridge.idle)
        bridge.idle = undefined
    }
    return unwatch
}

// 44.22 — A BRIDGE A PAGE WATCHED, THAT NO PAGE WATCHES NOW AND THAT IS ANSWERING NO TURN, is sent
// away once the grace runs.
function armIdle(key: string): void {
    const bridge = BY_KEY.get(key)
    if (
        bridge === undefined ||
        !bridge.watched ||
        bridge.turns.size > 0 ||
        bridge.idle !== undefined
    )
        return
    bridge.idle = setTimeout(() => {
        bridge.frames.push({ type: 'bye' })
        dropBridge(bridge)
    }, IDLE_GRACE)
}

function wakeWatchers(key: string): void {
    for (const wake of WATCHERS.get(key) ?? []) wake()
}

function item(
    kind: TurnItem['kind'],
    fields: {
        event?: unknown
        id?: number | undefined
        method?: string | undefined
        params?: unknown
        message?: string | undefined
        sent?: boolean | undefined
    },
): TurnItem {
    return {
        kind,
        event: fields.event,
        id: fields.id ?? 0,
        method: fields.method ?? '',
        params: fields.params,
        message: fields.message ?? '',
        sent: fields.sent === true,
    }
}

function dropBridge(bridge: Bridge): void {
    if (BY_KEY.get(bridge.key) === bridge) BY_KEY.delete(bridge.key)
    BY_TOKEN.delete(bridge.token)
    clearTimeout(bridge.idle)
    bridge.idle = undefined
    clearTimeout(bridge.held)
    bridge.held = undefined
    for (const turn of bridge.turns.values()) {
        turn.push(
            item('fail', {
                message: 'the bridge disconnected',
                sent: true,
            }),
        )
        turn.close()
    }
    bridge.turns.clear()
    bridge.frames.close()
    wakeWatchers(bridge.key)
}

/** Answers `/__abide/bridge`, or `undefined` until a pairing code has been minted. 44.19. */
export async function answerBridge(request: Request): Promise<unknown> {
    if (!minted) return undefined
    if (request.method === 'GET') return pair(request)
    if (request.method === 'POST') return relay(request)
    return new Response(null, { status: 405, headers: { allow: 'GET, POST' } })
}

function pair(request: Request): Response {
    const query = new URL(request.url).searchParams
    const holder = query.get('holder')
    if (holder !== null) return holderAnswer(holder)
    const code = query.get('code')
    if (code === null) return resume(request)
    const agent = agentNamed(query.get('agent'))
    // 44.139 — refused before it is spent, so the same code pairs the agent the site names.
    const wanted = CODES.get(code)?.agent
    if (wanted !== undefined && wanted !== agent)
        return answered(
            refuse(
                403,
                `This site pairs with ${AGENTS[wanted].label} alone, and this bridge runs ${AGENTS[agent].label}. Run it with --agent ${AGENTS[wanted].flag}.`,
            ),
        )
    // 44.14 — a code pairs once.
    const pairing = CODES.take(code)
    if (pairing === undefined) return unknownCode()
    const standing = BY_KEY.get(pairing.key)
    if (standing !== undefined) {
        standing.frames.push({ type: 'bye' })
        dropBridge(standing)
    }
    const bridge = newBridge(pairing.key, randomToken(24, 'base64url'), {
        watched: WATCHERS.has(pairing.key),
        asked: pairing.tools,
        agent,
        canChange: query.has('changes'),
        calls: query.get('calls') === '1',
        connects: query.get('connects') === '1',
    })
    BY_KEY.set(bridge.key, bridge)
    BY_TOKEN.set(bridge.token, bridge)
    bridge.frames.push({
        type: 'paired',
        token: bridge.token,
        tools: pairing.tools,
    })
    wakeWatchers(bridge.key)
    return attach(bridge, request)
}

// 44.63 — WHO A CODE WAS MINTED FOR, read without spending it: a code minted for someone else names
// someone else, which is what a bridge always allowing a site refuses to pair unasked. Beside it, the
// app's name, which the bridge's question shows with the site (44.42), and the note the code was minted
// with, which it shows as the app's own words (44.91).
function holderAnswer(code: string): Response {
    const pairing = CODES.get(code)
    if (pairing === undefined) return unknownCode()
    return Response.json({
        holder: pairing.holder,
        name: appName(),
        ...(pairing.note === undefined ? {} : { note: pairing.note }),
    })
}

/** A bridge for `key`, holding `token`, with every field its shape declares set at once. */
function newBridge(
    key: string,
    token: string,
    opened: Pick<
        Bridge,
        'watched' | 'asked' | 'agent' | 'canChange' | 'calls' | 'connects'
    >,
): Bridge {
    return {
        key,
        token,
        frames: new Inbox(),
        turns: new Map(),
        prompts: new Map(),
        watched: opened.watched,
        idle: undefined,
        held: undefined,
        asked: opened.asked,
        missing: [],
        agent: opened.agent,
        canChange: opened.canChange,
        calls: opened.calls,
        connects: opened.connects,
    }
}

/** The agent a bridge said it runs: Claude Code where it named none, as a release before 44.134 does. */
function agentNamed(said: string | null): AgentName {
    return said !== null && Object.hasOwn(AGENTS, said)
        ? (said as AgentName)
        : 'claudeCode'
}

function unknownCode(): Response {
    return answered(
        refuse(
            403,
            'This pairing code was not issued here, or it has been used, or it has expired.',
        ),
    )
}

/** The bridge the request's bearer token was handed when it paired. */
function pairedBy(request: Request): Bridge | undefined {
    return BY_TOKEN.get(bearerOf(request) ?? '')
}

// 44.26 — A DROPPED STREAM IS RESUMED BY ITS TOKEN, with every frame it had not sent: the stream it
// replaces, still open where the drop went unnoticed here, is ended.
function resume(request: Request): Response {
    const bridge = pairedBy(request)
    if (bridge === undefined)
        return answered(refuse(401, 'No bridge is paired with this token.'))
    if (bridge.held !== undefined) clearTimeout(bridge.held)
    else bridge.frames = bridge.frames.handOff()
    bridge.held = undefined
    return attach(bridge, request)
}

/** `bridge`'s frames as this request's stream, held for `RESUME_MILLISECONDS` once it drops. */
function attach(bridge: Bridge, request: Request): Response {
    const frames = bridge.frames
    request.signal.addEventListener('abort', () => {
        if (bridge.frames !== frames || !BY_TOKEN.has(bridge.token)) return
        bridge.frames = frames.handOff()
        bridge.held = setTimeout(() => dropBridge(bridge), RESUME_MILLISECONDS)
    })
    // 16.57 — `App.fetch` beats it, which is how a bridge tells a connection
    // gone silent from a quiet one (44.27).
    return framed(frames[Symbol.asyncIterator](), 'sse', new Headers(), 200)
}

// A line a bridge posts, as it is read: cast from JSON and never checked, so every field is optional
// and `delivered` defaults what it reads. Not `@abide/bridge`'s `TurnReport`, which says what a
// well-behaved bridge sends rather than what arrives.
type BridgeReport = {
    type: TurnItem['kind'] | 'missing'
    turn: string
    answer?: unknown
    tools?: string[] | undefined
    name?: string | undefined
    input?: unknown
    event?: unknown
    id?: number | undefined
    method?: string | undefined
    params?: unknown
    message?: string | undefined
    sent?: boolean | undefined
}

/** The tools of `asked` that `reported` names: a bridge says what it cannot give of no other. */
function missingOf(asked: readonly string[], reported: unknown): string[] {
    const missing: string[] = []
    if (Array.isArray(reported))
        for (const tool of asked)
            if (reported.includes(tool)) missing.push(tool)
    return missing
}

async function relay(request: Request): Promise<Response> {
    const bridge = pairedBy(request)
    if (bridge === undefined)
        return answered(refuse(401, 'No bridge is paired with this token.'))
    // 16.78 — under the environment's body ceiling, as a handler's body is.
    const body = await bodyWithin(request, undefined)
    if (isFailed(body)) return answered(body)
    // 44.23 — EVERY LINE PARSED BEFORE ANY IS RELAYED, so a post with one that is not JSON is refused
    // whole rather than relayed in part.
    const reports: BridgeReport[] = []
    for (const line of (await body.text()).split('\n')) {
        if (line === '') continue
        try {
            reports.push(JSON.parse(line) as BridgeReport)
        } catch {
            return answered(refuse(400, 'A reported line is not JSON.'))
        }
    }
    for (const report of reports) delivered(bridge, report)
    return new Response(null, { status: 204 })
}

/** Hands what `bridge` reported to the turn it is of, or to the pairing's status. */
function delivered(bridge: Bridge, report: BridgeReport): void {
    // 44.60 — what the pairing asked for and the bridge cannot give, as the page's status says it.
    if (report.type === 'missing') {
        bridge.missing = missingOf(bridge.asked, report.tools)
        wakeWatchers(bridge.key)
        return
    }
    const kind = report.type as TurnItem['kind']
    bridge.turns.get(report.turn)?.push(
        kind === 'permission'
            ? item(kind, {
                  id: report.id ?? 0,
                  method: report.name ?? '',
                  params: report.input,
              })
            : kind === 'answer'
              ? item(kind, { event: report.answer })
              : item(kind, report),
    )
}
