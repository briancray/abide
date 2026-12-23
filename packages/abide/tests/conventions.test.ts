// CLAUDE.md's rules had no gate, and they are the ones a session reads first and forgets by the
// third file. Not all of them are checkable — "a name is long enough when a reader who has not
// opened the callee can say what it returns" is a judgment and stays one — but a few are exact,
// and every one of those is load-bearing in a way that fails SILENTLY: an import that reads as free
// costs a module's whole union, a `node:` import that nobody justified quietly becomes the pattern,
// and a constants leaf that grew an import stops being a leaf without anything saying so.
//
// A CHECK HERE IS A LINE-LEVEL READING, not a parse, so each one names the spellings it reads and a
// spelling it does not is a hole in it rather than a pass.

import { expect, test } from 'bun:test'

import {
    CITATION,
    rulebookClauses,
} from '../../dogfood/src/rulebook/lib/rulebookClauses.ts'

const ABIDE = new URL('../', import.meta.url)
const PACKAGES = new URL('../../', import.meta.url)

async function sources(
    root: URL,
    pattern = '**/*.ts',
): Promise<{ path: string; text: string }[]> {
    const out: { path: string; text: string }[] = []
    for (const path of new Bun.Glob(pattern).scanSync({
        cwd: Bun.fileURLToPath(root),
        onlyFiles: true,
    })) {
        if (path.includes('node_modules')) continue
        out.push({ path, text: await Bun.file(new URL(path, root)).text() })
    }
    return out
}

// Every package's own source, relative to `packages/`: the framework (its tests, benches and
// browser specs are its own), the harness, the docs app's source, scripts and browser specs, the
// bridge — and the repo's own release scripts beside `packages/`.
const AUTHORED = [
    'abide/**/*.ts',
    'harness/**/*.ts',
    'dogfood/src/**/*.ts',
    'dogfood/scripts/**/*.ts',
    'dogfood/e2e/**/*.ts',
    'bridge/**/*.ts',
    '../scripts/**/*.ts',
]

async function authored(
    extension = 'ts',
): Promise<{ path: string; text: string }[]> {
    const out: { path: string; text: string }[] = []
    for (const pattern of AUTHORED)
        out.push(
            ...(await sources(PACKAGES, pattern.replace(/ts$/, extension))),
        )
    return out
}

const COMMENT_LINE = /^\s*(\/\/|\*|\/\*)/

// CLAUDE.md, "seams and imports": `@abide/abide` / `@abide/abide/runtime` / `@abide/abide/server` are what an APP
// resolves through, and a file inside this package reaching for one is asking a curated barrel for
// a name it could have taken from the module. It also builds a cycle the bundler has to break.
// THREE SPELLINGS reach a specifier — `from '…'`, `import('…')` and the bare side-effect
// `import '…'` — and the last two were not read until the third was the only one checked.
// THE REVERT: an `await import('@abide/abide/server')` in any src file is named here.
const SELF_IMPORT =
    /(?:\bfrom\s*|\bimport\s*\(\s*|^\s*import\s+)'(@abide\/abide(?:\/[\w-]+)?)'/gm

test('framework code imports by seam, never through its own public specifier', async () => {
    const offenders: string[] = []
    for (const { path, text } of await sources(ABIDE)) {
        // THE STARTER `abide scaffold` COPIES IS AN APP'S CODE, and resolves abide as an app does —
        // and a bench or a browser spec measures what an app ships, so it resolves abide the same way.
        if (
            path.startsWith('tests/') ||
            path.startsWith('scaffold/') ||
            path.startsWith('scaffold-todo/') ||
            path.startsWith('bench/') ||
            path.startsWith('e2e/')
        )
            continue
        for (const match of text.matchAll(SELF_IMPORT)) {
            offenders.push(`${path}: ${match[1]}`)
        }
    }
    expect(offenders).toEqual([])
})

// CLAUDE.md, "checks": A TEST NEVER WAITS ON A CHILD SYNCHRONOUSLY. A `bun test --parallel` worker can
// lose a child's exit, and a synchronous wait then spins for good where no timeout can reach it —
// the gate hangs and reports nothing. `spawned` from `harness/gate` awaits with a deadline instead.
// `execSync` and `execFileSync` are the same wait spelled by `node:child_process`. A playwright
// spec runs in a bun worker too (`bunx --bun playwright test`), so the browser specs are in the globs.
// THE REVERT: write one `Bun.spawn[S]ync(` into any test; it is named here, and an
// `exec[S]ync(` or `execFile[S]ync(` is too.
test('no test waits on a child process synchronously — 43.24', async () => {
    const offenders: string[] = []
    for (const pattern of [
        'abide/tests/**/*.ts',
        'harness/tests/**/*.ts',
        'harness/src/**/*.ts',
        'harness/scripts/**/*.ts',
        'abide/bench/**/*.ts',
        'dogfood/tests/**/*.ts',
        'dogfood/scripts/**/*.ts',
        'abide/e2e/**/*.ts',
        'harness/e2e/**/*.ts',
        'dogfood/e2e/**/*.ts',
        'dogfood/src/**/*.test.ts',
        'bridge/tests/**/*.ts',
        '../scripts/**/*.ts',
    ])
        for (const { path, text } of await sources(PACKAGES, pattern))
            for (const line of text.split('\n'))
                if (
                    /\b(?:spawn|exec|execFile)[S]ync\(/.test(line) &&
                    !COMMENT_LINE.test(line)
                )
                    offenders.push(`${path}: ${line.trim()}`)
    expect(offenders).toEqual([])
})

// CLAUDE.md, "writing code": a `node:` import names the bun api it stands in for, in the comment.
// The rule is not "never" — it is that the reason is written down where the next reader meets it,
// so a stand-in cannot quietly become the house pattern.
// THREE SPELLINGS reach a `node:` module: `from 'node:…'` — on the import's own line or, for one
// broken over several, on its closing `} from` — `require('node:…')` and `import('node:…')`. The
// comment sits on the line naming the module or on the statement's first line.
// A string holding import text (a compiler test's input) is not an import, so the static spelling
// is read only where a statement starts.
// THE REVERT: an `import {` broken over lines with no comment on its `} from 'node:path'` is named
// here, and the single-line reading this replaced passed it — as it passes the five
// `require('node:fs')` in `tests/cli*.test.ts` this one found.
const NODE_MODULE =
    /^\s*(?:import|export)\b[^'"`]*\bfrom\s*'node:|^\s*\}\s*from\s*'node:|\b(?:require|import)\s*\(\s*'node:/
const JUSTIFIED = /\/\/\s*\S/

test('every node: import names the bun api it stands in for', async () => {
    const bare: string[] = []
    for (const { path, text } of await sources(ABIDE)) {
        const lines = text.split('\n')
        for (let index = 0; index < lines.length; index += 1) {
            const line = lines[index] ?? ''
            if (!NODE_MODULE.test(line) || COMMENT_LINE.test(line)) continue
            if (JUSTIFIED.test(line)) continue
            // A `} from 'node:…'` closes an import that opened lines above it.
            let opening = index
            if (/^\s*\}/.test(line))
                while (
                    opening > 0 &&
                    !/^\s*(?:import|export)\b/.test(lines[opening] ?? '')
                )
                    opening -= 1
            if (opening !== index && JUSTIFIED.test(lines[opening] ?? ''))
                continue
            bare.push(`${path}:${index + 1}: ${line.trim()}`)
        }
    }
    expect(bare).toEqual([])
})

// A `URL`'s `pathname` is PERCENT-ENCODED: under a directory with a space in its name it reads
// `/x%20y/`, a path no file sits at, and what read through it is silently missed rather than
// refused — a handler dropped from the manifest, a lint that switches itself off. A path on disk
// is `Bun.fileURLToPath`. A `pathname` inside a template literal is code the compiler EMITS, where
// it is a URL rather than a path, and is not read here.
// A test, a script or a bench finds its fixtures the same way, so every authored file is read, and
// the reach spans lines, as a formatter splits a long one.
// THE REVERT: `new URL('./x', import.meta.url).pathname` in any authored file is named here.
const URL_AS_PATH = /new URL\([^)]*import\.meta\.url\s*\)\s*\.pathname/g

test("a module finds its files by path, never by a URL's pathname", async () => {
    const encoded: string[] = []
    const files = [
        ...(await authored()),
        ...(await sources(PACKAGES, 'dogfood/tests/**/*.ts')),
    ]
    for (const { path, text } of files)
        for (const found of text.matchAll(URL_AS_PATH)) {
            const lineStart = text.lastIndexOf('\n', found.index) + 1
            const before = text.slice(lineStart, found.index)
            if (COMMENT_LINE.test(before) || before.includes('`')) continue
            const line = text.slice(0, found.index).split('\n').length
            encoded.push(`${path}:${line}: ${found[0]}`)
        }
    expect(encoded).toEqual([])
})

// CLAUDE.md, "seams and imports": a constant crossing a seam lives in a LEAF — its own UPPERCASE
// file with no imports of its own. A leaf that grows one stops being a leaf, and what that costs is
// paid by every module that took the constant: the import edge is priced by the module it lands on,
// so a leaf with a dependency drags that dependency onto every page that read one number.
// A RE-EXPORT is an import edge spelled `export … from`, and a dynamic `import(…)` is one too.
// `import type` IS NOT: it leaves no edge in the emitted module, which is what lets a leaf name
// the shape of what it holds.
// THE REVERT: an `export { X } from './x'` in any UPPERCASE leaf is named here, on one line or
// several; an `import type` in the same leaf is not.
const EDGE =
    /^import(?!\s+type\b)\s|^export(?!\s+type\b)[^;=()]*?\bfrom\s*['"]|\bimport\s*\(/m

test('a constants leaf has no imports of its own', async () => {
    const grown: string[] = []
    for (const { path, text } of await authored()) {
        const name = path.slice(path.lastIndexOf('/') + 1, -'.ts'.length)
        if (!/^[A-Z][A-Z0-9_]*$/.test(name)) continue
        if (EDGE.test(text)) grown.push(path)
    }
    expect(grown).toEqual([])
})

// CLAUDE.md, "writing code": a file is named after what it EXPORTS when it exports one thing, so a
// reader holding the import line knows which of the three it is without opening it. The framework's
// own addresses are the stated exception and are listed rather than inferred: a file the framework
// finds BY NAME (`layout`, `error`, `preload`), a barrel (`index`), and the CLI's own entry
// (`bin/abide.ts`).
// EVERY EXPORT SPELLING COUNTS, `export function*`, `enum`, `let`, `default` and `export { … }`
// among them: a reading blind to one sees a file exporting two things as exporting the other one.
// THE REVERT: a file exporting only `function* notItsName` is named here, and so is one exporting
// only an `enum` or an `export { a as notItsName }`.
const ADDRESSES = new Set(['index', 'layout', 'error', 'preload', 'abide'])

const DECLARED =
    /^export (?:default )?(?:declare )?(?:async )?(?:abstract )?(?:const enum|const|let|var|function\*?|class|type|interface|enum) (\w+)/gm
const LISTED = /^export (?:type )?\{([^}]*)\}/gm

/**
 * The names a module exports, as far as a line-level reading can tell — `undefined` where it
 * cannot (an `export *`, an anonymous default), which the rule then has nothing to say about.
 */
function exportedNames(text: string): string[] | undefined {
    if (/^export \*/m.test(text)) return undefined
    if (/^export default (?!(?:async )?(?:function|class)\b)/m.test(text))
        return undefined
    const names: string[] = []
    for (const declared of text.matchAll(DECLARED))
        names.push(declared[1] ?? '')
    for (const listed of text.matchAll(LISTED))
        for (const entry of (listed[1] ?? '').split(',')) {
            const name = entry
                .trim()
                .split(/\s+as\s+/)
                .pop()
                ?.replace(/^type\s+/, '')
            if (name) names.push(name)
        }
    return names
}

test('a file exporting one thing is named after what it exports', async () => {
    const misnamed: string[] = []
    for (const { path, text } of await authored()) {
        // A test file, a package's or an app's, is named for what it tests.
        if (/^\w+\/tests\//.test(path) || path.endsWith('.test.ts')) continue
        // A server file is `<name>.server.ts` (RULEBOOK 16.29), a worker file `<name>.worker.ts`
        // (RULEBOOK 55.1) and a param file `<NAME>.param.ts` (RULEBOOK 23.24), and the name is the
        // part before.
        const name = path
            .slice(path.lastIndexOf('/') + 1, -'.ts'.length)
            .replace(/\.(?:server|worker|param)$/, '')
        if (ADDRESSES.has(name)) continue
        const exported = exportedNames(text)
        if (exported?.length !== 1) continue
        if (name !== exported[0])
            misnamed.push(`${path}: exports ${exported[0]}`)
    }
    expect(misnamed).toEqual([])
})

// The same rule for a component: a `.abide` file is named for its default, the component — whatever
// its `<script module>` exports beside it (34.33) — and it is TitleCase. A `.abide` directly in an
// address directory is a page, named for its address (23.14, 23.21) — `index`, `[id]`,
// `getting-started` — and a component is one under a `lib` or a `tests` directory, or a package's
// outside every app's `src`.
// THE REVERT: a `lowerCase.abide` under a lib directory is named here.
const ROUTED = new Set(['layout', 'error', 'launcher'])

test('a component file is named in TitleCase', async () => {
    const misnamed: string[] = []
    for (const { path } of await authored('abide')) {
        const name = path.slice(path.lastIndexOf('/') + 1, -'.abide'.length)
        if (ROUTED.has(name)) continue
        const component =
            /\/(?:lib|tests)\//.test(path) || !/\/src\//.test(path)
        if (!component) continue
        if (!/^[A-Z][a-zA-Z0-9]*$/.test(name)) misnamed.push(path)
    }
    expect(misnamed).toEqual([])
})

// CLAUDE.md, "documents": the clauses are what stops one rule being decided twice by two sessions
// that never met, and the join between them and the code is a number in a comment. The docs gate
// already holds REGISTRY and BRAND to citations that resolve; the framework's own comments were
// the third citing document and had no gate at all. Four had gone stale unnoticed — three naming
// a clause that had moved one number, and one naming a section that was never written.
//
// WHAT THIS CANNOT CATCH is the whole of an amendment: a citation that still RESOLVES while what
// it meant moved. That stays a rule rather than a check, and re-reading every hit is what an
// amendment costs.
//
// A MEASUREMENT IS TOLD FROM A CITATION BY ITS UNIT, and that is why every number in these
// comments carries one. `2.39 -> 1.86 ns` reads as two clause numbers to anything that only sees
// the digits, so the unit goes on both ends rather than on the last — the alternative is a
// heuristic over arrows and ranges that is wrong in one direction or the other.
//
// `%` IS NOT WORD-FINAL. It was written into the alternation behind a `\b` with the rest,
// which can never hold after a non-word character — so `0.7% floor` read as a citation of
// clause 0.7 and this gate caught its own author writing one.
//
// THE REVERT: putting `3.19` back on `Keyed.ts:52` reports
// `src/shared/reactive/Keyed.ts:52: 3.19` against an empty list. Reverting one of the
// off-by-one citations instead reports NOTHING — `1.7` is a live clause again, carrying a
// different rule — which is this gate's own blind spot demonstrated on itself.
const UNIT = /^\s*(?:(?:ns|µs|ms|s|x)\b|%)/

test('every clause a framework comment cites exists', async () => {
    const rulebook = await Bun.file(
        new URL('../../../docs/RULEBOOK.md', import.meta.url),
    ).text()
    const ids = new Set<string>()
    for (const { id } of rulebookClauses(rulebook)) ids.add(id)
    expect(ids.size).toBeGreaterThan(100)

    const dangling: string[] = []
    for (const { path, text } of await sources(new URL('src/', ABIDE))) {
        const lines = text.split('\n')
        for (let index = 0; index < lines.length; index += 1) {
            const line = lines[index] ?? ''
            if (!line.trimStart().startsWith('//')) continue
            for (const cited of line.matchAll(CITATION)) {
                const id = cited[1] ?? ''
                const after = line.slice(
                    (cited.index ?? 0) + (cited[0]?.length ?? 0),
                )
                if (UNIT.test(after) || ids.has(id)) continue
                dangling.push(`src/${path}:${index + 1}: ${id}`)
            }
        }
    }
    expect(dangling).toEqual([])
})

// 38.94 — `sideEffects` in the package's `package.json` lets a bundler drop a module none of whose
// exports a build uses, and a module that WRITES OUTSIDE ITSELF as it loads is then dropped with its
// write: the compiled executable lost `installServer()` that way, and a page its published counters.
// So every such module is listed, and every file listed by name is one. A write to a module's OWN
// export (`refuse.named = named`) is not listed: it matters only where that export is used, and a
// used export keeps its module. THE SPELLINGS READ are a column-0 statement opening with `(`/`;(`,
// a member assignment, or a call, outside a template literal; a `for` or `if` at column 0 is not.
// THE REVERT: drop `./src/shared/WORK.ts` from the list and it is named here; list
// `./src/shared/log.ts` and that is named as listed with no write.
const LOAD_WRITE =
    /^(?:;?\(|([A-Za-z_$][\w$]*)(?:\.[\w$]+)+\s*=[^=]|(?!(?:if|for|while|switch|return|await|export|import|const|let|var|function|class|type|interface|declare)\b)([A-Za-z_$][\w$]*)(?:\.[\w$]+)*\(\s*([A-Za-z_$][\w$]*)?)/

function writesOutsideItself(text: string): boolean {
    let insideTemplate = false
    for (const line of text.split('\n')) {
        const opened = insideTemplate
        for (const tick of line.matchAll(/\\?`/g))
            if (tick[0] === '`') insideTemplate = !insideTemplate
        if (opened) continue
        const write = LOAD_WRITE.exec(line)
        if (write === null) continue
        // `Object.defineProperty(x, …)` and its kin write to their first argument.
        const target =
            write[1] ?? (write[2] === 'Object' ? write[3] : undefined)
        if (
            target === undefined ||
            !new RegExp(
                `^(?:export )?(?:const|let|var|function|class) ${target}\\b`,
                'm',
            ).test(text)
        )
            return true
    }
    return false
}

test('a module that writes outside itself at load is listed in sideEffects, and only one — 38.94', async () => {
    const listed = (
        (await Bun.file(new URL('package.json', ABIDE)).json()) as {
            sideEffects: string[]
        }
    ).sideEffects
    const globs = listed.map((pattern) => new Bun.Glob(pattern))
    const unlisted: string[] = []
    const found = new Set<string>()
    for (const { path, text } of await sources(ABIDE, '{src,bin}/**/*.ts')) {
        const relative = `./${path}`
        if (!writesOutsideItself(text)) continue
        found.add(relative)
        if (!globs.some((glob) => glob.match(relative))) unlisted.push(relative)
    }
    expect(unlisted).toEqual([])
    const stale: string[] = []
    for (const pattern of listed)
        if (!pattern.includes('*') && !found.has(pattern)) stale.push(pattern)
    expect(stale).toEqual([])
})

// A PUBLISHED PACKAGE NAMES ITS WORKSPACE DEPENDENCIES BY VERSION. The release is `changeset publish`,
// which hands each package to `npm publish`, and npm copies `workspace:*` into the tarball as written —
// so the published package names a protocol no registry install can resolve. `bun pm pack`, which the
// scaffold smoke packs with, rewrites it, so that check passes against an artifact the release never
// makes. A dev dependency is exempt: nothing installing the package reads one. Bun links an exact
// version to the workspace's own package exactly as it links `workspace:*`.
// THE REVERT: `@abide/abide`'s `@abide/bridge` back to `workspace:*` — the package and the name are
// listed.
test('a published package depends on no workspace: protocol at run time', async () => {
    const unresolvable: string[] = []
    for (const directory of ['abide', 'bridge', 'harness', 'dogfood']) {
        const manifest = (await Bun.file(
            new URL(`${directory}/package.json`, PACKAGES),
        ).json()) as {
            name: string
            private?: boolean
            dependencies?: Record<string, string>
            peerDependencies?: Record<string, string>
            optionalDependencies?: Record<string, string>
        }
        if (manifest.private === true) continue
        for (const field of [
            manifest.dependencies,
            manifest.peerDependencies,
            manifest.optionalDependencies,
        ])
            for (const [name, range] of Object.entries(field ?? {}))
                if (range.startsWith('workspace:'))
                    unresolvable.push(`${manifest.name}: ${name} ${range}`)
    }
    expect(unresolvable).toEqual([])
})

// 49.13 — A LISTENER IS NAMED `on<event>`, as the element it is spread on names it: a member named
// for the bare event is one an app must wire by hand (`onkeydown={list.keydown}`), where `on<event>`
// spreads and composes with the app's own (32.109). Read off REGISTRY's signatures: a member, an
// option or a method taking an `Event`, named for an event the DOM fires. THE REVERT: name
// `listbox`'s listener `keydown` again; `keydown` is reported.
test('a listener the framework hands out or takes is named on<event> — 49.13', async () => {
    const events = new Set<string>()
    // happy-dom's `on<event>` properties are not enumerable: the chain is walked by name.
    for (
        let prototype: object | null = document.createElement('div');
        prototype !== null;
        prototype = Object.getPrototypeOf(prototype)
    )
        for (const key of Object.getOwnPropertyNames(prototype))
            if (key.startsWith('on')) events.add(key.slice(2))
    expect(events.has('keydown')).toBe(true)
    const registry = await Bun.file(
        new URL('../docs/REGISTRY.md', PACKAGES),
    ).text()
    const offenders: string[] = []
    for (const match of registry.matchAll(
        /\b([a-z]+)\??(?::\s*\(|\()\s*event\s*:\s*[A-Za-z]*Event\b/g,
    ))
        if (events.has(match[1] ?? '')) offenders.push(match[1] ?? '')
    expect(offenders).toEqual([])
})

// 49.13 — AN `on` NAME AN ELEMENT OR A COMPONENT TAKES IS LOWERCASE, as `onclick` is: a key in a
// REGISTRY signature's record — an option, a part's member — and a prop a `.abide` file declares.
// A function an app calls by name (`onError`) and a positional parameter (`onSettled`) are neither,
// and keep their case. THE REVERT: name `listbox`'s `onpick` option `onPick`; `onPick` is reported.
test('an on name an element or a component takes is lowercase — 49.13', async () => {
    const offenders: string[] = []
    const registry = await Bun.file(
        new URL('../docs/REGISTRY.md', PACKAGES),
    ).text()
    for (const match of registry.matchAll(
        /[{;]\s*(?:readonly\s+)?(on[A-Z][A-Za-z]*)\??:/g,
    ))
        offenders.push(`REGISTRY.md: ${match[1]}`)
    for (const { path, text } of await sources(PACKAGES, '**/*.abide'))
        for (const match of text.matchAll(
            /props<[\s\S]*?>\(\)|\{#component [A-Z]\w*\([^)]*\)\}/g,
        ))
            for (const key of match[0].matchAll(/\b(on[A-Z][A-Za-z]*)\??:/g))
                offenders.push(`${path}: ${key[1]}`)
    expect(offenders).toEqual([])
})

// 59.2 — AN OPTIONAL PROPERTY ACCEPTS `undefined`, written out: `name?: T | undefined`. Under
// `exactOptionalPropertyTypes` a bare `name?: T` takes the property's absence and refuses
// `undefined`, so an app with that setting on cannot hand an option on that it may not have — and
// one without it reads both as the same. The framework reads an option given `undefined` as one not
// given (59.1), and the type says so for every reader. In abide's source and the harness's, interfaces,
// type literals and classes alike. A PARSE, unlike the checks above: the checker's own syntax tree,
// since a type's end is no line's. THE REVERT: write `concurrency?: number` in `PipeOptions` and it
// is named.
test('an optional property accepts undefined — 59.2', async () => {
    const { SyntaxKind } = await import('typescript/ast')
    const { API } = await import('typescript/async')
    type Node = import('typescript/ast').Node
    type Typed = Node & {
        postfixToken?: Node
        type?: Node
        types?: readonly Node[]
        literal?: Node
        name: Node
    }
    const ACCEPTING = new Set([
        SyntaxKind.UndefinedKeyword,
        SyntaxKind.AnyKeyword,
        SyntaxKind.UnknownKeyword,
    ])
    const accepts = (type: Typed | undefined): boolean =>
        type === undefined ||
        ACCEPTING.has(type.kind) ||
        (type.kind === SyntaxKind.LiteralType &&
            type.literal?.kind === SyntaxKind.UndefinedKeyword) ||
        (type.kind === SyntaxKind.ParenthesizedType &&
            accepts(type.type as Typed)) ||
        (type.kind === SyntaxKind.UnionType &&
            (type.types ?? []).some((member) => accepts(member as Typed)))
    const refusing: string[] = []
    for (const name of ['abide', 'harness']) {
        const root = Bun.fileURLToPath(new URL(name, PACKAGES))
        const api = new API({ cwd: root })
        try {
            const snapshot = await api.createSnapshot({
                openProjects: [`${root}/tsconfig.json`],
            })
            const program = snapshot.getProjects()[0]?.program
            for (const file of (await program?.getSourceFileNames()) ?? []) {
                if (!file.startsWith(`${root}/src/`)) continue
                const source = await program?.getSourceFile(file)
                if (source === undefined) continue
                const visit = (node: Node): void => {
                    const typed = node as Typed
                    if (
                        (node.kind === SyntaxKind.PropertySignature ||
                            node.kind === SyntaxKind.PropertyDeclaration) &&
                        typed.postfixToken?.kind === SyntaxKind.QuestionToken &&
                        !accepts(typed.type as Typed | undefined)
                    ) {
                        const line = source.text
                            .slice(0, node.getStart())
                            .split('\n').length
                        refusing.push(
                            `${name}/${file.slice(root.length + 1)}:${line} ${typed.name.getText()}`,
                        )
                    }
                    node.forEachChild((child: Node) => {
                        visit(child)
                    })
                }
                visit(source as unknown as Node)
            }
        } finally {
            await api.close()
        }
    }
    expect(refusing).toEqual([])
})

// 38.123 — A BUN PINNED IN THIS REPO IS ONE ABIDE RUNS ON: the docs' Dockerfile and each workflow name
// their own, and one left behind when `engines.bun` rises refuses at build, on the machine that deploys
// rather than on this one. THE REVERT: put the docs' Dockerfile back on `oven/bun:1.4.4`; it is listed.
test('every bun this repo pins is one abide runs on — 38.123', async () => {
    const needed = (await Bun.file(new URL('package.json', ABIDE)).json())
        .engines.bun as string
    const pinned: string[] = []
    const behind: string[] = []
    for (const path of [
        'packages/dogfood/Dockerfile',
        '.github/workflows/ci.yml',
        '.github/workflows/release.yml',
    ]) {
        const text = await Bun.file(new URL(`../${path}`, PACKAGES)).text()
        for (const [, version] of text.matchAll(
            /(?:oven\/bun:|bun-version: *)([\w.-]+)/g,
        )) {
            pinned.push(path)
            if (!Bun.semver.satisfies(version as string, needed))
                behind.push(`${path}: ${version}, and abide needs ${needed}`)
        }
    }
    expect(behind).toEqual([])
    // Every file read names one, so a pin respelled is not passed over.
    expect(new Set(pinned).size).toBe(3)
})
