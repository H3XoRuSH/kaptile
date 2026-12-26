import { expect, it } from 'vitest'
import { outline } from './outline'
import { tutorial as levels } from './levels'
import { validate } from './solver'
import { initial, move } from './engine'

it('removes seams and rounds both sides of an elbow', () => {
  expect(outline([0, 1], 5).match(/Q/g)).toHaveLength(4)
  expect(outline([0, 1, 5], 5).match(/Q/g)).toHaveLength(6)
  expect(outline([0, 1, 5, 6], 5).match(/Q/g)).toHaveLength(4)
  expect(outline([0, 1, 5], 5)).toBe(outline([7, 8, 12], 5, 7))
})
it('keeps holes open and diagonal contacts separate', () => {
  expect(outline([0, 1, 2, 3, 5, 6, 7, 8], 3).match(/Z/g)).toHaveLength(2)
  expect(outline([0, 4], 3).match(/Z/g)).toHaveLength(2)
})
it('traces the cluster at every step of the tutorial', () => {
  for (const l of levels) {
    let state = initial(l)
    for (const d of validate(l)) {
      state = move(l, state, d).state
      expect(outline(state.cluster, l.width, state.cluster[0])).toMatch(
        /^M[MLQZ 0-9-]+Z$/,
      )
    }
  }
})
