// SECTION 27 — THE RESOLVED CONFIGURATION. One process-wide value per build (27.9) over three layers,
// the last winning (27.2): what abide derives, what the app's `onConfig` defaulted, and the
// environment.
//
// A `reactive` BODY, so `config.invalidate` is the core's own trigger and reruns all of it (27.5),
// and a throw out of `onConfig` is the value's standing error, which a read throws (27.1).
//
// 42.24 — PER BUILD, `config` forwarding to the build answering's (`build()`): both builds of an app
// booted in one process read each its own `onConfig` (37.32), where one value held whichever build
// resolved it last.

import { homedir } from 'node:os' // bun exposes no home directory of its own

import { build } from '#shared/build.ts'
import { type Build, BUILDS, isNativeBuild } from '#shared/BUILDS.ts'
import { isDev } from '#shared/isDev.ts'
import { isRecord } from '#shared/isRecord.ts'
import { mounted } from '#shared/mount.ts'
import { numberFromText } from '#shared/numberFromText.ts'
import type { HoldsCell } from '#shared/reactive/cellShape.ts'
import { processWide } from '#shared/reactive/index.ts'
import { forwardingPrototype } from '#shared/reactive/Reactive.ts'
import { refuse } from '#shared/refuse.ts'
import { runSchema } from '#shared/Schema.ts'
import { UNNAMED } from '#shared/UNNAMED.ts'
import { withoutTrailingSlash } from '#shared/withoutTrailingSlash.ts'
import { THREAD_CONTEXT } from '#shared/worker/THREAD_CONTEXT.ts'

import { appOf } from './appOf.ts'
import { executableName } from './executableName.ts'
import { type Env, HOOKS, inOrder } from './hooks.ts'
import { packageDirectory } from './packageDirectory.ts'
import { RENAMED_SETTINGS } from './RENAMED_SETTINGS.ts'
import { UNVERSIONED } from './UNVERSIONED.ts'

/** The fields of an app's `package.json` 27.3 derives from. */
export type AppPackage = {
    name?: string | undefined
    version?: string | undefined
}

/**
 * The app's own `package.json`, for 27.3's derivation — set by `bootApp` before `config` is read.
 *
 * HELD RATHER THAN FOUND: a compiled app has no directory to find it in, so what is read here is
 * what the boot was handed.
 */
export const APP_PACKAGE: { current: AppPackage } = { current: {} }

/** The `package.json` of an app on disk (`packageDirectory`), or nothing where it has none. */
export function packageUnder(root: string): AppPackage {
    try {
        return require(`${packageDirectory(root)}/package.json`) as AppPackage
    } catch {
        return {}
    }
}

/**
 * The resolved document, which an app widens by declaration merging.
 *
 * `unknown` UNDER THE NAMED FIELDS rather than `Env`'s text: a default an app declares is coerced to
 * its own type (27.8) and a schema may make anything of the document (27.7), so a field an app
 * merges in as a `number` has to be one the index admits.
 */
export interface Config {
    [field: string]: unknown
    ABIDE_APP_NAME: string
    ABIDE_APP_VERSION: string
    ABIDE_DATA_DIR: string
}

// What a preload derives beside 27.3's three — the test preload's principal secret (38.120). Declared
// above `config`, which resolves as it is built — and so is invalidated by an addition.
const ADDED: Record<string, string> = {}

// 38.236 — THE `.app`'S OWN `Frameworks`, where the process runs from one: the executable `abide
// build --macos` writes stands at `Contents/MacOS`. Read once, since the executable does not move
// under a running process; declared above `config` for `ADDED`'s reason. 38.263 — save the bundle
// `abide dev` runs its app as, which `ABIDE_DEV_HOST` names and which holds no libraries: 38.237's
// stand.
const BUNDLED =
    Bun.env.ABIDE_DEV_HOST === process.execPath
        ? undefined
        : appOf(process.execPath)
const BUNDLE_LIBRARIES: Record<string, string> =
    BUNDLED === undefined
        ? {}
        : { ABIDE_LIBRARY_DIR: `${BUNDLED}/Contents/Frameworks` }

/** Adds `values` to the derived layer, so every `onConfig` default and the env still win (27.2). */
export function addDerived(values: Record<string, string>): void {
    Object.assign(ADDED, values)
    invalidateConfig()
}

// 55.15 — A THREAD ANSWERS THE CONFIGURATION ITS CALL WAS MADE UNDER: it runs no `onConfig` and was
// handed no `package.json`, so resolving its own would derive another `ABIDE_DATA_DIR`. Declared above
// `config`, which resolves as it is built.
let handed: Config | undefined

// 38.335 — THE DEV APP'S NAME AND FOLDER ARE THE PROCESS'S, read once as it starts: `isDev()` answers at
// each call (38.327), and a test setting `ABIDE_DEV` after a database opened would otherwise hand
// every thread it starts a folder the open database is not in. Declared above `config`, which resolves as it is built.
const STARTED_AS_DEV = isDev()

// Each build's resolved configuration, resolved under that build's hooks whichever scope reruns it.
const CONFIGS = {
    web: processWide(() => resolve('web')),
    macos: processWide(() => resolve('macos')),
    linux: processWide(() => resolve('linux')),
    windows: processWide(() => resolve('windows')),
} satisfies Record<Build, unknown>

/** The resolved configuration: abide's derived values, then `onConfig`'s defaults, then the env. */
export const config: (typeof CONFIGS)['web'] = Object.create(
    forwardingPrototype<unknown>(
        () => CONFIGS[build()] as unknown as HoldsCell,
    ),
)

/** 27.10 — every build's configuration resolved again on its next read. */
export function invalidateConfig(): void {
    for (const each of BUILDS) CONFIGS[each].invalidate()
}

THREAD_CONTEXT.set('config', {
    send: () => config.get(),
    receive(value) {
        handed = value as Config
        invalidateConfig()
    },
})

function resolve(entering: Build): Config {
    if (handed !== undefined) return handed
    const document = unchecked(entering)
    // 27.7 — LAST, each over the whole document, and what each accepts merged back over it.
    for (const { options } of inOrder(HOOKS.config, entering)) {
        const schema = options?.schema
        if (schema === undefined) continue
        const checked = runSchema(schema, document)
        if (checked.issues !== null)
            return refuse.validation(checked.issues as never) as never
        if (isRecord(checked.value)) Object.assign(document, checked.value)
    }
    return document as Config
}

/** The document before any `onConfig` schema has checked it: 27.2's three layers, merged. */
function unchecked(entering: Build): Record<string, unknown> {
    const env: Env = { ...process.env }
    // 27.11 — handed what 27.3 derives under the environment, so a default can be built on
    // `ABIDE_DATA_DIR` without deriving it a second time.
    const derivedValues = derived()
    const document: Record<string, unknown> = { ...derivedValues }
    // What the app itself sets, by its defaults or its environment: what abide derived is not in it.
    const declared: Record<string, unknown> = { ...env }
    // 27.6, 37.7 — EVERY `onConfig`'S DEFAULTS, merged over the ones before it.
    for (const { defaults } of inOrder(HOOKS.config, entering)) {
        const given = defaults?.({ ...derivedValues, ...env }) ?? {}
        // 27.4 — SYNCHRONOUS BY CONTRACT; a promise handed back is a contract broken, not a value.
        if (given instanceof Promise)
            throw new Error(
                'abide: onConfig returned a promise. ConfigDefaults is synchronous; read what the defaults need before registering them. RULEBOOK 27.4.',
            )
        Object.assign(document, given as Record<string, unknown>)
        Object.assign(declared, given as Record<string, unknown>)
    }
    refuseRenamed(declared)
    // 27.8 — THE ENVIRONMENT, COERCED TO THE DEFAULT IT OVERRIDES; a value that will not coerce leaves
    // the default standing.
    for (const [name, text] of Object.entries(env)) {
        if (text === undefined) continue
        const coerced = coerce(text, document[name])
        if (coerced !== undefined) document[name] = coerced
    }
    return document
}

/**
 * 27.18 — throws where `declared` sets a name abide no longer reads. BOTH SET IS NO REFUSAL: a
 * deployment is given the new name before the build that reads it, and keeps the old one until then.
 */
function refuseRenamed(declared: Record<string, unknown>): void {
    const left: string[] = []
    for (const [former, name] of Object.entries(RENAMED_SETTINGS))
        if (declared[former] !== undefined && declared[name] === undefined)
            left.push(`${former} is now ${name}`)
    if (left.length > 0)
        throw new Error(
            `abide: ${left.join(', ')}. Rename it in the environment or in onConfig's defaults. RULEBOOK 27.18.`,
        )
}

/**
 * 38.87 — the name the native app shows: `ABIDE_APP_NAME` where `onConfig`'s defaults or the environment
 * carry one, else the package name as 38.46 names the executable. Read before any schema, which may
 * require what only the launcher's start form supplies.
 */
export function shownName(): string {
    const named = declaredString('ABIDE_APP_NAME')
    return named !== undefined && named !== derived().ABIDE_APP_NAME
        ? ownName(named)
        : ownName(executableName(APP_PACKAGE.current.name))
}

/**
 * 38.276 — `name`, or under `abide dev` the name of an app of its own: it keeps no data, and shows no
 * name, that the installed app does, nor that another build's dev server does. `dev`: the build
 * `abide dev` runs the reader as (`isDev()`), or `undefined` where it is no dev server's.
 */
export function ownName(name: string, dev = devBuild()): string {
    return dev === undefined ? name : `${name}${DEV_SUFFIXES[dev]}`
}

// The Mac build's is the window's title too, so it says no more than ` Dev`.
const DEV_SUFFIXES: Record<Build, string> = {
    macos: ' Dev',
    linux: ' Linux Dev',
    windows: ' Windows Dev',
    web: ' Web Dev',
}

/** The build `abide dev` runs this process as, or `undefined` where it is no dev server. */
function devBuild(): Build | undefined {
    return STARTED_AS_DEV ? build() : undefined
}

/**
 * 38.73 — where the native launcher remembers what it did: `ABIDE_DATA_DIR` as the environment and
 * `onConfig`'s defaults set it, else the derived one — read before any schema, for `shownName`'s
 * reason, and before any start, since what a start sends is among what it remembers. `dev`: the
 * build whose dev folder it is (38.276), where the reader is not that build's dev server.
 */
export function launcherDataDirectory(dev = devBuild()): string {
    const named = APP_PACKAGE.current.name ?? UNNAMED
    const directory = declaredString('ABIDE_DATA_DIR')
    return directory !== undefined &&
        directory !== dataDirectory(ownName(named))
        ? directory
        : dataDirectory(ownName(named, dev))
}

function coerce(text: string, standing: unknown): unknown {
    if (typeof standing === 'number') return numberFromText(text)
    if (typeof standing === 'boolean') {
        const lowered = text.toLowerCase()
        if (lowered === 'true' || lowered === '1') return true
        if (lowered === 'false' || lowered === '0') return false
        return undefined
    }
    return text
}

/**
 * The app's name, version and data directory, off its own `package.json` and the platform, and
 * what `addDerived` added.
 *
 * 27.3 — a layer under the other two, so a config or an environment that carries one wins.
 */
export function derived(): Record<string, string> {
    const manifest = APP_PACKAGE.current
    const name = manifest.name ?? UNNAMED
    return {
        ...ADDED,
        ABIDE_APP_NAME: name,
        ABIDE_APP_VERSION: manifest.version ?? UNVERSIONED,
        // 36.4 — A PATH, and never created here: an app that wants the directory makes it, or opens a
        // `database` (47.2).
        ABIDE_DATA_DIR: dataDirectory(ownName(name)),
        ...BUNDLE_LIBRARIES,
    }
}

/** 27.3's `ABIDE_DATA_DIR` for an app named `name`, on this platform. */
export function dataDirectory(name: string): string {
    const home = homedir()
    if (process.platform === 'darwin')
        return `${home}/Library/Application Support/${name}`
    if (process.platform === 'win32')
        return `${process.env.APPDATA ?? `${home}/AppData/Roaming`}/${name}`
    return `${process.env.XDG_DATA_HOME ?? `${home}/.local/share`}/${name}`
}

// 28.4 — THE APP'S NAME IS `log`'s ROOT NAMESPACE, and the config is where the name is decided.
// PEEKED, so a log line written inside an effect does not subscribe it to the configuration.
export function derivedAppName(): string | undefined {
    const resolved = config.peek()
    return typeof resolved?.ABIDE_APP_NAME === 'string'
        ? resolved.ABIDE_APP_NAME
        : undefined
}

/**
 * The name and version an app reports as itself, where a surface outside the app asks.
 *
 * `derived` supplies both, so the fallbacks only answer before the configuration has resolved.
 */
export function appIdentity(): { name: string; version: string } {
    const resolved = config.peek()
    return {
        name: String(resolved?.ABIDE_APP_NAME ?? UNNAMED),
        version: String(resolved?.ABIDE_APP_VERSION ?? UNVERSIONED),
    }
}

/** A setting that must be a positive number, and `fallback` where it is not one. */
export function positiveSetting<Fallback extends number | undefined>(
    name: string,
    fallback: Fallback,
): number | Fallback {
    const declared = Number(config.peek()?.[name])
    return Number.isFinite(declared) && declared > 0 ? declared : fallback
}

/**
 * Whether the switch `name` is on: `true`, or text reading `true` or `1` in any case, as 27.8 coerces
 * one over a boolean default — and off where it is unset or reads as anything else.
 *
 * 45.14.
 */
export function settingOn(name: string): boolean {
    const declared = config.peek()?.[name]
    if (typeof declared === 'boolean') return declared
    return typeof declared === 'string' && coerce(declared, false) === true
}

/** The entries of the comma-separated setting `name`, each trimmed, an empty one dropped: none where it is unset. */
export function listSetting(name: string): string[] {
    const declared = config.peek()?.[name]
    const listed: string[] = []
    if (typeof declared !== 'string') return listed
    for (const part of declared.split(',')) {
        const trimmed = part.trim()
        if (trimmed !== '') listed.push(trimmed)
    }
    return listed
}

// 36.2 — `ABIDE_URL`, parsed once per text it holds, and `undefined` where there is none or it will not
// parse. Read through the configuration, so an environment that moves it moves every address.
// 36.25 — A BUILD THAT IS NOT THE WEB ONE HAS NO PUBLIC ADDRESS: there `ABIDE_URL` names the public app it
// calls, never the origin or the mount it is served at, so it reads as none.
let appUrlFor: string | undefined
let appUrlIs: URL | undefined
let mountIs = ''
function appUrl(entering: Build): URL | undefined {
    const declared = isNativeBuild(entering)
        ? undefined
        : CONFIGS[entering].peek()?.ABIDE_URL
    const text = typeof declared === 'string' ? declared : ''
    if (text !== appUrlFor) {
        appUrlFor = text
        appUrlIs = text === '' ? undefined : (URL.parse(text) ?? undefined)
        mountIs =
            appUrlIs === undefined
                ? ''
                : withoutTrailingSlash(appUrlIs.pathname)
    }
    return appUrlIs
}

// 36.23 — `ABIDE_ORIGINS`, parsed once per text it and `ABIDE_URL` hold: `ABIDE_URL`'s origin, then each
// entry, a bare host taking `ABIDE_URL`'s scheme, or `https:` where there is none.
let listedFor: string | undefined
let listedAre: ReadonlySet<string> = new Set()
function listedOrigins(): ReadonlySet<string> {
    const base = appUrl(build())
    const declared = config.peek()?.ABIDE_ORIGINS
    const text = typeof declared === 'string' ? declared : ''
    const key = `${base?.origin ?? ''} ${text}`
    if (key !== listedFor) {
        listedFor = key
        const scheme = base?.protocol ?? 'https:'
        const origins = new Set<string>()
        if (base !== undefined) origins.add(base.origin)
        for (const trimmed of listSetting('ABIDE_ORIGINS')) {
            const parsed = URL.parse(
                trimmed.includes('://') ? trimmed : `${scheme}//${trimmed}`,
            )
            if (parsed !== null) origins.add(parsed.origin)
        }
        listedAre = origins
    }
    return listedAre
}

/**
 * 36.25, 38.279 — the app's public URL, `ABIDE_URL` as the configuration's layers give it, trailing
 * slash dropped, in every build; `undefined` where none is set. Read before any schema checks the
 * document, which may require what only the launcher's start form supplies.
 */
export function publicUrl(): string | undefined {
    const declared = declaredString('ABIDE_URL')
    return declared === undefined ? undefined : withoutTrailingSlash(declared)
}

/** 16.137, 16.140 — the web build every other build reaches: the one `abide dev` serves, else `ABIDE_URL`. */
export function webBuildUrl(): string | undefined {
    return process.env.ABIDE_DEV_WEB_URL ?? publicUrl()
}

/** 38.357 — `ABIDE_TOKEN`, the seal the web build issued this machine: `undefined` where none is set. */
export function webSeal(): string | undefined {
    return declaredString('ABIDE_TOKEN')
}

/**
 * 36.26 — `ABIDE_LOGIN_URL`, the address of the app's login page, as configured: `undefined` where none
 * is set. A path is read below the app's mount by the one sending a browser there.
 */
export function loginUrl(): string | undefined {
    return declaredString('ABIDE_LOGIN_URL')
}

/** 36.28 — `ABIDE_DEVICE_URL`, the address of the app's own device approval page: `undefined` where none is set. */
export function deviceUrl(): string | undefined {
    return declaredString('ABIDE_DEVICE_URL')
}

/** 26.68 — `ABIDE_PASSKEY_DOMAIN`, the domain the app's passkeys are for: `undefined` where none is set. */
export function passkeyDomain(): string | undefined {
    return declaredString('ABIDE_PASSKEY_DOMAIN')
}

/**
 * 36.26, 36.28 — a setting naming a page, as the request at `url` reaches it: as written where it is a
 * URL, and below the app's mount on its own origin where it is a path.
 */
export function pageSetting(setting: string, url: URL | string): URL {
    return new URL(
        setting.includes('://')
            ? setting
            : `${ownOrigin(url)}${mounted(setting)}`,
    )
}

/**
 * 38.341 — the files `ABIDE_TLS_CERT` and `ABIDE_TLS_KEY` name, which a served build and the native app's
 * network listener serve https with: `undefined` where either is unset.
 */
export function tlsFiles(): { cert: string; key: string } | undefined {
    const cert = declaredString('ABIDE_TLS_CERT')
    const key = declaredString('ABIDE_TLS_KEY')
    return cert === undefined || key === undefined ? undefined : { cert, key }
}

/**
 * The origin `ABIDE_URL` or `ABIDE_ORIGINS` lists for a request naming `requested`, or `undefined` where
 * neither lists one. 36.23, 36.27, 38.344.
 *
 * 36.27 — A PROXY TAKING HTTPS OFF hands the app plain http under the host the browser asked for, so
 * the same host listed as https is the origin the browser is at. Read off what the app lists and
 * never off `x-forwarded-proto`, which any caller can write.
 */
export function listedOrigin(requested: string): string | undefined {
    const listed = listedOrigins()
    if (listed.has(requested)) return requested
    if (!requested.startsWith('http:')) return undefined
    const secured = `https:${requested.slice('http:'.length)}`
    return listed.has(secured) ? secured : undefined
}

/**
 * 38.322 — `ABIDE_UPDATE_PUBLIC_KEY`, the public key a release sent to `/__abide/releases` must be signed by:
 * `undefined` where none is set.
 */
export function releaseKey(): string | undefined {
    return declaredString('ABIDE_UPDATE_PUBLIC_KEY')?.trim() || undefined
}

/**
 * The string `field` is configured as, before any schema, or `undefined` where it is not a string
 * with something in it — or where `onConfig`'s defaults threw, which the boot reports (27.1).
 */
function declaredString(field: string): string | undefined {
    let declared: unknown
    try {
        declared = unchecked(build())[field]
    } catch {
        // 27.1 — what `onConfig` threw is the boot's to report.
        return undefined
    }
    return typeof declared === 'string' && declared !== ''
        ? declared
        : undefined
}

/**
 * The app's own origin for the request at `url`: the one `ABIDE_URL` or `ABIDE_ORIGINS` lists for it, else
 * `ABIDE_URL`'s, and the request's where no `ABIDE_URL` is declared. 36.2, 36.24, 36.27.
 */
export function ownOrigin(url: URL | string): string {
    const requested = (typeof url === 'string' ? new URL(url) : url).origin
    return listedOrigin(requested) ?? appUrl(build())?.origin ?? requested
}

/** Whether `origin` is one of the app's own for the request at `url`. 36.2, 36.24. */
export function isOwnOrigin(origin: string, url: URL | string): boolean {
    if (origin === ownOrigin(url) || listedOrigins().has(origin)) return true
    // 36.2 — with no `ABIDE_URL` the request's own is one too, beside the https one 36.27 reads it as: the
    // same host may be served over plain http as well.
    return (
        appUrl(build()) === undefined &&
        origin === (typeof url === 'string' ? new URL(url) : url).origin
    )
}

// 36.2, 16.10 — THE MOUNT IS `ABIDE_URL`'s PATH, trailing slash dropped, and the root where there is
// none: `entering`'s, the build answering where none is named.
export function configuredMount(entering: Build = build()): string {
    appUrl(entering)
    return mountIs
}
