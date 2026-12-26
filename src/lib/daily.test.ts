import legacy from './legacy.json'
import pool from './pool.json'
import { expect, it } from 'vitest'
import {
  sampleBoard,
  dayMs,
  entry,
  medal,
  nextReset,
  puzzle,
  shareText,
  slot,
  today,
} from './daily'
it('rolls over at Manila midnight across the year boundary', () => {
  const before = new Date('2026-12-31T15:59:59.999Z')
  expect(today(before)).toBe('2026-12-31')
  expect(nextReset(before)).toBe(+before + 1)
  expect(today(new Date(nextReset(before)))).toBe('2027-01-01')
  expect(nextReset(new Date(+before + 1))).toBe(+before + 1 + dayMs)
})
it('assigns stable, distinct daily entries, including before the epoch', () => {
  expect(slot('2026-12-26', 'hard')).toBe(729)
  for (const tier of ['easy', 'hard'] as const) {
    expect(entry('2026-12-26', tier)).toEqual(legacy[tier][729])
    expect(entry('2026-12-27', tier)).toEqual(pool[tier][0])
    expect(puzzle('2026-12-26', tier).id).toBe(tier + '-730')
  }
  expect(puzzle('2026-12-27', 'easy').id).toBe('easy-001')
  expect(puzzle('2026-12-28', 'hard').id).toBe('hard-002')
  const dates = Array.from({ length: 730 }, (_, i) =>
    new Date(Date.UTC(2026, 11, 27 + i)).toISOString().slice(0, 10),
  )
  for (const t of ['easy', 'hard'] as const)
    expect(new Set(dates.map((d) => entry(d, t).map)).size).toBe(730)
})
it('shares only best scores, with stars reserved for optimal play', () => {
  const day = '2026-12-26',
    e = entry(day, 'easy').par,
    h = entry(day, 'hard').par
  expect(medal(6, 6)).toBe('★')
  expect(medal(7, 6)).toBe('✓')
  expect(shareText(day, { easy: e, hard: h + 1 })).toBe(
    [
      'Kaptile · ' + day,
      'Easy ★ ' + e + '/' + e + ' moves',
      'Hard ✓ ' + (h + 1) + '/' + h + ' moves',
      'https://kaptile.bygab.dev/',
    ].join('\n'),
  )
  expect(shareText(day, { easy: e })).toContain('Hard —')
})

it('opens exact diagnostic slots and refuses invalid samples', () => {
  for (const tier of ['easy', 'hard'] as const) {
    const s = sampleBoard(tier + '-574')!
    expect(puzzle(s.day, s.tier).id).toBe(tier + '-574')
  }
  expect(sampleBoard('hard-000')).toBeNull()
  expect(sampleBoard('easy-731')).toBeNull()
})
