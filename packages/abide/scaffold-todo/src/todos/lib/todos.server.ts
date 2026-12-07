import { database, table } from '@abide/abide/server'

// A server file: it runs on the server alone, and no browser can import it.
const db = database('todos', {
    migrations: [
        `CREATE TABLE todos (
            id INTEGER PRIMARY KEY,
            owner TEXT NOT NULL,
            text TEXT NOT NULL,
            done BOOLEAN NOT NULL DEFAULT false,
            position INTEGER NOT NULL,
            addedAt TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
        )`,
    ],
})

/** Every todo, each kept for the browser that wrote it. */
export const todos = table(db, 'todos')
