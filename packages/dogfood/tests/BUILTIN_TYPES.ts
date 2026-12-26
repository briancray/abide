// Types a REGISTRY signature may name without abide declaring them: JavaScript's own, the
// web platform's, Bun's, the one interop spec, and the browser runner a lane is driven from. MAINTAINED BY HAND — a signature
// reaching for a web API this list has not met fails `every type a signature names is
// declared somewhere`, and the repair is a line here, not an exemption in the test.
export const BUILTIN_TYPES = new Set([
    // JavaScript and TypeScript
    'AsyncGenerator',
    'AsyncIterable',
    'AsyncIterator',
    'Awaited',
    'Blob',
    'Date',
    'Error',
    'Exclude',
    'Extract',
    'Function',
    // `Intl.DateTimeFormatPart`, `Intl.DateTimeFormatOptions`, `Intl.NumberFormatOptions` and
    // `Intl.ListFormatOptions`, each read as its two names
    'Intl',
    'DateTimeFormatPart',
    'DateTimeFormatOptions',
    'NumberFormatOptions',
    'ListFormatOptions',
    'Iterable',
    'NoInfer',
    'NonNullable',
    'Omit',
    'Partial',
    'Promise',
    'PromiseLike',
    'Readonly',
    'ReturnType',
    'Record',
    'Symbol',
    'TemplateStringsArray',
    'Uint8Array',
    // Web platform
    'AuthenticationResponseJSON',
    'RegistrationResponseJSON',
    'AbortSignal',
    'Document',
    'Element',
    'Event',
    'EventTarget',
    'File',
    'HTMLElementTagNameMap',
    'KeyboardEvent',
    'DragEvent',
    'ClipboardEvent',
    'WheelEvent',
    'HTMLDialogElement',
    'SubmitEvent',
    'FocusEvent',
    'HTMLInputElement',
    'HTMLElement',
    'MouseEvent',
    'PointerEvent',
    'SVGElementTagNameMap',
    'ReadableStream',
    'WritableStream',
    'Request',
    'RequestInit',
    'Response',
    'URL',
    'URLSearchParams',
    // Bun
    'CookieInit',
    'CookieStoreDeleteOptions',
    // `bun:sqlite`'s connection, which `store.database` takes.
    'Database',
    // `bun:sqlite`'s bindable values, which an opener's `sql` takes.
    'SQLQueryBindings',
    // `bun`'s Redis connection, which `store.redis` takes.
    'RedisClient',
    'Server',
    // Interop
    'StandardSchemaV1',
    // Playwright: the page `@abide/harness/engine` traces, which the test runner hands over.
    'Page',
    // Not a type: the second cell of a row whose subject is a COMMAND, not a signature.
    'CLI',
])
