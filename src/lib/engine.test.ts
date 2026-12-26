import { it, expect } from 'vitest'
import { tutorial as levels } from './levels'
import { parse, initial, move, won, undo, type Direction } from './engine'
import { solve, validate } from './solver'

for (const l of levels)
  it('solves level ' + l.id, () => {
    let state = initial(l)
    for (const d of validate(l)) state = move(l, state, d).state
    expect(won(l, state)).toBe(true)
    expect(state.moves).toBe(l.par)
  })
it('blocks collisions and preserves undo snapshots', () => {
  const l = parse('test', 'P.o.#/xx...', 3)
  const a = initial(l)
  const b = move(l, a, 'right').state
  const slide = move(l, b, 'right').state
  expect(slide.cluster).toEqual(b.cluster)
  const c = move(l, slide, 'right').state
  expect(c.cluster).toEqual([2, 3])
  expect(move(l, c, 'right').state).toBe(c)
  expect(move(l, a, 'left').state).toBe(a)
  expect(move(l, { ...a, remaining: [1] }, 'right').moved).toBe(false)
  expect(undo([a, b])).toEqual([initial(l)])
  expect(won(l, move(l, b, 'down').state)).toBe(false)
})
it('collects simultaneous neighbors without chaining', () => {
  const l = parse('test', '.oo./P.../.o../xxxx', 3)
  const r = move(l, initial(l), 'right')
  expect(r.attached).toEqual([1, 9])
  expect(r.state.moves).toBe(1)
  expect(won(l, r.state)).toBe(false)
})
it('ignores diagonals and row wrap', () => {
  const l = parse('test', '..P./o.../xx..', 4)
  for (const d of ['left', 'right'] as Direction[])
    expect(move(l, initial(l), d).attached).toEqual([])
})
it('distinguishes search failure from exhausted budget', () => {
  expect(solve(levels[0], 0).status).toBe('BUDGET_EXCEEDED')
  expect(solve(parse('test', 'P#x', 1)).status).toBe('UNSOLVABLE')
  expect(() => validate({ ...levels[0], par: 5 })).toThrow()
  expect(() => validate({ ...levels[0], goal: [0, 4] })).toThrow()
})
