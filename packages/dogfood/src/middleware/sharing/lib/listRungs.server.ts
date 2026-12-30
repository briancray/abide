import { authorize } from '@abide/abide/server'

import { db } from './db.server.ts'

type NamesList = { args: () => { list: number } }

const roleOf = (list: number, person?: string) =>
    db.sql<{ role: string }>`
        SELECT role FROM members
        WHERE list = ${list} AND person = ${person ?? ''}`[0]?.role

/** Anyone the list is shared with: to the rest, it is not there. */
export const listMember = authorize(
    ({ name }, { args }: NamesList) => roleOf(args().list, name) !== undefined,
    { status: 404 },
)

/** Its owner alone. */
export const listOwner = authorize(
    ({ name }, { args }: NamesList) => roleOf(args().list, name) === 'owner',
    { message: 'Only its owner can do that.' },
)
