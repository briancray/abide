// THE SITE: one page per REGISTRY `##` section — one export an app imports, or one construct it
// writes (40.2, 40.3) — grouped as REGISTRY groups them: its route, its words, the section it
// documents (40.4) and where a reader reaches for it (40.36). One home for what a page is CALLED and
// what it COVERS, so the nav, the home page's index, the page's own header and the coverage gates
// read one list. What a page SAYS is its `index.abide`: its examples, its See also and its Tests.

/** Where a page's name is written and where it runs (40.36). */
export type Where =
    | 'component'
    | 'browser'
    | 'server'
    | 'rpc'
    | 'serverHook'
    | 'hook'
    | 'worker'
    | 'preload'
    | 'app'
    | 'topic'
    | 'anywhere'
    | 'test'
    | 'terminal'

/** One chip of the line above a page's title, and what its tooltip says of it. */
export type Chip = { label: string; tip: string }

const chip = (label: string, tip: string): Chip => ({ label, tip })

// The files a name is written in, as their patterns.
const ABIDE = chip('*.abide', 'A component, page or layout.')
const TS = chip('*.ts', 'Any TypeScript module.')
const SCRIPT_SERVER = chip(
    '<script server>',
    "A .abide file's server block, which runs on the server and is never sent to the browser.",
)
const RPC_FILE = chip('*.rpc.ts', 'An rpc file: a handler with an address.')
const SERVER_FILE = chip(
    '*.server.ts',
    'A server file, which is never sent to the browser.',
)
const TEST_FILE = chip('*.test.ts', 'A test file, run by bun test.')
const WORKER_FILE = chip(
    'lib/*.worker.ts',
    'A worker file: each export runs in a worker thread.',
)
const BUNFIG = chip('bunfig.toml', "Bun's config, listed under [test] preload.")

// The sides a name runs on.
const BROWSER = chip('browser', 'Runs in the browser.')
const SERVER = chip('server', 'Runs on the server.')
const SSR = chip(
    'SSR',
    "Rendered into the page's HTML on the server, so it shows before any script loads.",
)
const BROWSER_ONLY = chip(
    'browser only',
    'Runs in the browser, and does nothing on the server.',
)
const SERVER_ONLY = chip(
    'server only',
    'Runs on the server alone, imported from @abide/abide/server.',
)

/**
 * What the line above a page's title says of where it is reached for — the files its name is
 * written in, as their patterns, then the sides it runs on, a chip each — and the nav's mark for it.
 * A topic says neither (40.36), and a command is written in no file.
 */
export const WHERE: Readonly<
    Record<
        Where,
        {
            written: readonly Chip[] | undefined
            runs: readonly Chip[] | undefined
            mark: string | undefined
        }
    >
> = {
    // Markup runs in the browser, and the server renders it into the page rather than running it
    // as server code — `SSR`, apart from a name that runs there.
    component: {
        written: [ABIDE],
        runs: [BROWSER, SSR],
        mark: undefined,
    },
    browser: { written: [ABIDE, TS], runs: [BROWSER_ONLY], mark: 'browser' },
    server: {
        written: [SCRIPT_SERVER, RPC_FILE, SERVER_FILE],
        runs: [SERVER_ONLY],
        mark: 'server',
    },
    // 16.2 — an `rpc` is an rpc file's default export, and written nowhere else.
    rpc: { written: [RPC_FILE], runs: [SERVER_ONLY], mark: 'server' },
    // 37.13 — a hook is called in a `.abide` or an rpc file, which give it the route it is filed at.
    serverHook: {
        written: [SCRIPT_SERVER, RPC_FILE],
        runs: [SERVER_ONLY],
        mark: 'server',
    },
    hook: {
        written: [ABIDE, RPC_FILE],
        runs: [BROWSER, SERVER],
        mark: undefined,
    },
    worker: {
        written: [WORKER_FILE],
        runs: [
            chip('worker thread', 'Runs in a worker thread, off the main one.'),
            BROWSER,
            SERVER,
        ],
        mark: undefined,
    },
    app: { written: [TEST_FILE, TS], runs: [SERVER_ONLY], mark: 'server' },
    topic: { written: undefined, runs: undefined, mark: undefined },
    preload: {
        written: [BUNFIG],
        runs: [chip('`bun test`', 'Runs under bun test.')],
        mark: undefined,
    },
    anywhere: {
        written: [ABIDE, TS],
        runs: [BROWSER, SERVER],
        mark: undefined,
    },
    test: {
        written: [TEST_FILE],
        runs: [chip('`bun test`', 'Runs under bun test.')],
        mark: undefined,
    },
    terminal: {
        written: [],
        runs: [chip('terminal', 'Run from a terminal.')],
        mark: undefined,
    },
}

export type SitePage = {
    route: string
    /** A guide: how its section's names fit together, documenting no REGISTRY section (40.39). */
    guide: boolean
    /** The name it documents, or the construct it is. */
    title: string
    /** What the nav calls it. */
    nav: string
    /** One sentence: what you use it for. The home page's index lists it under the page. */
    description: string
    /** The REGISTRY `##` heading whose rows this page carries. */
    registry: string
    where: Where
    /** The run of pages in its group it is listed under in the nav, where the group has runs. */
    subgroup: string | undefined
    /** A few words: what it is, on a card of its section's gallery (40.55). */
    tagline: string | undefined
}

/**
 * What a group's examples prove, which decides what a page shows beside each example
 * (40.40-40.45): a pure function by its call, a construct by being written, a
 * behavior by the markup it makes and the rules that style it, a server name by a real request and its answer, and a command by what it printed.
 */
export type Form =
    'reference' | 'authoring' | 'anatomy' | 'exchange' | 'transcript'

/**
 * THE SITE'S SECTIONS, each a link of the site bar, in its order (40.54): a section is the groups a
 * reader works in together, and the nav lists only the groups of the section the page shown is in.
 */
export const SECTIONS = [
    'App',
    'Reactives',
    '.abide files',
    'RPCs',
    'Data',
    'Behaviors',
    'Helpers',
    'Tooling',
] as const

export type Section = (typeof SECTIONS)[number]

export type SiteGroup = {
    group: string
    section: Section
    /** One sentence: what the pages in it have in common. */
    description: string
    form: Form
    pages: readonly SitePage[]
}

// A page as written: `nav` and `registry` are its `title` unless it says otherwise.
// A guide documents no section, so its `registry` is `''`.
type WrittenPage = Omit<
    SitePage,
    'nav' | 'registry' | 'subgroup' | 'guide' | 'tagline'
> & {
    nav?: string
    registry?: string
    subgroup?: string
    guide?: true
    tagline?: string
}

const WRITTEN: readonly {
    group: string
    section: Section
    description: string
    form: Form
    pages: readonly WrittenPage[]
}[] = [
    {
        group: 'Anatomy',
        section: 'App',
        description:
            'What an app is made of: the files it writes, the addresses they answer at, and what it is set with.',
        form: 'authoring',
        pages: [
            {
                route: '/app',
                title: 'App',
                description:
                    "Everything around an app's code: its files and addresses, the surfaces it is reached by — a browser, the native app, a model, a terminal — and the process that runs it.",
                where: 'anywhere',
                guide: true,
            },
            {
                route: '/pages/files',
                title: 'Files abide reads',
                nav: 'Files',
                description:
                    "Lay out the app so each file's path decides its address, its side and its role, and configure the build in `bunfig.toml`.",
                registry: 'Files',
                tagline: 'Every file name abide reads.',
                where: 'topic',
            },
            {
                route: '/pages/routes',
                title: 'Routes',
                description:
                    'Answer many addresses with one page through dynamic, optional and rest segments, and turn away a segment a matcher refuses.',
                tagline: 'A file at the address its path spells.',
                where: 'topic',
            },
            {
                route: '/handlers/mount-paths',
                title: 'Mount paths',
                description:
                    "Find the address a handler answers at from its file's path, its `[param]` segments and its `<script server>`.",
                where: 'topic',
                tagline: "The address a file's path spells.",
            },
            {
                route: '/app/environment',
                title: 'Environment variables',
                nav: 'Environment',
                description:
                    'Set the port, public URL, per-platform values, secrets, logging, offline mode and telemetry export with environment variables.',
                where: 'topic',
                tagline: 'Port, URL, secrets and logging, set outside.',
            },
        ],
    },
    {
        group: 'Native',
        section: 'App',
        description:
            'The same pages as a desktop app, compiled from the same app: its own window, its launcher, its menu bar and its updates.',
        form: 'reference',
        pages: [
            {
                route: '/native-app/native',
                title: '`native`',
                description:
                    "Tell the native app's window from a browser, and drag the window by a header drawn under its controls.",
                where: 'anywhere',
                tagline: 'Tell the native window from a browser.',
            },
            {
                route: '/native-app/pending-update',
                title: '`pendingUpdate`',
                description:
                    'Show the update the native window has staged, and restart into it.',
                where: 'browser',
                tagline: 'A staged update, a restart away.',
            },
            {
                route: '/native-app/refused-update',
                title: '`refusedUpdate`',
                description:
                    'Show why the native app turned its last update away, so the person at it can fix it.',
                where: 'browser',
                tagline: 'Why an update did not take.',
            },
            {
                route: '/native-app/on-menu',
                title: '`onMenu`',
                description:
                    "Add menus to the native app's menu bar while a layout or page stands, following the values they read.",
                where: 'component',
                tagline: 'Menus a page adds to the menu bar.',
            },
            {
                route: '/native-app/menu-item',
                title: '`menuItem`',
                description:
                    'Make a menu bar entry that runs your function when picked, or one the platform performs by role.',
                where: 'anywhere',
                tagline: 'A menu entry that runs your function.',
            },
            {
                route: '/app/on-launcher',
                title: '`onLauncher`',
                description:
                    "Set the native app's window, launcher forms, menu bar extra and update feed.",
                where: 'serverHook',
                tagline: 'The native window and its launcher forms.',
            },
        ],
    },
    {
        group: 'AI',
        section: 'App',
        description:
            "A visitor's own agent paired with the site, and an assistant inside the app calling the app's handlers as the person who asked.",
        form: 'reference',
        pages: [
            {
                route: '/cli/bridge',
                title: '`abide-bridge`',
                description:
                    "Pair your own Claude Code, Codex or Antigravity with an abide site's assistant, register its pairing links, and make allowed sites ask again.",
                where: 'terminal',
                tagline: 'Your agent, paired with a site.',
            },
            {
                route: '/ai/assistant',
                title: '`assistant`',
                description:
                    'Stream a conversation with a model whose tools are your handlers, from a handler you write.',
                where: 'server',
                tagline: 'A conversation with a model, streamed.',
            },
            {
                route: '/ai/results-of',
                title: '`resultsOf`',
                description:
                    "Read what a stored conversation's calls to one handler answered, typed as that handler's value.",
                where: 'anywhere',
                tagline: "What a conversation's calls answered, typed.",
            },
            {
                route: '/ai/assistant-message',
                title: '`assistantMessage`',
                description:
                    "Turn a question and the files attached to it into the person's message, or a streamed answer into the messages it amounts to, as the Messages API holds them.",
                where: 'anywhere',
                tagline: 'A question and its files as one message.',
            },
            {
                route: '/ai/attachable',
                title: '`ATTACHABLE`',
                description:
                    'Take every file a model reads in a file picker of your own, or widen what the composer takes.',
                where: 'anywhere',
                tagline: 'Every file a model reads.',
            },
            {
                route: '/ai/agent',
                title: '`agent`',
                description:
                    "Run the conversation on the Claude API, on the visitor's own Claude Code, Codex or Antigravity through the bridge, or on the Mac's own model.",
                where: 'server',
                tagline: 'Which model answers, and where it runs.',
            },
            {
                route: '/ai/pairing',
                title: '`pairing`',
                description:
                    "Pair this browser with the visitor's own agent with a click, and follow the pairing's status.",
                where: 'browser',
                tagline: 'This browser paired with an agent.',
            },
            {
                route: '/app/on-agent-arguments',
                title: '`onAgentArguments`',
                description:
                    "Set, per person, the agent arguments a pairing's command and install carry after `--`.",
                where: 'serverHook',
                tagline: 'The agent arguments a pairing carries.',
            },
        ],
    },
    {
        group: 'The app process',
        section: 'App',
        description:
            'The app as a process: its typed settings, the work around its start and stop, and the Bun server it listens with.',
        form: 'reference',
        pages: [
            {
                route: '/ambients/config',
                title: '`config`',
                description:
                    'Read typed settings, defaulted by `onConfig` and overridden by the environment, validated once at start.',
                where: 'server',
                tagline: 'Typed settings, overridden by the environment.',
            },
            {
                route: '/app/on-config',
                title: '`onConfig`',
                description:
                    'Give config settings defaults a deployment overrides, and check the whole document with a schema before the app starts.',
                where: 'serverHook',
                tagline: 'Config defaults, checked before start.',
            },
            {
                route: '/app/on-start',
                title: '`onStart`',
                description:
                    "Run work around the app's boot, such as connecting a pool or migrating, before the first request is answered.",
                where: 'serverHook',
                tagline: 'Work done before the first request.',
            },
            {
                route: '/app/on-stop',
                title: '`onStop`',
                description:
                    'Close what the app opened once in-flight requests drain, on a signal, a quit or `App.stop`.',
                where: 'serverHook',
                tagline: 'Close what was opened, once requests drain.',
            },
            {
                route: '/ambients/server',
                title: '`server`',
                description:
                    'Reach the listening Bun server for what abide does not carry, such as requests in flight.',
                where: 'server',
                tagline: 'The listening Bun server itself.',
            },
            {
                route: '/ambients/is-server',
                title: '`isServer`',
                description:
                    "Tell whether code is running in a server's request or render or in the browser, to guard browser-only APIs.",
                where: 'anywhere',
                tagline: 'Running on the server, or in the browser?',
            },
            {
                route: '/ambients/build',
                title: '`build`',
                description:
                    'Tell which build the running code was made for, the Mac app or the website, to branch code both builds share.',
                where: 'anywhere',
                tagline: 'Made for the native app, or the web?',
            },
            {
                route: '/ambients/is-dev',
                title: '`isDev`',
                description:
                    "Tell whether the running code is `abide dev`'s rather than a built app's, to show what only a developer needs.",
                where: 'anywhere',
                tagline: 'Running under abide dev?',
            },
        ],
    },
    {
        group: 'Operating',
        section: 'App',
        description:
            'Logs, traces, problem reports and health checks for an app that is running, and the hooks that hear its errors and refusals.',
        form: 'exchange',
        pages: [
            {
                route: '/operating/log',
                title: '`log`',
                description:
                    'Write leveled lines under a named namespace, turned on with `DEBUG` on the server and in the browser.',
                where: 'anywhere',
                tagline: 'Leveled lines under a namespace.',
            },
            {
                route: '/operating/trace',
                title: '`trace`',
                description:
                    'Follow one request through every handler, log line and outbound call with one trace id, and time its spans.',
                where: 'server',
                tagline: 'One request followed by one id.',
            },
            {
                route: '/operating/report',
                title: '`report`',
                description:
                    "Start a problem report from a failed call's trace, let the person read every word, and send it to `onReport`.",
                where: 'anywhere',
                tagline: 'A problem report a person reads and sends.',
            },
            {
                route: '/app/on-report',
                title: '`onReport`',
                description:
                    'Send each problem report a person files to your tracker, refusing the send when the tracker fails.',
                where: 'serverHook',
                tagline: "Where a person's problem reports go.",
            },
            {
                route: '/operating/health',
                title: '`health`',
                description:
                    "Read the app's health report, the same one a load balancer polls, with your own fields beside the baseline.",
                where: 'anywhere',
                tagline: 'The report a load balancer polls.',
            },
            {
                route: '/app/on-health',
                title: '`onHealth`',
                description:
                    "Add the app's own fields, such as a database's state, to the health check at `/__abide/health`.",
                where: 'serverHook',
                tagline: "The app's own fields in its health check.",
            },
            {
                route: '/app/allow-snapshot',
                title: '`allowSnapshot`',
                description:
                    "Say who may take a copy of the app's data folder, which a developer pulls into the copy of the app they run.",
                where: 'serverHook',
                tagline: "Who may copy the app's data.",
            },
            {
                route: '/app/allow-release',
                title: '`allowRelease`',
                description:
                    "Say who may send the native app's updates to the web build, which keeps them for every installed copy.",
                where: 'serverHook',
                tagline: "Who may publish the native app's updates.",
            },
            {
                route: '/app/allow-install',
                title: '`allowInstall`',
                description:
                    'Say who may install the native app from the web build and update it from there, by their login or a pass in the link.',
                where: 'serverHook',
                tagline: 'Who may install and update the native app.',
            },
            {
                route: '/app/allow-update',
                title: '`allowUpdate`',
                description:
                    'Let a server on your own network, in a container or on a Mac with no window, offer its update on the page and restart into it.',
                where: 'serverHook',
                tagline: 'Who may update a server from its page.',
            },
            {
                route: '/app/on-error',
                title: '`onError`',
                description:
                    'Send an unexpected error to a tracker, on the server under a route or in the browser under a component.',
                where: 'hook',
                tagline: 'Send an unexpected error to a tracker.',
            },
            {
                route: '/app/on-refusal',
                title: '`onRefusal`',
                description:
                    "Hear every refusal a browser call gets while a component stands, with the call's method, URL and trace.",
                where: 'browser',
                tagline: 'Hear every refusal a browser call gets.',
            },
        ],
    },
    {
        group: 'Guides',
        section: 'App',
        description:
            "How an app's files, its surfaces, its assistant and its process fit together, each walked through on the docs app's own.",
        form: 'reference',
        pages: [
            {
                route: '/pages',
                title: 'Organizing a site by its files',
                nav: 'Organizing a site',
                description:
                    "Lay out an app's directories so its pages, layouts, handlers and private code each land where a reader of the tree expects them.",
                tagline: 'Where each file of an app goes.',
                where: 'component',
                guide: true,
            },
            {
                route: '/handlers',
                title: 'One app, every surface',
                nav: 'App surfaces',
                description:
                    'Run one abide app as a website, an HTTP API, an MCP server, a command-line program and a desktop app, with no code of its own for any of them.',
                where: 'server',
                tagline:
                    'A website, an API, an MCP server, a CLI and a desktop app.',
                guide: true,
            },
            {
                route: '/ai',
                title: 'Putting an assistant in the app',
                nav: 'Assistant setup',
                description:
                    "Put a model behind the app's handlers as tools, choose what runs it, pair it with a person's own agent and keep its transcript.",
                where: 'server',
                tagline: 'A model with your handlers as its tools.',
                guide: true,
            },
            {
                route: '/app/lifecycle',
                title: 'An app from start to stop',
                nav: 'App lifecycle',
                description:
                    'Follow an app from the process starting, through a request it answers, refuses or fails, to the process stopping, and see which hook runs at each point.',
                where: 'server',
                tagline: 'Which hook runs, from start to stop.',
                guide: true,
            },
            {
                route: '/native-app',
                title: 'Shipping the native app',
                nav: 'Native builds',
                description:
                    'Build the Mac app beside the website from one source: its own pages, Swift, keys and entitlements, its login to and calls into the web build, its published updates, and the website on Vision Pro.',
                where: 'server',
                tagline: 'Swift, entitlements and a signed app.',
                guide: true,
            },
            {
                route: '/rust',
                title: 'Calling Rust from the server',
                nav: 'Rust code',
                description:
                    "Call a Rust crate's public functions from a handler, typed, run off the JavaScript thread and carried inside every executable the app builds.",
                where: 'server',
                tagline: 'Rust functions, imported by file.',
                guide: true,
            },
        ],
    },
    {
        group: 'Reactives',
        section: 'Reactives',
        description:
            'Values that update whatever reads them, the probes that ask about them, the triggers that load them again, and the refusals they fail with.',
        form: 'authoring',
        pages: [
            {
                route: '/reactivity',
                title: 'Reactives',
                description:
                    'A reactive wraps a value that changes — held, derived, loaded or streamed — and carries its own loading and its own failure.',
                where: 'anywhere',
                guide: true,
            },
            {
                route: '/reactive/reactive',
                title: '`reactive`',
                description:
                    'Hold a value the page owns, or derive, load or stream one from a body that runs again when what it read changes, and in a `.abide` file read and write it as a plain variable.',
                tagline: 'A value held, derived, loaded or streamed.',
                where: 'anywhere',
                subgroup: 'Values',
            },
            {
                route: '/reactive/watch',
                title: '`watch`',
                description:
                    'Run a side effect each time the values it reads change, and stop it with the disposer it returns.',
                tagline: 'A side effect run as its values change.',
                where: 'anywhere',
                subgroup: 'Values',
            },
            {
                route: '/reactive/is-reactive',
                title: '`isReactive`',
                description:
                    'Check whether a value is a `Reactive`, ahead of any thenable check, since a `Reactive` is thenable.',
                tagline: 'Tell a reactive value from a plain one.',
                where: 'anywhere',
                subgroup: 'Values',
            },
            {
                route: '/reactive/tracking',
                title: 'Tracking',
                subgroup: 'Values',
                description:
                    'Which reads subscribe, which do not, and how to read a value without following it.',
                tagline: 'Which reads follow a value, and which do not.',
                where: 'topic',
            },
            {
                route: '/reactive/busy',
                title: '`busy`',
                description:
                    'Ask whether a value, or any value carrying a tag, has work in flight, or a call is being sent.',
                tagline: 'Is anything in flight?',
                where: 'anywhere',
                subgroup: 'Probes',
            },
            {
                route: '/reactive/ready',
                title: '`ready`',
                description:
                    'Ask whether every entry in a selection has a value to serve, to show a view only once it is whole.',
                tagline: 'Has every value something to serve?',
                where: 'anywhere',
                subgroup: 'Probes',
            },
            {
                route: '/reactive/synced',
                title: '`synced`',
                description:
                    'Ask whether every entry in a selection still holds what its producer made, rather than a write made here.',
                tagline: 'Does it still hold what its producer made?',
                where: 'anywhere',
                subgroup: 'Probes',
            },
            {
                route: '/reactive/stale',
                title: '`stale`',
                description:
                    'Ask whether an invalidate has marked a value, or any value carrying a tag, so its next read loads again.',
                tagline: 'Is what is on screen out of date?',
                where: 'anywhere',
                subgroup: 'Probes',
            },
            {
                route: '/reactive/refresh',
                title: '`refresh`',
                description:
                    "Reload a value, a handler's entries or everything carrying a tag, keeping what is held on screen meanwhile.",
                tagline: 'Reload now, keeping what is shown.',
                where: 'anywhere',
                subgroup: 'Triggers',
            },
            {
                route: '/reactive/invalidate',
                title: '`invalidate`',
                description:
                    'Mark a selection stale so its next read loads again, without starting a load now.',
                tagline: 'Stale now, reloaded on the next read.',
                where: 'anywhere',
                subgroup: 'Triggers',
            },
            {
                route: '/helpers/refuse',
                title: '`refuse`',
                description:
                    'Declare a named refusal with typed data, return it from any body, a memo, a pipe step or a handler, and match it by name where it lands.',
                tagline: 'A named refusal with typed data.',
                where: 'anywhere',
                subgroup: 'Refusals',
            },
            {
                route: '/helpers/is-failed',
                title: '`isFailed`',
                description:
                    'Tell a refusal from any other value or thrown error, including one read back from JSON.',
                tagline: 'Tell a refusal from anything else.',
                where: 'anywhere',
                subgroup: 'Refusals',
            },
        ],
    },
    {
        group: 'Guides',
        section: 'Reactives',
        description:
            'How reactive values fit together, with the work a change does counted.',
        form: 'reference',
        pages: [
            {
                route: '/reactive',
                title: 'What a change runs',
                description:
                    'Count the bindings a change to a reactive value runs: those reading it, and none where a derived value comes out the same.',
                tagline: 'The work one change does, counted.',
                where: 'anywhere',
                guide: true,
            },
        ],
    },
    {
        group: '`.abide` files',
        section: '.abide files',
        description:
            'A component in one file — its script, its style and its markup — shown in a browser and in a native app.',
        form: 'authoring',
        pages: [
            {
                route: '/abide-files',
                title: '`.abide` files',
                description:
                    'A component in one file — its script, its style and its markup — shown in a browser and in a native app.',
                where: 'component',
                guide: true,
            },
            {
                route: '/abide-files/expressions',
                title: 'Expressions and attributes',
                nav: 'Expressions',
                description:
                    'Put live values into text, attributes, classes and styles, listen for events, and reach an element.',
                registry: 'Expressions',
                tagline: 'Live values in text and attributes.',
                where: 'component',
                subgroup: 'Markup',
            },
            {
                route: '/abide-files/binding',
                title: 'Two-way binding with `bind:`',
                nav: 'Two-way binding',
                description:
                    'Keep a form field and a value in step both ways: text, numbers, boxes, choices, files and open details.',
                registry: 'Two-way binding',
                tagline: 'A field and a value, kept in step.',
                where: 'component',
                subgroup: 'Markup',
            },
            {
                route: '/abide-files/control-flow',
                title: '`{#if}`, `{#for}` and `{#try}`',
                nav: 'Control flow',
                description:
                    'Show markup on a condition, repeat it over a keyed list, and hold a placeholder or fallback while a region loads or fails.',
                registry: 'Control flow',
                tagline: 'Branch, repeat, wait and recover in markup.',
                where: 'component',
                subgroup: 'Markup',
            },
            {
                route: '/abide-files/raw',
                title: '`raw`',
                description:
                    'Render a string you trust as markup rather than escaped text, such as the HTML `markdown` hands back.',
                tagline: 'A string you trust, rendered as markup.',
                where: 'component',
                subgroup: 'Markup',
            },
            {
                route: '/abide-files/components',
                title: 'Components and slots',
                description:
                    'Use a component as a tag, pass markup into its slot, and declare small components inline in a file.',
                tagline: 'A component as a tag, markup in its slot.',
                where: 'component',
                subgroup: 'Components',
            },
            {
                route: '/abide-files/props',
                title: '`props`',
                description:
                    'Take typed, live props from the markup using a component, with defaults, bound writes and element attributes passed through.',
                tagline: 'Typed, live values from the markup outside.',
                where: 'component',
                subgroup: 'Components',
            },
            {
                route: '/abide-files/blocks',
                title: '`<script>` and `<style>` blocks',
                nav: 'Script and style',
                description:
                    'Split a component into per-instance setup, module scope, server-only code and scoped styles.',
                registry: 'Script and style blocks',
                tagline: 'Setup, module, server and scoped style.',
                where: 'component',
                subgroup: 'Components',
            },
            {
                route: '/abide-files/head',
                title: '`<head>`, `<window>` and `<document>`',
                nav: 'Head and window',
                description:
                    "Add to the document's head from any page or component, and listen on the window or the document while it is shown.",
                registry: 'Head, window and document',
                tagline: 'The head, the window and the document.',
                where: 'component',
                subgroup: 'Components',
            },
        ],
    },
    {
        group: 'Handlers',
        section: 'RPCs',
        description:
            "An `rpc` is a server function every surface calls — a page, an OpenAPI client, an MCP tool and the CLI — with no API layer between them and its type the same on both sides; `render` turns a component into a document's bytes.",
        form: 'exchange',
        pages: [
            {
                route: '/server',
                title: 'RPCs',
                description:
                    'An `rpc` is a server function every surface calls, with no API layer between them: the handler, the request it reads, who is calling, and the guards around it.',
                where: 'server',
                guide: true,
            },
            {
                route: '/handlers/rpc',
                title: '`rpc`',
                description:
                    'Give a function or a value an address, call it from a page as a plain function, and answer the verbs it does: a read to follow, a write, or a value to change.',
                where: 'rpc',
                tagline: 'A function or a value, given an address.',
            },
            {
                route: '/handlers/headers',
                title: 'Headers abide generates',
                nav: 'Headers',
                description:
                    'See the headers every answer carries without you writing them, and replace a default from a handler.',
                where: 'topic',
                tagline: 'Headers every answer carries, and their defaults.',
            },
            {
                route: '/pages/render',
                title: '`render`',
                description:
                    "Render a component bound to its props into a document's bytes on the server, for a handler, an email or a file.",
                tagline: "A component as a document's bytes.",
                where: 'server',
            },
        ],
    },
    {
        group: 'Calling a handler',
        section: 'RPCs',
        description:
            'The app reached outside a browser tab: its handlers as OpenAPI operations, MCP tools and CLI commands, each derived from the same file, and its pages as a native app.',
        form: 'exchange',
        pages: [
            {
                route: '/handlers/openapi',
                title: 'OpenAPI',
                description:
                    'Read the OpenAPI 3.2 document abide writes from your handlers, served or printed beside the code.',
                where: 'topic',
                tagline: 'An OpenAPI document written from your handlers.',
            },
            {
                route: '/handlers/mcp',
                title: 'MCP',
                description:
                    'Offer your handlers as the tools of an MCP server a model calls as the person asking.',
                where: 'topic',
                tagline: "Your handlers as a model's tools.",
            },
            {
                route: '/cli/call',
                title: '`abide call`',
                description:
                    'Call a handler from a terminal, a script or a CI job — through `abide` or the compiled app itself — follow a value as it changes, or open a shell on the running app.',
                where: 'terminal',
                tagline: "A handler's answer, printed in a terminal.",
            },
        ],
    },
    {
        group: 'Request',
        section: 'RPCs',
        description:
            'What is true of the request being answered — what it asked, what will be answered, its cookies, and the signal that says stop — read without passing it in.',
        form: 'exchange',
        pages: [
            {
                route: '/ambients/request',
                title: '`request`',
                description:
                    "Read the request being answered, its headers, signal and caller's address, from anywhere in the code answering it.",
                where: 'server',
                tagline: 'The request being answered, from anywhere.',
            },
            {
                route: '/ambients/response',
                title: '`response`',
                description:
                    'Set the status and headers of the answer, or fix it as a page, JSON, a redirect, or a stream.',
                where: 'server',
                tagline: 'The status and headers of the answer.',
            },
            {
                route: '/ambients/cookies',
                title: '`cookies`',
                description:
                    'Read and write cookies on both sides, so the server paints what the browser chose.',
                where: 'anywhere',
                tagline: 'Cookies read and written on both sides.',
            },
            {
                route: '/ambients/abort-signal',
                title: '`abortSignal`',
                description:
                    "Read the signal that says stop, so a memo's superseded run, a caller who hung up or a stopping app ends its fetch early.",
                where: 'anywhere',
                tagline: 'The signal that says stop.',
            },
        ],
    },
    {
        group: 'Principal',
        section: 'RPCs',
        description:
            'The person behind a call: who they are, how a signed-in cookie becomes them, the identity a sign-on proxy names, and the rungs that admit only some.',
        form: 'exchange',
        pages: [
            {
                route: '/ambients/principal',
                title: '`principal`',
                description:
                    'Sign a caller in and out, read who they are, and decide in a handler what they see.',
                where: 'anywhere',
                tagline: 'Who is calling, signed in and out.',
            },
            {
                route: '/app/on-principal',
                title: '`onPrincipal`',
                description:
                    'Turn the claims in a signed-in cookie into the member a page and a handler read.',
                where: 'serverHook',
                tagline: 'Claims in a cookie, turned into a member.',
            },
            {
                route: '/ambients/login',
                title: '`login`',
                description:
                    'Sign people in with an account they hold at Google, Apple, GitHub or any other OpenID Connect or OAuth service.',
                where: 'server',
                tagline: 'Sign in with another service.',
            },
            {
                route: '/ambients/passkey',
                title: '`passkey`',
                description:
                    'Sign people in with a passkey their device or password manager holds, with no password to keep.',
                where: 'anywhere',
                tagline: 'Sign in with a key a device holds.',
            },
            {
                route: '/middleware/trusted-identity',
                title: '`trustedIdentity`',
                description:
                    'Sign in the caller a single sign-on proxy in front of the app names in a header, believed from that proxy alone.',
                where: 'server',
                tagline: 'The caller a sign-on proxy names.',
            },
            {
                route: '/middleware/signed-in',
                title: '`signedIn`',
                description:
                    'Refuse a handler to anyone not signed in, answering `SignedOut` at 401 before the body runs.',
                where: 'server',
                tagline: 'Refuse anyone not signed in.',
            },
            {
                route: '/middleware/authorize',
                title: '`authorize`',
                description:
                    'Admit only signed-in callers whose claims hold the ones you name, or that a test of the principal passes, refusing the rest `Forbidden` at 403.',
                where: 'server',
                tagline: 'Admit only callers whose claims hold.',
            },
        ],
    },
    {
        group: 'Guards',
        section: 'RPCs',
        description:
            'Rungs run around the requests a route answers, and the guards abide ships for writes and for what a page may load.',
        form: 'exchange',
        pages: [
            {
                route: '/middleware/middleware',
                title: '`middleware`',
                description:
                    'Run code around every request under a route, to guard a section, gate pages or answer before routing.',
                where: 'serverHook',
                tagline: 'Code run around every request under a route.',
            },
            {
                route: '/middleware/read-only',
                title: '`readOnly`',
                description:
                    'Refuse every write below a route or to a handler, keeping open the handlers you allow.',
                where: 'server',
                tagline: 'Refuse every write below a route.',
            },
            {
                route: '/middleware/csp',
                title: '`csp`',
                description:
                    "Admit only the app's own scripts and styles with a content security policy, and read the nonce for an inline script.",
                where: 'anywhere',
                tagline: "Only the app's own scripts and styles run.",
            },
        ],
    },
    {
        group: 'Guides',
        section: 'RPCs',
        description:
            'How handlers and the rungs around them fit together to guard an app.',
        form: 'reference',
        pages: [
            {
                route: '/middleware',
                title: 'Guarding a section of the app',
                nav: 'Guarding the app',
                description:
                    'Stack rungs around a directory, a handler or the whole app, in the order they run, so one rule guards every page and every surface below it.',
                where: 'server',
                tagline: 'Rungs that guard every page below them.',
                guide: true,
            },
            {
                route: '/middleware/sharing',
                title: "Sharing one person's things with another",
                nav: 'Sharing',
                description:
                    'Give each signed-in person things of their own, guard every handler by the one its call names, and share or stop sharing it with one row.',
                where: 'server',
                tagline: 'Things of their own, and who else may open them.',
                guide: true,
            },
        ],
    },
    {
        group: 'Storage',
        section: 'Data',
        description:
            "Where a value is kept past the process: a store, the app's SQLite database, and its tables as streams of changes.",
        form: 'reference',
        pages: [
            {
                route: '/data',
                title: 'Data',
                description:
                    'Where values are stored and how they move: tables and stores keep them, and `memo` holds, `job` schedules, `ledger` keeps track and `pipe` connects them.',
                where: 'anywhere',
                guide: true,
            },
            {
                route: '/data/store',
                title: '`store`',
                description:
                    'Keep a reactive value somewhere that outlives the process: Web Storage, a cookie, IndexedDB, SQLite, Redis, or your own.',
                where: 'anywhere',
                tagline: 'A value kept past the process.',
            },
            {
                route: '/data/database',
                title: '`database`',
                description:
                    "Open the app's SQLite file where the deployment keeps its data, and run each migration once, in order.",
                where: 'server',
                tagline: "The app's SQLite file, migrated once.",
            },
            {
                route: '/data/table',
                title: '`table`',
                description:
                    'Read every change committed to a SQLite table as a stream, keep its rpc current, and upsert rows in batches.',
                where: 'server',
                tagline: "A table's rows, and each change as a stream.",
            },
        ],
    },
    {
        group: 'Orchestration',
        section: 'Data',
        description:
            'Values kept per set of args, entries appended and read back in order, and work run a few items at a time or on a schedule.',
        form: 'authoring',
        pages: [
            {
                route: '/orchestration/memo',
                title: '`memo`',
                description:
                    'Keep one value per set of args, computed when that set is first reached.',
                where: 'anywhere',
                tagline: 'One value kept per set of args.',
            },
            {
                route: '/orchestration/pipe',
                title: '`pipe`',
                description:
                    'Run each item through steps in order and at once, a few at a time, retried, timed out and paused, as a function or a stream.',
                where: 'anywhere',
                tagline: 'Items through steps, a few at a time.',
            },
            {
                route: '/orchestration/ledger',
                title: '`ledger`',
                description:
                    'Append events that are never coalesced, and read them in order from a position or a named cursor that resumes.',
                where: 'anywhere',
                tagline: 'Entries appended, read back in order.',
            },
            {
                route: '/orchestration/job',
                title: '`job`',
                description:
                    'Run work on the server on a schedule, one run at a time, with a status every page can read.',
                where: 'server',
                tagline: 'Work the server runs on a schedule.',
            },
            {
                route: '/orchestration/worker-files',
                title: 'Worker files',
                description:
                    'Run heavy work in a thread of its own by naming its file `<name>.worker.ts`, and call its exports as async functions on the server, in the browser and in a compiled executable.',
                where: 'worker',
                tagline: 'Heavy work in a thread of its own.',
            },
        ],
    },
    {
        group: 'Other services',
        section: 'Data',
        description:
            'Other hosts: whether one answers, and what it answers read as its content type says.',
        form: 'reference',
        pages: [
            {
                route: '/data/fetch-and-handle',
                title: '`fetchAndHandle`',
                description:
                    'Fetch a URL once, read its body as its type says, and catch the FetchFailed it is refused with; a pipe asks again.',
                where: 'anywhere',
                tagline: "A URL's body, read as its type says.",
            },
            {
                route: '/ambients/reachable',
                title: '`reachable`',
                description:
                    'Ask whether another host answers, so a handler can refuse at once while it is down.',
                where: 'server',
                tagline: 'Does another host answer?',
            },
        ],
    },
    {
        group: 'Offline',
        section: 'Data',
        description:
            'Whether the browser has a network, and the writes made while it had none, sent in order once it does.',
        form: 'reference',
        pages: [
            {
                route: '/browser/online',
                title: '`online`',
                description:
                    'Tell the reader the browser has lost its network, and catch up when it returns.',
                tagline: 'Whether the browser has a network.',
                where: 'browser',
            },
            {
                route: '/browser/outbox',
                title: '`outbox`',
                description:
                    'Queue writes made offline, send them in order once the server answers, and retry or drop the refused ones.',
                tagline: 'Writes made offline, sent in order later.',
                where: 'browser',
            },
        ],
    },
    {
        group: 'Guides',
        section: 'Data',
        description:
            'How storage and orchestration fit together to keep records and work on them.',
        form: 'reference',
        pages: [
            {
                route: '/data/records',
                title: 'Keeping records',
                nav: 'Records and I/O',
                description:
                    'Keep records in a database behind a handler, work on them on a schedule, and read other services, with each step shown on data the page keeps.',
                where: 'server',
                tagline: 'Records in a database, behind a handler.',
                guide: true,
            },
        ],
    },
    {
        group: 'Behaviors',
        section: 'Behaviors',
        description:
            'Dialogs, pickers, tables and charts as parts a component spreads onto markup of its own, with the keyboard, the ARIA and the state handled and the look left to the app.',
        form: 'anatomy',
        pages: [
            {
                route: '/behaviors',
                title: 'Behaviors',
                description:
                    'Dialogs, menus, toasts, and more, spread on your markup and styled your way.',
                where: 'component',
                guide: true,
            },
            {
                route: '/behaviors/dialog',
                title: '`dialog`',
                description:
                    'Spread a native modal onto a `<dialog>`, opened and closed by a value you hold.',
                tagline: 'A modal opened by a value you hold.',
                where: 'component',
                subgroup: 'Overlays',
            },
            {
                route: '/behaviors/tooltip',
                title: '`tooltip`',
                description:
                    'Show a text hint for the element it is bound to, on hover and on focus, placed where it fits.',
                tagline: 'A hint on hover and focus, placed to fit.',
                where: 'component',
                subgroup: 'Overlays',
            },
            {
                route: '/behaviors/menu',
                title: '`menu`',
                description:
                    'Open a list of actions from a button, walked by the arrow keys and closed by a pick.',
                tagline: 'A list of actions opened from a button.',
                where: 'component',
                subgroup: 'Overlays',
            },
            {
                route: '/behaviors/popover',
                title: '`popover`',
                description:
                    'Open a panel in the top layer against the button or field it belongs to, and keep it there as the page moves.',
                tagline: 'A panel anchored to its trigger.',
                where: 'component',
                subgroup: 'Overlays',
            },
            {
                route: '/behaviors/prompts',
                title: '`prompts`',
                description:
                    'Ask a yes-or-no question, show a message or ask for a line of text, and await the answer.',
                tagline: 'Confirm, alert or ask for text, and await it.',
                where: 'component',
                subgroup: 'Feedback',
            },
            {
                route: '/behaviors/notices',
                title: '`notices`',
                description:
                    'Build a list of notices: a banner seeded on the server, its dismissals remembered for as long as you say.',
                tagline: 'Banners dismissed for as long as you say.',
                where: 'component',
                subgroup: 'Feedback',
            },
            {
                route: '/behaviors/toasts',
                title: '`toasts`',
                description:
                    'Show a notice that takes itself down, offer one action on it, or dismiss it by its id.',
                tagline: 'Notices that take themselves down.',
                where: 'component',
                subgroup: 'Feedback',
            },
            {
                route: '/behaviors/announce',
                title: '`announce`',
                description:
                    'Tell a screen reader what changed where nothing on screen says it, politely or interrupting.',
                tagline: 'Tell a screen reader what changed.',
                where: 'component',
                subgroup: 'Feedback',
            },
            {
                route: '/behaviors/form',
                title: '`form`',
                description:
                    'Check a form against the handler it submits to before calling it, show what is wrong beside each field, and mark what an edit changed.',
                tagline: 'Checked against its handler before it submits.',
                where: 'component',
                subgroup: 'Inputs',
            },
            {
                route: '/behaviors/dropzone',
                title: '`dropzone`',
                description:
                    'Take the files dropped on an element, or pasted into it, filtered by type, and highlight the target while files hover.',
                tagline: 'Files dropped or pasted, filtered by type.',
                where: 'component',
                subgroup: 'Inputs',
            },
            {
                route: '/behaviors/inline-edit',
                title: '`inlineEdit`',
                description:
                    'Edit a value where it stands: text that a press turns into a field, saved on Enter and undone by Escape.',
                tagline: 'Text that turns into a field where it stands.',
                where: 'component',
                subgroup: 'Inputs',
            },
            {
                route: '/behaviors/spinbutton',
                title: '`spinbutton`',
                description:
                    'Step a number up and down from a field and two buttons, kept to its bounds and its step.',
                tagline: 'A number stepped within its bounds.',
                where: 'component',
                subgroup: 'Inputs',
            },
            {
                route: '/behaviors/combobox',
                title: '`combobox`',
                description:
                    'Spread a field that lists what matches onto markup, each option and chip written by you.',
                tagline: 'A field listing what matches.',
                where: 'component',
                subgroup: 'Inputs',
            },
            {
                route: '/behaviors/select',
                title: '`select`',
                description:
                    'Spread a field that picks one or many from a list, never typed in, onto markup.',
                tagline: 'Pick one or many from a list, never typed.',
                where: 'component',
                subgroup: 'Inputs',
            },
            {
                route: '/behaviors/toggle',
                title: '`toggle`',
                description:
                    'Spread a button that stays pressed, or an on/off switch, onto a button.',
                tagline: 'A button that stays pressed, or a switch.',
                where: 'component',
                subgroup: 'Inputs',
            },
            {
                route: '/behaviors/toggle-group',
                title: '`toggleGroup`',
                description:
                    'Pick one key from a segmented control, or many from a row of chips, spread onto buttons.',
                tagline: 'Pick one or many from a row of buttons.',
                where: 'component',
                subgroup: 'Inputs',
            },
            {
                route: '/behaviors/playback',
                title: '`playback`',
                description:
                    'Replay anything over time from a play button, a scrubber and speeds, driven by one clock.',
                tagline: 'Play, scrub and speed over one clock.',
                where: 'component',
                subgroup: 'Inputs',
            },
            {
                route: '/behaviors/slider',
                title: '`slider`',
                description:
                    'Spread a slider onto markup, picking one value or a range between two thumbs.',
                tagline: 'One value, or a range between two thumbs.',
                where: 'component',
                subgroup: 'Inputs',
            },
            {
                route: '/behaviors/listbox',
                title: '`listbox`',
                description:
                    'Put arrow-key, Home, End, Enter and Escape handling on a list of options you render yourself.',
                tagline: 'Options picked by the keys.',
                where: 'component',
                subgroup: 'Inputs',
            },
            {
                route: '/behaviors/calendar',
                title: '`calendar`',
                description:
                    'Spread months of days onto grids, a day or a range picked by click or by the arrow keys.',
                tagline: 'A day or a range picked from months.',
                where: 'component',
                subgroup: 'Inputs',
            },
            {
                route: '/behaviors/sortable-list',
                title: '`sortableList`',
                description:
                    'Put a list in order by dragging a handle or with the keys, each move read out to a screen reader.',
                tagline: 'Put a list in order by drag or by key.',
                where: 'component',
                subgroup: 'Data',
            },
            {
                route: '/behaviors/tree',
                title: '`tree`',
                description:
                    'Show nested records as a tree that the arrow keys open, close and move through.',
                tagline: 'Nested records the arrow keys walk.',
                where: 'component',
                subgroup: 'Data',
            },
            {
                route: '/behaviors/json-inspector',
                title: '`jsonInspector`',
                description:
                    'Search a JSON value and open it row by row in a tree, each row told apart by its pointer.',
                tagline: 'A JSON value opened row by row.',
                where: 'component',
                subgroup: 'Data',
            },
            {
                route: '/behaviors/highlight',
                title: '`highlight`',
                description:
                    'Mark where a search is in a text, as runs you render, each match carrying a part to style.',
                tagline: 'Where a search is in a text.',
                where: 'anywhere',
                subgroup: 'Data',
            },
            {
                route: '/behaviors/sortable-table',
                title: '`sortableTable`',
                description:
                    'Spread a sortable table onto markup, writing every cell, with rows picked by checkbox.',
                tagline: 'Sort columns and pick rows.',
                where: 'component',
                subgroup: 'Data',
            },
            {
                route: '/behaviors/virtual-list',
                title: '`virtualList`',
                description:
                    'Render only the items of a long list or grid that are in view, measured from your own markup, with a jump to each section.',
                tagline: 'Only the rows in view are rendered.',
                where: 'component',
                subgroup: 'Data',
            },
            {
                route: '/behaviors/time',
                title: '`time`',
                description:
                    'Spread a time kept current onto a `<time>`, one per row of a list.',
                tagline: 'A time kept current as it passes.',
                where: 'component',
                subgroup: 'Data',
            },
            {
                route: '/behaviors/tabs',
                title: '`tabs`',
                description:
                    'Switch between views from a row of tabs that the arrow keys move along.',
                tagline: 'Switch views from a row of tabs.',
                where: 'component',
                subgroup: 'Disclosure',
            },
            {
                route: '/behaviors/disclosure',
                title: '`disclosure`',
                description:
                    'Show and hide a region from a button, the region still found by find in page.',
                tagline: 'Show and hide a region from a button.',
                where: 'component',
                subgroup: 'Disclosure',
            },
            {
                route: '/behaviors/accordion',
                title: '`accordion`',
                description:
                    'Stack sections that open one at a time, or several at once, each a disclosure.',
                tagline: 'Sections that open one at a time.',
                where: 'component',
                subgroup: 'Disclosure',
            },
            {
                route: '/behaviors/clamp',
                title: '`clamp`',
                description:
                    'Cut text to a few lines, and show the rest from a button only where there is more.',
                tagline: 'Text cut to a few lines, the rest a press away.',
                where: 'component',
                subgroup: 'Disclosure',
            },
            {
                route: '/behaviors/spoiler',
                title: '`spoiler`',
                description:
                    'Cover content with a button in its place, hidden from find in page and screen readers until pressed.',
                tagline: 'Content covered until pressed.',
                where: 'component',
                subgroup: 'Disclosure',
            },
            {
                route: '/behaviors/pagination',
                title: '`pagination`',
                description:
                    'Page through a long list with numbered links or buttons, the far pages folded into gaps.',
                tagline: 'Numbered pages, the far ones folded.',
                where: 'component',
                subgroup: 'Navigation',
            },
            {
                route: '/behaviors/breadcrumbs',
                title: '`breadcrumbs`',
                description:
                    'Show where a page stands as a trail of links, the middle folded into a menu when it runs long.',
                tagline: 'A trail of links to where a page stands.',
                where: 'component',
                subgroup: 'Navigation',
            },
            {
                route: '/behaviors/scroll-spy',
                title: '`scrollSpy`',
                description:
                    'Mark the section of a long page scrolled to in a nav of links, each landing its section below any sticky header.',
                tagline: 'A nav marking the section in view.',
                where: 'component',
                subgroup: 'Navigation',
            },
            {
                route: '/behaviors/wizard',
                title: '`wizard`',
                description:
                    'Take a task in steps, going on only once each is done, with a meter of how far it has come.',
                tagline: 'A task in steps, with how far it has come.',
                where: 'component',
                subgroup: 'Navigation',
            },
            {
                route: '/behaviors/resizable',
                title: '`resizable`',
                description:
                    'Size a panel by dragging its edge or with the arrow keys, kept within the room its parent leaves.',
                tagline: 'A panel sized by dragging its edge.',
                where: 'component',
                subgroup: 'Layout',
            },
            {
                route: '/behaviors/floating',
                title: '`floating`',
                description:
                    'Float a panel over the page that the reader drags anywhere in the window and sizes from any side or corner.',
                tagline: 'A panel moved and sized over the page.',
                where: 'component',
                subgroup: 'Layout',
            },
            {
                route: '/behaviors/pan-zoom',
                title: '`panZoom`',
                description:
                    'Move and magnify a map, a plan or a drawing with the wheel, a drag, a pinch or the keys.',
                tagline: 'Move and magnify a drawing.',
                where: 'component',
                subgroup: 'Layout',
            },
            {
                route: '/behaviors/toolbar',
                title: '`toolbar`',
                description:
                    'Gather controls, or the menus of a menubar, behind one tab stop the arrow keys move along.',
                tagline: 'Controls behind one tab stop.',
                where: 'component',
                subgroup: 'Layout',
            },
            {
                route: '/behaviors/outlet',
                title: '`outlet`',
                description:
                    "Leave a named place in a layout, a toolbar or a side panel, and fill it with the page's own markup from below.",
                tagline: 'A place in a layout a page fills.',
                where: 'component',
                subgroup: 'Layout',
            },
            {
                route: '/behaviors/carousel',
                title: '`carousel`',
                description:
                    'Swipe through records in a row that snaps to each one, resting on the one picked and saying which is current as you scroll.',
                tagline: 'A row that snaps to each record.',
                where: 'component',
                subgroup: 'Layout',
            },
            {
                route: '/behaviors/autoscroll',
                title: '`autoscroll`',
                description:
                    'Keep a scrolling log or transcript at its newest line as lines arrive, until the reader scrolls up to an earlier one.',
                tagline: 'A log kept at its newest line.',
                where: 'component',
                subgroup: 'Layout',
            },
            {
                route: '/behaviors/chart',
                title: '`chart`',
                description:
                    'Draw a chart in markup from the geometry and parts it hands back, or compute its ticks, scales and paths yourself.',
                tagline: 'Lines, bars and areas from geometry it hands back.',
                where: 'component',
                subgroup: 'Charts',
            },
            {
                route: '/behaviors/pie',
                title: '`pie`',
                description:
                    'Draw shares of a whole in markup from the slices and parts it hands back.',
                tagline: 'Shares of a whole as slices.',
                where: 'component',
                subgroup: 'Charts',
            },
            {
                route: '/behaviors/sparkline',
                title: '`sparkline`',
                description:
                    'Draw a trend with no axes in markup from the parts it hands back.',
                tagline: 'A trend with no axes.',
                where: 'component',
                subgroup: 'Charts',
            },
            {
                route: '/behaviors/meter',
                title: '`meter`',
                description:
                    'Show a value within its range, or progress toward an end, as a track and a fill.',
                tagline: 'A value within its range, as a fill.',
                where: 'component',
                subgroup: 'Charts',
            },
            {
                route: '/behaviors/chat',
                title: '`chat`',
                description:
                    'Spread a streaming conversation with your assistant handler onto markup: its messages, a composer, Stop and tool permissions.',
                tagline: 'A streaming conversation and its composer.',
                where: 'component',
                subgroup: 'Patterns',
            },
            {
                route: '/behaviors/lightbox',
                title: '`lightbox`',
                description:
                    'Open a set of pictures full-screen, resting on the one picked, stepped with the arrow keys.',
                tagline: 'Pictures full-screen, stepped by key.',
                where: 'component',
                subgroup: 'Patterns',
            },
            {
                route: '/behaviors/drawer',
                title: '`drawer`',
                description:
                    'Open a dialog from an edge of the page, sized from a handle on its inner edge and settling at the sizes you give.',
                tagline: 'A dialog from an edge, sized by a handle.',
                where: 'component',
                subgroup: 'Patterns',
            },
            {
                route: '/behaviors/command-palette',
                title: '`commandPalette`',
                description:
                    'Spread a search over commands onto a dialog and a list, opened on one key.',
                tagline: 'Search commands, opened on one key.',
                where: 'component',
                subgroup: 'Patterns',
            },
        ],
    },
    {
        group: 'Element behaviors',
        section: 'Behaviors',
        description:
            'One capability added to an element that would stand without it: dismissing, copying, keys, scroll edges, observing and fitting a frame.',
        form: 'anatomy',
        pages: [
            {
                route: '/behaviors/dismissible',
                title: '`dismissible`',
                description:
                    'Close a panel or popover when someone presses outside it or hits Escape.',
                where: 'component',
                tagline: 'Close on Escape or a click outside.',
            },
            {
                route: '/behaviors/copy',
                title: '`copy`',
                description:
                    'Copy text, rich text or an image to the clipboard when an element is clicked, and mark the element while the copy shows.',
                where: 'component',
                tagline: 'Copy on a click.',
            },
            {
                route: '/behaviors/hotkeys',
                title: '`hotkeys`',
                description:
                    'Map key presses to commands with one `keydown` listener that stands aside while the visitor types.',
                where: 'browser',
                tagline: 'Keyboard shortcuts.',
            },
            {
                route: '/behaviors/scroll-edges',
                title: '`scrollEdges`',
                description:
                    'Fade or shadow the edges of a scrolling list from CSS while there is more to scroll to, in either direction.',
                where: 'component',
                tagline: 'Which ends of a scroll show.',
            },
            {
                route: '/behaviors/element-size',
                title: '`elementSize`',
                description:
                    "Bind an element's width and height, in the box ResizeObserver names, to values a template reads.",
                where: 'component',
                tagline: 'An element’s width and height.',
            },
            {
                route: '/behaviors/element-visible',
                title: '`elementVisible`',
                description:
                    'Bind whether an element is in view, as IntersectionObserver measures it, to a value a template reads.',
                where: 'component',
                tagline: 'Whether an element is in view.',
            },
            {
                route: '/behaviors/element-rect',
                title: '`elementRect`',
                description:
                    "Bind an element's rectangle in the viewport to values a template reads, read at most once a frame.",
                where: 'component',
                tagline: 'Where an element stands.',
            },
            {
                route: '/behaviors/resize-iframe',
                title: '`resizeIframe`',
                description:
                    'Keep an iframe as tall as the page it holds, as that page grows, shrinks and is replaced, with no scrollbar of its own.',
                where: 'component',
                tagline: 'An iframe as tall as its page.',
            },
        ],
    },
    {
        group: 'Helpers',
        section: 'Helpers',
        description:
            'Functions a component calls: formatting, checking, files and the clipboard, the browser, and addresses.',
        form: 'authoring',
        pages: [
            {
                route: '/helpers',
                title: 'Helpers',
                description: 'Every helper function, at a glance.',
                where: 'anywhere',
                guide: true,
            },
            {
                route: '/helpers/format',
                title: '`format`',
                description:
                    'Write money, percents, counts, lists, dates and durations the same on server and browser, with a dash for missing values.',
                tagline: 'Money, dates, counts and lists in words.',
                where: 'anywhere',
                subgroup: 'Formatting',
            },
            {
                route: '/helpers/markdown',
                title: '`markdown`',
                description:
                    'Turn markdown into HTML safe to hand `raw`, with its HTML escaped and unsafe links reduced to text.',
                tagline: 'Markdown as HTML safe to render.',
                where: 'anywhere',
                subgroup: 'Formatting',
            },
            {
                route: '/helpers/key-label',
                title: '`keyLabel`',
                description:
                    "Write a shortcut binding as the visitor's platform shows it, ⌘ on a Mac and Ctrl elsewhere.",
                tagline: 'A shortcut as the platform shows it.',
                where: 'anywhere',
                subgroup: 'Formatting',
            },
            {
                route: '/helpers/sort-by',
                title: '`sortBy`',
                description:
                    'Sort a list by a value of each item: numbers as numbers, dates by time, text in one locale on both sides, and blanks last.',
                tagline: 'Sort by a value of each item, blanks last.',
                where: 'anywhere',
                subgroup: 'Checking',
            },
            {
                route: '/helpers/deep-equal',
                title: '`deepEqual`',
                description:
                    'Compare arrays and plain objects by contents rather than reference, so an equal reload or write wakes nobody.',
                tagline: 'Compare by contents, not by reference.',
                where: 'anywhere',
                subgroup: 'Checking',
            },
            {
                route: '/helpers/instant-at',
                title: '`instantAt`',
                description:
                    'Turn a day and a time picked into the moment they name in a zone, the one to keep.',
                tagline: 'A day, a time and a zone as one moment.',
                where: 'anywhere',
                subgroup: 'Checking',
            },
            {
                route: '/helpers/validate-json',
                title: '`validateJson`',
                description:
                    'Check a value against a JSON Schema document, and read what was wrong keyed by the path to it.',
                tagline: 'Check a value against a JSON Schema.',
                where: 'anywhere',
                subgroup: 'Checking',
            },
            {
                route: '/helpers/json-schema',
                title: '`jsonSchema`',
                description:
                    "Turn a JSON Schema document into a `Schema` that gates a handler's args and is published as written.",
                tagline: 'A JSON Schema document as a Schema.',
                where: 'anywhere',
                subgroup: 'Checking',
            },
            {
                route: '/helpers/is-editable-target',
                title: '`isEditableTarget`',
                description:
                    'Check whether a key event landed in a field the visitor types into, before a listener of your own acts on it.',
                tagline: 'Whether a key went to a field.',
                where: 'browser',
                subgroup: 'Checking',
            },
            {
                route: '/helpers/shrink-image',
                title: '`shrinkImage`',
                description:
                    'Make a picture small enough to send, in pixels and in bytes, with the same call on the server and in the browser.',
                tagline: 'A picture small enough to send.',
                where: 'anywhere',
                subgroup: 'Files',
            },
            {
                route: '/helpers/download',
                title: '`download`',
                description:
                    'Save text or bytes made in the page as a file under a name you choose.',
                tagline: 'Save what the page made as a file.',
                where: 'browser',
                subgroup: 'Files',
            },
            {
                route: '/helpers/copy-to-clipboard',
                title: '`copyToClipboard`',
                description:
                    'Copy text or rich text to the clipboard from a handler, and learn whether it landed.',
                tagline: 'Copy from a handler, and know it landed.',
                where: 'browser',
                subgroup: 'Files',
            },
            {
                route: '/browser/media',
                title: '`media`',
                description:
                    'Follow a CSS media query, such as a width or reduced motion, from script as a value a page reads.',
                tagline: 'A CSS media query as a value.',
                where: 'browser',
                subgroup: 'Browser',
            },
            {
                route: '/pages/url',
                title: '`url`',
                description:
                    'Build a typed address from the route a page is filed under, with its query, right under any mount path.',
                tagline: 'A typed address under any mount path.',
                where: 'anywhere',
                subgroup: 'Addresses',
            },
            {
                route: '/pages/mounted',
                title: '`mounted`',
                description:
                    "Put an address `url` cannot type, such as one held as text or abide's own, under the app's mount path.",
                tagline: 'Any address under the mount path.',
                where: 'anywhere',
                subgroup: 'Addresses',
            },
            {
                route: '/pages/route',
                title: '`route`',
                description:
                    "Read the page's address, its params and its query as reactive values, and keep page state in the address.",
                tagline: 'The address, its params and its query.',
                where: 'anywhere',
                subgroup: 'Addresses',
            },
            {
                route: '/pages/navigate',
                title: '`navigate`',
                description:
                    'Go to another page from script without reloading, step back and forward through the history, and animate one page into the next.',
                tagline: 'Go to a page from script, or step back.',
                where: 'browser',
                subgroup: 'Addresses',
            },
        ],
    },
    {
        group: 'Commands',
        section: 'Tooling',
        description:
            'The `abide` command that scaffolds, checks, builds and serves an app.',
        form: 'transcript',
        pages: [
            {
                route: '/tooling',
                title: 'Tooling',
                description:
                    'Every name for testing and measuring an app, and the commands it runs, at a glance.',
                where: 'test',
                guide: true,
            },
            {
                route: '/cli/commands',
                title: 'The `abide` command',
                nav: 'Commands',
                description:
                    'Scaffold, develop, check, build and serve an abide app from the terminal, for every platform it has.',
                registry: 'Commands',
                where: 'terminal',
                tagline: 'Create, run, check and build an app.',
            },
        ],
    },
    {
        group: 'Testing',
        section: 'Tooling',
        description:
            'Mount a component in `bun test`, or start the whole app in-process, press it, wait for what it loads, and count what abide did while it ran.',
        form: 'reference',
        pages: [
            {
                route: '/testing/mount',
                title: '`mount`',
                description:
                    'Render and hydrate a component in `bun test`, then click it and read what it rendered.',
                where: 'test',
                tagline: 'Render a component in a test, then press it.',
            },
            {
                route: '/app/create-app',
                title: '`createApp`',
                description:
                    'Start the app in-process with no port, and drive it through `fetch` and `run` from a test or a host.',
                where: 'app',
                tagline: 'The app in-process, driven with no port.',
            },
            {
                route: '/testing/settled',
                title: '`settled`',
                description:
                    'Wait in a test until every load and effect a click started has finished, instead of sleeping.',
                where: 'test',
                tagline: 'Wait for every load a press started.',
            },
            {
                route: '/testing/login-as',
                title: '`loginAs`',
                description:
                    'Log the Mac app in to its web build in `bun test`, as someone you name, without opening a browser or touching the keychain.',
                where: 'test',
                tagline: 'Log in from a test, as someone you name.',
            },
            {
                route: '/testing/flush-sync',
                title: '`flushSync`',
                description:
                    'Run every effect a write woke right now, so a test or a layout read sees the updated page.',
                where: 'anywhere',
                tagline: 'Run the effects a write woke, right now.',
            },
            {
                route: '/harness/abide/measure',
                title: '`measure`',
                nav: '`measure` for abide',
                description:
                    "Count the DOM work an op did in a test, with abide's wakes, binding runs and descents beside it.",
                registry: '`measure` — `@abide/harness/abide`',
                where: 'test',
                tagline: "DOM counts, with abide's work beside them.",
            },
            {
                route: '/harness/abide/preload',
                title: '`@abide/harness/abide/preload`',
                nav: '`abide/preload`',
                description:
                    'Add one `bunfig.toml` line so tests can import `.abide` files, mount them and measure their work.',
                where: 'preload',
                tagline: 'Test .abide files with one config line.',
            },
        ],
    },
    {
        group: 'Gates',
        section: 'Tooling',
        description:
            'Tests that prove they fail without the fix, ceilings on what an op does, and child processes run with a deadline.',
        form: 'reference',
        pages: [
            {
                route: '/harness/gate/gate',
                title: '`gate`',
                description:
                    'Write a test that carries its own revert, and prove it fails reporting the number the old version did.',
                registry: '`gate` — `@abide/harness/gate`',
                where: 'test',
                tagline: 'A test that proves it fails without the fix.',
            },
            {
                route: '/harness/gate/at-most',
                title: '`atMost`',
                description:
                    'Hold a measured op to a ceiling per counter, failing from your line with every field that went over.',
                registry: '`atMost` — `@abide/harness/gate`',
                where: 'test',
                tagline: 'A ceiling on each counter an op reports.',
            },
            {
                route: '/harness/gate/spawned',
                title: '`spawned`',
                description:
                    'Run a child process from a test, awaited, killed at a deadline that fails the test naming the command.',
                registry: '`spawned` — `@abide/harness/gate`',
                where: 'test',
                tagline: 'A child process with a deadline.',
            },
            {
                route: '/harness/gate/in-a-fresh-process',
                title: '`inAFreshProcess`',
                description:
                    'Run source in a child bun with no DOM preloaded and no worker mark, for a check the test process would skew.',
                registry: '`inAFreshProcess` — `@abide/harness/gate`',
                where: 'test',
                tagline: 'Run a check in a clean bun process.',
            },
        ],
    },
    {
        group: 'Measuring',
        section: 'Tooling',
        description:
            "The harness abide is measured with: the DOM calls an op makes, the browser engine's work, what a server call costs, and timing read as a ratio.",
        form: 'reference',
        pages: [
            {
                route: '/harness/measure/measure',
                title: '`measure`',
                description:
                    'Count what an op did to the DOM, rows moved, nodes created, text and class writes, and what your own code published while it ran.',
                registry: '`measure` — `@abide/harness/measure`',
                where: 'test',
                tagline: 'Count what an op did to the DOM.',
                subgroup: 'DOM',
            },
            {
                route: '/harness/measure/published-by',
                title: '`publishedBy`',
                description:
                    "Read one source's published counters off a `Work`, or `null` when nothing was published.",
                registry: '`publishedBy` — `@abide/harness/measure`',
                where: 'test',
                tagline: "One source's counters, read off a count.",
                subgroup: 'DOM',
            },
            {
                route: '/harness/measure/published-work-key',
                title: '`PUBLISHED_WORK_KEY`',
                description:
                    'Publish your own counters under this global so `measure` zeroes them per case and copies them into its result.',
                registry: '`PUBLISHED_WORK_KEY` — `@abide/harness/measure`',
                where: 'test',
                tagline: 'Where your code publishes its own counters.',
                subgroup: 'DOM',
            },
            {
                route: '/harness/measure/time',
                title: '`time`',
                description:
                    'Time several arms of an op in one interleaved batch, refused while counting and on an emulated DOM.',
                registry: '`time` — `@abide/harness/measure`',
                where: 'test',
                tagline: 'Time the arms of an op, interleaved.',
                subgroup: 'DOM',
            },
            {
                route: '/harness/measure/patch-set',
                title: '`patchSet`',
                description:
                    'List every DOM member the measure lane patches, by `Interface.member`, so you know what a count covers.',
                registry: '`patchSet` — `@abide/harness/measure`',
                where: 'test',
                tagline: 'Every DOM member a count covers.',
                subgroup: 'DOM',
            },
            {
                route: '/harness/preload',
                title: '`@abide/harness/preload`',
                nav: '`preload`',
                description:
                    "Give every `bun test` process a DOM with the measure lane's counters installed, while `fetch` and the wire stay bun's own.",
                where: 'preload',
                tagline: 'A counted DOM in every test process.',
                subgroup: 'DOM',
            },
            {
                route: '/harness/engine/trace-op',
                title: '`traceOp`',
                description:
                    'Trace one op in a Chromium page from Playwright, and read its style, layout, paint and forced-layout counts and its user timing.',
                registry: '`traceOp` — `@abide/harness/engine`',
                where: 'test',
                tagline: 'Style, layout and paint for one op.',
                subgroup: 'Engine',
            },
            {
                route: '/harness/engine/shares',
                title: '`shares`',
                description:
                    'Find what fraction of a whole op one measured layer took, and whether a person would see the saving.',
                registry: '`shares` — `@abide/harness/engine`',
                where: 'test',
                tagline: "One layer's fraction of the whole op.",
                subgroup: 'Engine',
            },
            {
                route: '/harness/engine/measures-named',
                title: '`measuresNamed`',
                description:
                    'List every user-timing measure in a trace with one name, in trace order.',
                registry: '`measuresNamed` — `@abide/harness/engine`',
                where: 'test',
                tagline: 'Every timing measure with one name.',
                subgroup: 'Engine',
            },
            {
                route: '/harness/engine/duration-of',
                title: '`durationOf`',
                description:
                    'Sum the nanoseconds of every measure with one name in a trace.',
                registry: '`durationOf` — `@abide/harness/engine`',
                where: 'test',
                tagline: 'The summed time of one named measure.',
                subgroup: 'Engine',
            },
            {
                route: '/harness/server/bytes',
                title: '`bytes`',
                description:
                    "Measure what a response, string or buffer sends, or estimate an object's memory, to compare a render across sizes.",
                registry: '`bytes` — `@abide/harness/server`',
                where: 'test',
                tagline: 'What a response or a value weighs.',
                subgroup: 'Costs',
            },
            {
                route: '/harness/server/ticks',
                title: '`ticks`',
                description:
                    "Count the microtask turns a call's result takes to settle.",
                registry: '`ticks` — `@abide/harness/server`',
                where: 'test',
                tagline: 'Microtask turns until a result settles.',
                subgroup: 'Costs',
            },
            {
                route: '/harness/server/stalls',
                title: '`stalls`',
                description:
                    'Find where the event loop stood still while a call ran, and which of its named phases each stall fell in.',
                registry: '`stalls` — `@abide/harness/server`',
                where: 'test',
                tagline: 'Where a call held the event loop.',
                subgroup: 'Costs',
            },
            {
                route: '/harness/server/retained',
                title: '`retained`',
                description:
                    'Diff the live objects a call leaves behind, by engine type, in a process with no DOM.',
                registry: '`retained` — `@abide/harness/server`',
                where: 'test',
                tagline: 'The objects a call leaves behind.',
                subgroup: 'Costs',
            },
            {
                route: '/harness/server/retained-per-run',
                title: '`retainedPerRun`',
                description:
                    'Find what each run of a call keeps reachable, as a batch mean, and whether that grows across the batch.',
                registry: '`retainedPerRun` — `@abide/harness/server`',
                where: 'test',
                tagline: 'What each run keeps, and whether it grows.',
                subgroup: 'Costs',
            },
            {
                route: '/harness/server/closures',
                title: '`closures`',
                description:
                    'Count the functions and scopes a call leaves behind, as the pair the engine reports a closure as.',
                registry: '`closures` — `@abide/harness/server`',
                where: 'test',
                tagline: 'The functions and scopes a call keeps.',
                subgroup: 'Costs',
            },
            {
                route: '/harness/report/batch',
                title: '`batch`',
                description:
                    'Time each arm of an op in interleaved batches sized to the clock, with an A/A floor that says how much difference is noise.',
                registry: '`batch` — `@abide/harness/report`',
                where: 'test',
                tagline: 'Interleaved timing above a noise floor.',
                subgroup: 'Timing',
            },
            {
                route: '/harness/report/ratio',
                title: '`ratio`',
                description:
                    "Divide one arm's time by another's, getting a number only when the difference clears the floor and a frame.",
                registry: '`ratio` — `@abide/harness/report`',
                where: 'test',
                tagline: 'One arm over another, or no claim.',
                subgroup: 'Timing',
            },
            {
                route: '/harness/report/claim-of',
                title: '`claimOf`',
                description:
                    'Print a `ratio` verdict as the one line a bench report shows: a ratio, or why there is none.',
                registry: '`claimOf` — `@abide/harness/report`',
                where: 'test',
                tagline: "A ratio's verdict as one report line.",
                subgroup: 'Timing',
            },
            {
                route: '/harness/report/emulated-dom',
                title: '`emulatedDom`',
                description:
                    'Tell `batch` whether a timed op touched an emulated DOM, so a happy-dom duration is refused rather than quoted.',
                registry: '`emulatedDom` — `@abide/harness/report`',
                where: 'test',
                tagline: 'Refuse a time taken on an emulated DOM.',
                subgroup: 'Timing',
            },
            {
                route: '/harness/report/thresholds',
                title: '`THRESHOLDS`',
                description:
                    'Judge a cost against one frame and the interaction budget, the two lines where a wait becomes visible.',
                registry: '`THRESHOLDS` — `@abide/harness/report`',
                where: 'test',
                tagline: 'A frame and the interaction budget.',
                subgroup: 'Timing',
            },
        ],
    },
    {
        group: 'Results',
        section: 'Tooling',
        description:
            'Test and bench results as rows a runner prints and a reader picks from.',
        form: 'reference',
        pages: [
            {
                route: '/harness/rows/in-scope',
                title: '`inScope`',
                description:
                    'Select runner rows by `--scope`: all of them, one section, or one item.',
                registry: '`inScope` — `@abide/harness/rows`',
                where: 'test',
                tagline: 'Rows picked by section or item.',
            },
            {
                route: '/harness/rows/matches-filter',
                title: '`matchesFilter`',
                description:
                    'Filter rows by typed text, matched case-insensitively against section and name, the same way the runner selects.',
                registry: '`matchesFilter` — `@abide/harness/rows`',
                where: 'test',
                tagline: 'Rows picked by typed text.',
            },
            {
                route: '/harness/runner/rows-command',
                title: '`rowsCommand`',
                description:
                    'Turn a list of items into a runner command that lists its catalog or streams one JSON row per result.',
                registry: '`rowsCommand` — `@abide/harness/runner`',
                where: 'test',
                tagline: 'A runner command over a list of items.',
            },
            {
                route: '/harness/runner/test-rows',
                title: '`testRows`',
                description:
                    "Run an app's test files one process each, printing a `TestRow` per file as it finishes.",
                registry: '`testRows` — `@abide/harness/runner`',
                where: 'test',
                tagline: 'One result row per test file.',
            },
            {
                route: '/harness/runner/run-benches',
                title: '`runBenches`',
                description:
                    "Run every `*.bench.ts` under an app's `src`, with each arm's time per operation and every ceiling it broke.",
                registry: '`runBenches` — `@abide/harness/runner`',
                where: 'test',
                tagline: "Every bench's time per op, and its ceilings.",
            },
        ],
    },
]

/** Every group of the site, each page's `nav`, `registry` and `subgroup` filled in. */
// In section order, each section's groups as written, so reading order walks a section through.
export const SITE: readonly SiteGroup[] = SECTIONS.flatMap((section) =>
    WRITTEN.filter((written) => written.section === section).map((written) => ({
        ...written,
        pages: written.pages.map((page) => ({
            ...page,
            nav: page.nav ?? page.title,
            registry: page.guide ? '' : (page.registry ?? page.title),
            subgroup: page.subgroup,
            guide: page.guide === true,
            tagline: page.tagline,
        })),
    })),
)
