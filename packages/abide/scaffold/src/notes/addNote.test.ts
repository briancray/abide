import { expect, test } from 'bun:test'

import addNote from './addNote.rpc.ts'
import listNotes from './listNotes.rpc.ts'

test('a note added is listed first', async () => {
    await addNote({ text: 'Call Ada' })
    await addNote({ text: 'Send Grace the contract' })
    const texts = (await listNotes()).map((note) => note.text)
    expect(texts.slice(0, 2)).toEqual(['Send Grace the contract', 'Call Ada'])
})

test('a note with no text is refused, and nothing is listed for it', async () => {
    const before = (await listNotes()).length
    await expect(addNote({ text: '  ' })).rejects.toMatchObject({ status: 422 })
    expect((await listNotes()).length).toBe(before)
})
