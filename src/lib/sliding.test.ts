import { expect, it } from 'vitest'
import { initial, move, undo } from './engine'
import { lessonHint, tutorial } from './levels'

it('suggests undo for a vertical pickup and updates guidance after correcting it', () => {
  const board = tutorial[0]
  const start = initial(board)
  let state = start
  for (const direction of ['up', 'right', 'right'] as const)
    state = move(board, state, direction).state
  expect(lessonHint(board, state)).toContain('Undo')
  expect(lessonHint(board, move(board, start, 'right').state)).toContain(
    'Move down',
  )
})

it('keeps eyes on pickup and requires an explicit slide before collecting the next tile', () => {
  const board = tutorial[1]
  const start = initial(board)
  const first = move(board, start, 'right')
  expect(first.attached).toEqual([7])
  expect(lessonHint(board, first.state)).toContain('slide the eyes')
  expect(first.state).toMatchObject({
    head: 6,
    cluster: [6, 7],
    remaining: [8],
  })
  const second = move(board, first.state, 'right')
  expect(second.attached).toEqual([8])
  expect(lessonHint(board, second.state)).toContain('whole shape')
  expect(second.state).toMatchObject({ head: 7, cluster: [6, 7, 8], moves: 2 })
  expect(undo([start, first.state, second.state]).at(-1)).toEqual(first.state)
  const back = move(board, second.state, 'left')
  expect(back.state.cluster).toEqual(second.state.cluster)
  expect(back.state.head).toBe(6)
  expect(move(board, back.state, 'down').won).toBe(true)
})

it('blocks a body collision and allows a slide into the adjacent tile instead', () => {
  const board = tutorial[2]
  const state = move(board, initial(board), 'right').state
  expect(move(board, state, 'down')).toMatchObject({ moved: false, state })
  expect(move(board, state, 'right').attached).toEqual([13])
})
