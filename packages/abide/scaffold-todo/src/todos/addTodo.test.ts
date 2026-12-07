import { expect, test } from 'bun:test'

import addTodo from './addTodo.rpc.ts'
import clearDone from './clearDone.rpc.ts'
import listTodos from './listTodos.rpc.ts'
import updateTodo from './updateTodo.rpc.ts'

test('todos are listed in the order they were added', async () => {
    await addTodo({ text: 'Call Ada' })
    await addTodo({ text: 'Send Grace the contract' })
    const texts = (await listTodos()).map((todo) => todo.text)
    expect(texts.slice(-2)).toEqual(['Call Ada', 'Send Grace the contract'])
})

test('a todo with no text is refused, and nothing is written', async () => {
    const before = (await listTodos()).length
    await expect(addTodo({ text: '  ' })).rejects.toMatchObject({ status: 422 })
    expect((await listTodos()).length).toBe(before)
})

test('a todo marked done is cleared with the rest that are', async () => {
    const added = await addTodo({ text: 'Water the plants' })
    await updateTodo({ id: added.id, done: true })
    await clearDone()
    const left = await listTodos()
    expect(left.some((todo) => todo.id === added.id)).toBe(false)
    expect(left.every((todo) => !todo.done)).toBe(true)
})
