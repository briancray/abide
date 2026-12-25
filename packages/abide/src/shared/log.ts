// SECTION 28 — the logger, on both sides. A line is written to the console AND published to
// `log.records` (28.1), so a subscriber — a handler, a test, a page — sees exactly what the
// terminal saw.
//
// THE RECORDS ARE BUILT ON FIRST ASK. The reactive core warns through this module, so a
// `reactive` built at this module's evaluation would be a cycle evaluated in the wrong order;
// built on the first line or the first read of `log.records`, the core has long since loaded.
//
// 28.10, 28.11 — IN A BROWSER, `DEBUG` IS THE DOCUMENT'S: the server names it in a `<meta>` it writes
// into the head, and the browser's own stored `debug` answers only where the document carries none.

import { APP_META } from './APP_META.ts'
import { DEBUG_META } from './DEBUG_META.ts'
import { documentMeta } from './documentMeta.ts'
import { numberFromText } from './numberFromText.ts'
import { paint } from './paint.ts'
import { processWide, type Reactive } from './reactive/index.ts'
import { UNNAMED } from './UNNAMED.ts'

type Level = 'debug' | 'info' | 'warning' | 'error'

export type LogRecord = {
    time: string
    level: Level
    namespace: string
    message: string
    trace: string
    /** 24.9 — what makes the line a span, and `undefined` on every other line. */
    span: Span | undefined
}

/** A span's place in its trace, and how it went. */
export type Span = {
    id: string
    /** The span it ran under — the caller's, for a request's own — or `''` where none did. */
    parent: string
    name: string
    kind: 'server' | 'internal' | 'client'
    /** Milliseconds, measured monotonically (24.4). */
    duration: number
    status: 'ok' | 'error'
    attributes: Record<string, string | number>
}

export type Logger = ((...args: unknown[]) => void) & {
    info(...args: unknown[]): void
    warning(...args: unknown[]): void
    error(...args: unknown[]): void
    debug(...args: unknown[]): void
    named(name: string): Logger
    enabled(): boolean
    readonly records: Reactive<LogRecord[]>
}

/** What a span abide opens over work of its own is written as: 24.11, 24.12, 24.13. */
export type Spanning = {
    namespace: string
    name: string
    kind: Span['kind']
    /** Read as the span closes, so the work may add what it learned. */
    attributes: Span['attributes']
}

/**
 * The slots tracing is reached through, filled by the server.
 *
 * Where a line's trace id comes from once section 24 fills it in — slots rather than an import, so
 * the isomorphic logger, `pipe` and `fetchAndHandle` do not drag the server's request scope into a
 * browser bundle. In a browser no work is in a trace: a span is its body run.
 */
export const TRACE: {
    current: () => string
    /** 24.5 — the `traceparent` an outgoing call carries. */
    headers: () => Record<string, string>
    /**
     * Runs `body` as a span abide opens, closing as an error where it throws or `failed` says so of
     * what it answered. Reached only where the namespace is enabled: 28.7.
     */
    spanned: <T>(
        spanning: Spanning,
        body: () => Promise<T>,
        failed: (answer: T) => boolean,
    ) => Promise<T>
} = {
    current: () => '',
    headers: () => ({}),
    spanned: (_spanning, body) => body(),
}

/**
 * Where each line goes beside the console and `log.records`, filled by the server's OTLP exporter
 * while it exports (36.18) — a slot, so the exporter stays out of a browser bundle.
 */
export const EXPORT: { record: ((record: LogRecord) => void) | undefined } = {
    record: undefined,
}

const DEFAULT_BUFFER = 1000

let records: Reactive<LogRecord[]> | undefined
let kept = DEFAULT_BUFFER

function recordsValue(): Reactive<LogRecord[]> {
    if (records === undefined) {
        const configured = numberFromText(
            environment('ABIDE_MAX_LOG_BUFFER_COUNT') ?? '',
        )
        kept =
            configured !== undefined &&
            Number.isInteger(configured) &&
            configured >= 0
                ? configured
                : DEFAULT_BUFFER
        // 28.1 — one array for the process.
        records = processWide<LogRecord[]>([])
    }
    return records
}

/**
 * Appends `record` to `log.records`, trimming to the buffer it keeps.
 *
 * THE TRIM IS AMORTIZED: grown to twice the buffer and cut back in one move, rather than a `shift`
 * per line that moves every record still held.
 */
function keep(list: LogRecord[], record: LogRecord): void {
    list.push(record)
    if (list.length >= kept * 2 || (kept === 0 && list.length > 0))
        list.splice(0, list.length - kept)
}

/**
 * The document's `DEBUG`, read once per document.
 *
 * READ ONCE PER DOCUMENT, as `MOUNT` is: every gated line asks, and a document with no `DEBUG` has no
 * `<meta>` for the selector to find, so each ask walked the whole document and then storage. The
 * server writes the tag ahead of the script, and a stored setting changed after load answers on the
 * next load, as debug-npm's does.
 */
let documentDebugRead: string | undefined

function environment(name: string): string | undefined {
    if (typeof process !== 'undefined') return process.env[name]
    // 28.4 — the app's name, as the server wrote it into the document.
    if (name === 'ABIDE_APP_NAME') {
        const app = documentMeta(APP_META)
        return app === '' ? undefined : app
    }
    if (name !== 'DEBUG') return undefined
    documentDebugRead ??= documentDebug() ?? ''
    return documentDebugRead
}

/** The document's `DEBUG`, or the browser's own stored one where it carries none (28.10, 28.11). */
export function documentDebug(): string | undefined {
    if (typeof document === 'undefined') return undefined
    const named = document
        .querySelector(`meta[name="${DEBUG_META}"]`)
        ?.getAttribute('content')
    if (named !== null && named !== undefined) return named
    // A sandboxed frame refuses storage outright, and that is no setting at all.
    try {
        return localStorage.getItem('debug') ?? undefined
    } catch {
        return undefined
    }
}

/**
 * The compiled `DEBUG` patterns: namespaces included, and namespaces excluded.
 *
 * 28.9 — THE debug-npm GRAMMAR: a list split on commas or whitespace, `*` any run of characters,
 * and a leading `-` an exclusion that beats every inclusion. Compiled once per distinct `DEBUG`.
 */
type Gate = { include: RegExp[]; exclude: RegExp[] }
let gateFor: string | undefined
let gate: Gate = { include: [], exclude: [] }

function currentGate(): Gate {
    const debug = environment('DEBUG') ?? ''
    if (debug === gateFor) return gate
    gateFor = debug
    const include: RegExp[] = []
    const exclude: RegExp[] = []
    for (const part of debug.split(/[\s,]+/)) {
        if (part === '') continue
        const negated = part.startsWith('-')
        const body = (negated ? part.slice(1) : part)
            .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
            .replaceAll('*', '.*')
        ;(negated ? exclude : include).push(new RegExp(`^${body}$`))
    }
    gate = { include, exclude }
    return gate
}

/**
 * Whether `DEBUG` could enable any namespace at all: with no inclusion nothing passes, so a gated
 * line returns before its namespace is built (28.12 still reads it on every line that can write).
 */
function anyEnabled(): boolean {
    return currentGate().include.length !== 0
}

/** Whether `DEBUG` enables a namespace's gated lines (28.6). */
function isEnabled(namespace: string): boolean {
    const { include, exclude } = currentGate()
    for (const pattern of exclude) if (pattern.test(namespace)) return false
    for (const pattern of include) if (pattern.test(namespace)) return true
    return false
}

/**
 * The format a line is written in: `tsv`, `json` or `readable`.
 *
 * 36.7 and 36.8 — read per line rather than at load: a test or a host setting the environment
 * after import is still answered.
 */
function formatOf(): 'tsv' | 'json' | 'readable' {
    const format = environment('ABIDE_LOG_FORMAT')
    if (format === 'tsv' || format === 'json') return format
    if (typeof process === 'undefined') return 'readable'
    return process.stdout.isTTY === true ? 'readable' : 'tsv'
}

/** Whether a line written to stdout may carry ANSI color: a terminal, unless `NO_COLOR` says not. */
export function useColor(): boolean {
    if (typeof process === 'undefined') return false
    if (environment('NO_COLOR') !== undefined) return false
    if (environment('FORCE_COLOR') !== undefined) return true
    return process.stdout.isTTY === true
}

// The ANSI style `paint` writes each level in.
const LEVEL_COLOR: Record<Level, string> = {
    debug: '90',
    info: '36',
    warning: '33',
    error: '31',
}

/** A console call's arguments as the one line `console.log` would print, in color where `colors`. */
export function consoleLine(args: unknown[], colors = false): string {
    let message = ''
    for (let at = 0; at < args.length; at += 1) {
        const arg = args[at]
        if (at > 0) message += ' '
        if (typeof arg === 'string') message += arg
        else if (typeof globalThis.Bun?.inspect === 'function')
            message += Bun.inspect(arg, { colors })
        else if (arg instanceof Error) message += arg.stack ?? arg.message
        else
            try {
                message += JSON.stringify(arg)
            } catch {
                message += String(arg)
            }
    }
    return message
}

/** 36.7 — a record as one `ABIDE_LOG_FORMAT=tsv` line: its fields tab-separated, its newlines escaped. */
export function tsvLine(record: LogRecord): string {
    return `${record.time}\t${record.level}\t${record.namespace}\t${record.trace}\t${record.message.replaceAll('\n', '\\n')}`
}

function write(
    namespace: string,
    level: Level,
    args: unknown[],
    time = new Date().toISOString(),
    span: Span | undefined = undefined,
): void {
    const record: LogRecord = {
        time,
        level,
        namespace,
        message: consoleLine(args),
        trace: TRACE.current(),
        span,
    }
    const format = formatOf()
    let line: string
    if (format === 'json') line = JSON.stringify(record)
    else if (format === 'tsv') line = tsvLine(record)
    else {
        const color = useColor()
        line = `${paint(color, '90', record.time)} ${paint(color, LEVEL_COLOR[level], level)} ${paint(color, '1', namespace)} ${record.message}`
    }
    if (level === 'error') console.error(line)
    else if (level === 'warning') console.warn(line)
    else console.log(line)
    recordsValue().patch((list) => keep(list, record))
    EXPORT.record?.(record)
}

/** A logger under `namespace`, which 28.4 builds from the app's name and 28.8 from `abide:`. */
export function namedLogger(namespace: string): Logger {
    return loggerOver(() => namespace)
}

/** Both lanes' render logger (28.8): the server's escalations and 32.20's dropped URLs. */
export const RENDER_LOG = namedLogger('abide:render')

/** Both lanes' hydration logger (28.8): a client mismatch, and 41.12's seed-buffer miss on the server. */
export const HYDRATE_LOG = namedLogger('abide:hydrate')

/**
 * A logger whose namespace is asked per line.
 *
 * The namespace is ASKED per line rather than held, which is all `log` needs over a named logger.
 */
function loggerOver(namespaceOf: () => string): Logger {
    // 28.2 — the bare call always writes. 28.3 — so do warnings and errors.
    const logger = ((...args: unknown[]): void => {
        write(namespaceOf(), 'info', args)
    }) as Logger
    // 28.9 — info and debug write where `DEBUG` opens the namespace: one gate for both.
    const gated =
        (level: 'info' | 'debug') =>
        (...args: unknown[]): void => {
            if (!anyEnabled()) return
            const namespace = namespaceOf()
            if (isEnabled(namespace)) write(namespace, level, args)
        }
    logger.info = gated('info')
    logger.debug = gated('debug')
    logger.warning = (...args) => write(namespaceOf(), 'warning', args)
    logger.error = (...args) => write(namespaceOf(), 'error', args)
    // 28.4 — another segment, below this one. 28.12 — asked per line too, so a logger named at module
    // load, before the app's name resolved, writes under the name once it has.
    logger.named = (name) => loggerOver(() => `${namespaceOf()}:${name}`)
    logger.enabled = () => anyEnabled() && isEnabled(namespaceOf())
    Object.defineProperty(logger, 'records', { get: recordsValue })
    return logger
}

/**
 * The slot the derived app name is read through, filled by the server's `config`.
 *
 * 28.4 — the app's name is the root every `log.named` hangs off: the environment's, or what 27.3
 * derived, which the server's `config` fills in here.
 */
export const APP_NAME: { derived: () => string | undefined } = {
    derived: () => undefined,
}

/** The name every `log.named` hangs off: the environment's, or the one the app derived (28.4). */
export function appName(): string {
    return environment('ABIDE_APP_NAME') ?? APP_NAME.derived() ?? UNNAMED
}

/**
 * Writes `span` as a line stamped with its start: an `info` under the app's namespace where none is
 * given, which is `trace.span`'s.
 *
 * 24.3, 24.4 — A SPAN IS A LINE, stamped with when it STARTED. Written whatever `DEBUG` says: an app
 * that opened one asked for it, and the caller of a request's own has checked its own reason (24.10).
 */
export function writeSpan(
    startedAt: string,
    message: string,
    span: Span,
    namespace = appName(),
    level: Level = 'info',
): void {
    write(namespace, level, [message], startedAt, span)
}

/**
 * Hands `span` to the exporter alone, written nowhere: a request's span, exported while `abide:request`
 * is closed (24.10, 36.18).
 */
export function exportSpan(
    startedAt: string,
    message: string,
    span: Span,
    namespace: string,
    level: Level,
): void {
    EXPORT.record?.({
        time: startedAt,
        level,
        namespace,
        message,
        trace: TRACE.current(),
        span,
    })
}

/**
 * The app's logger, under the app's name.
 *
 * THE DEFAULT NAMESPACE IS READ PER LINE, like the format: `ABIDE_APP_NAME` set by a host after this
 * module loaded still names the line.
 */
export const log: Logger = loggerOver(appName)
