import { it, expect } from 'vitest'
import {
  candidate,
  generate,
  randomSource,
  signature,
  profile,
  encode,
} from './generator'
import { initial, move, parse, won } from './engine'
import { search, validate } from './solver'
import { components, measure, evaluate, tuning } from './evaluate'
import pool from './pool.json'
import { tiers } from './daily'

it('repeats generation given the same seed and discards budget failures', () => {
  expect(generate(4, 123)).toEqual(generate(4, 123))
  const random = randomSource(42)
  for (let i = 0; i < 40; i++) expect(candidate(random, true, 1)).toBeNull()
}, 20000)
it('separates one-way walks and detects routes that avoid eye slides', () => {
  const level = parse('shortcut', '...../..o../.Px../#.xx./....o', 7)
  const { nodes, goal } = search(level, true)!
  const { groups } = components(nodes)
  expect(groups.some((g) => g.walks.size)).toBe(true)
  expect(measure(level, nodes, goal)).toMatchObject({
    slides: 1,
    requiredSlides: 0,
    attachments: 2,
    forks: 1,
  })
})
it('counts deceptive pickups that allow another plausible attachment', () => {
  const level = parse('trap', 'P...o/.#.o#/#xx../.xo#./.x...', 9)
  const { nodes, goal } = search(level, true)!
  expect(measure(level, nodes, goal)).toMatchObject({
    forks: 1,
    delayed: 1,
    depth: 1,
    flexibility: 0.5,
    attachments: 2,
  })
})
it('deduplicates rotated, reflected, translated and re-walled layouts', () => {
  const a = parse('a', 'P.o./.xx./...#', 4)
  const b = parse('b', '..o./..x./..x./..P.', 4)
  expect(signature(a)).toBe(signature(parse('mirror', '.o.P/.xx./....', 4)))
  expect(signature(a)).toBe(
    signature(parse('rotated', '..P./.x../.xo./....', 4)),
  )
  expect(signature(a)).not.toBe(signature(b))
})
it('collapses walking and rejects trivial and tedious problems', () => {
  const l = parse('walk', 'P..x/....', 3)
  const g = search(l, true)!
  const m = measure(l, g.nodes, g.goal)
  expect(m.components).toBe(1)
  expect(m.decisions).toBe(0)
  expect(evaluate(m).tier).toBeNull()
})
it('accepts short strategic wins and gives no points for movement or search volume', () => {
  const l = parse('short', '.P..o./..xx#./#oxxx#/.o.xo./#..o../....#.', 13)
  const g = search(l, true)!
  const m = measure(l, g.nodes, g.goal)
  expect(m).toMatchObject({
    optimal: 13,
    forks: 3,
    depth: 3,
    winningOrders: 2,
    orders: 53,
    flexibility: 0.02,
  })
  expect(evaluate(m).tier).toBe('hard')
  expect(
    evaluate({
      ...m,
      optimal: 20,
      turns: 19,
      states: 99999,
      requiredSlides: 12,
      constrained: 20,
    }),
  ).toEqual(evaluate(m))
  expect(evaluate({ ...m, longestWalk: 7 }).tier).toBeNull()
  expect(evaluate({ ...m, optimal: 21 }).tier).toBeNull()
  expect(evaluate({ ...m, depth: 1 }).tier).toBeNull()
  expect(evaluate({ ...m, requiredIndirect: 1 }).points.head).toBeGreaterThan(0)
  expect(
    evaluate(m, { ...tuning, weights: { ...tuning.weights, risk: 0 } }).points
      .risk,
  ).toBe(0)
})
it('separates equally short puzzles by mandatory choices and plausible traps', () => {
  function analyze(map: string) {
    const level = parse('comparison', map, 8)
    const graph = search(level, true)!
    return measure(level, graph.nodes, graph.goal)
  }
  const simple = analyze('..#../..oo./xx..#/x#.../.P...')
  const complex = analyze('.ox../.oxxx/.#.../.#.../..o.P')
  expect(simple).toMatchObject({
    optimal: 8,
    decisions: 1,
    flexibility: 1 / 3,
    traps: 3,
    ambiguous: 2,
  })
  expect(complex).toMatchObject({
    optimal: 8,
    decisions: 2,
    forks: 2,
    viableShapes: 5,
    plausibleShapes: 7,
  })
  expect(evaluate(simple).tier).toBeNull()
  expect(evaluate(complex).tier).toBe('easy')
  expect(evaluate(complex).score).toBeGreaterThan(evaluate(simple).score)
})
it('validates, replays, reclassifies and checks uniqueness of every daily puzzle', () => {
  const signatures = new Set<string>()
  let previous = ''
  for (const tier of tiers)
    for (const { map, par } of pool[tier]) {
      const l = parse(map, map, par)
      expect(encode(l)).toBe(map)
      let state = initial(l)
      for (const d of validate(l)) state = move(l, state, d).state
      expect(won(l, state)).toBe(true)
      const g = search(l, true)!
      const m = measure(l, g.nodes, g.goal)
      expect(m.optimal).toBe(par)
      expect(m.requiredSlides).toBeLessThanOrEqual(m.slides)
      expect(m.requiredIndirect).toBeLessThanOrEqual(m.indirect)
      expect(m.forks).toBeGreaterThanOrEqual(tier === 'hard' ? 3 : 1)
      expect(m.attachments).toBeLessThanOrEqual(l.looseTiles.length)
      if (tier === 'hard') {
        expect(m.depth).toBeGreaterThanOrEqual(3)
        expect(m.orders).toBeGreaterThanOrEqual(4 * m.winningOrders)
      } else {
        expect(m.decisions).toBeGreaterThanOrEqual(2)
        expect(m.flexibility).toBeGreaterThanOrEqual(1 / 6)
      }
      expect(m.flexibility).toBeGreaterThan(0)
      expect(m.flexibility).toBeLessThan(1)
      const current = profile({ metrics: m, tier: evaluate(m).tier })
      expect(current).not.toBe(previous)
      previous = current
      expect(m.winningOrders).toBeGreaterThan(0)
      expect(m.orders).toBeGreaterThanOrEqual(m.winningOrders)
      expect(m.traps).toBeGreaterThan(0)
      expect(evaluate(m).tier).toBe(tier)
      signatures.add(signature(l))
    }
  expect(signatures.size).toBe(1460)
}, 120000)
