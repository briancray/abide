// 47.54-47.57 — A STATEMENT AS A SPAN, on `abide:sql` and only where it is enabled: closed, the
// statement runs and nothing is measured (28.7).

import { namedLogger, writeSpan } from '#shared/log.ts'

import type { Dialect } from './sqlBody.ts'
import { openedSpan } from './trace.ts'

const SQL_NAMESPACE = 'abide:sql'

const SQL_LOG = namedLogger(SQL_NAMESPACE)

const VERB = /^\s*(\w+)/

/** The rows a read answers, for the `rowsOf` a span counts them by. */
export function rowCount(rows: readonly unknown[]): number {
    return rows.length
}

/**
 * What `run` answers, written as a span carrying the statement `text` — or each of a batch's — and the
 * rows `rowsOf` counts in the answer, never a value bound (47.56). A promise is written once it settles.
 */
export function ranAsSpan<T>(
    dialect: Dialect,
    text: string | ReadonlySet<string>,
    rowsOf: (result: T) => number,
    run: () => T | Promise<T>,
): T | Promise<T> {
    if (!SQL_LOG.enabled()) return run()
    const { id, parent } = openedSpan()
    const startedAt = new Date().toISOString()
    const started = performance.now()
    const written = (status: 'ok' | 'error', rows: number): void => {
        const duration = performance.now() - started
        const query = typeof text === 'string' ? text : [...text].join('; ')
        writeSpan(
            startedAt,
            `${query} ${rows} rows ${duration.toFixed(3)}ms`,
            {
                id,
                parent,
                name: VERB.exec(query)?.[1]?.toUpperCase() ?? 'SQL',
                kind: 'internal',
                duration,
                status,
                attributes: {
                    'db.system.name': dialect.system,
                    'db.query.text': query,
                    'db.response.returned_rows': rows,
                },
            },
            SQL_NAMESPACE,
            'debug',
        )
    }
    let result: T | Promise<T>
    try {
        result = run()
    } catch (thrown) {
        written('error', 0)
        throw thrown
    }
    if (!(result instanceof Promise)) {
        written('ok', rowsOf(result))
        return result
    }
    return result.then(
        (settled) => {
            written('ok', rowsOf(settled))
            return settled
        },
        (thrown: unknown) => {
            written('error', 0)
            throw thrown
        },
    )
}
