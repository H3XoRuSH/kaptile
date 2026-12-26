import { it, expect, vi } from 'vitest'
import {
  complete,
  load,
  restore,
  save,
  streak,
  merge,
  storageKey,
} from './storage'
import { entry } from './daily'

const date = '2026-12-26',
  prior = '2026-12-25'
const fresh = restore(null)
const par = entry(date, 'easy').par
it('keeps incompatible campaign and daily results separate', () => {
  for (const schemaVersion of [1, 2])
    expect(
      restore(
        JSON.stringify({
          schemaVersion,
          tutorialCompleted: 3,
          days: { [date]: { easy: 42 } },
        }),
      ),
    ).toEqual(fresh)
})
it('ignores scores for the replaced pair while keeping other progress', () => {
  const saved = restore(
    JSON.stringify({
      schemaVersion: 3,
      tutorialCompleted: 3,
      days: { [date]: { easy: 20, hard: 30 }, [prior]: { easy: 22 } },
    }),
  )
  expect(saved.days).toEqual({ [prior]: { easy: 22 } })
  expect(saved.tutorialCompleted).toBe(3)
  const updated = complete(saved, date, 'easy', par)
  expect(restore(JSON.stringify(updated))).toEqual(updated)
})
it('rejects malformed dates, impossible bests and corrupt data', () => {
  for (const raw of [
    '{',
    'null',
    '{"schemaVersion":8}',
    JSON.stringify({
      ...fresh,
      days: {
        '2026-02-30': { easy: 99 },
        [date]: { easy: par - 1, hard: '3' },
      },
    }),
  ])
    expect(restore(raw)).toEqual(fresh)
})
it('round trips progress and keeps the best across tabs and replays', () => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k),
    setItem: (k: string, v: string) => store.set(k, v),
  })
  try {
    const a = save(
      complete(
        { ...fresh, tutorialCompleted: 3, seenTutorial: true, seenDaily: true },
        date,
        'easy',
        par + 4,
      ),
    )
    expect(restore(store.get(storageKey)!)).toEqual(a)
    const b = save(complete(fresh, date, 'hard', 22))
    expect(load().tutorialCompleted).toBe(3)
    expect(b.days[date]).toEqual({ easy: par + 4, hard: 22 })
    expect(
      complete(merge(b, complete(a, date, 'easy', par)), date, 'easy', par + 1)
        .days[date].easy,
    ).toBe(par)
  } finally {
    vi.unstubAllGlobals()
  }
})
it('remembers each welcome independently across reloads and older tabs', () => {
  const started = restore(JSON.stringify({ ...fresh, seenTutorial: true }))
  expect(started.seenTutorial).toBe(true)
  expect(started.seenDaily).toBe(false)
  const daily = merge(started, { ...fresh, seenDaily: true })
  expect(merge(fresh, restore(JSON.stringify(daily)))).toEqual({
    ...fresh,
    seenTutorial: true,
    seenDaily: true,
  })
  expect(
    restore(
      JSON.stringify({
        schemaVersion: 3,
        tutorialCompleted: 3,
        days: { [date]: { easy: par } },
      }),
    ),
  ).toMatchObject({
    seenTutorial: true,
    seenDaily: true,
  })
})
it('keeps playing in memory when storage is unavailable', () => {
  const result = complete(fresh, date, 'easy', par)
  expect(save(result)).toEqual(result)
})
it('only counts consecutive double completions, allowing today to remain open', () => {
  const yesterday = complete(
    complete(fresh, prior, 'hard', 25),
    prior,
    'easy',
    22,
  )
  const partial = complete(yesterday, date, 'hard', 25)
  expect(streak(partial, date)).toBe(1)
  expect(streak(partial, '2026-12-27')).toBe(0)
  const full = complete(partial, date, 'easy', par)
  expect(streak(complete(full, date, 'easy', par), date)).toBe(2)
  expect(streak(full, '2026-12-28')).toBe(0)
  expect(streak(restore(JSON.stringify(full)), date)).toBe(2)
})
