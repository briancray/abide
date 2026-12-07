import { table, type Tables } from '@abide/abide/server'

import { db } from './db.server.ts'

/** One item, typed by the migration that made its table. */
export type Item = Tables<typeof db>['items']

/** Every item, read by calling it. */
export const items = table(db, 'items')
