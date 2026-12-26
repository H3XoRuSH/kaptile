import { both, dayMs, entry, tiers, type Tier, type Results } from './daily'

export const storageKey = 'kaptile.v3'
export type Progress = {
  schemaVersion: 3
  poolVersion: 1
  tutorialCompleted: number
  seenTutorial: boolean
  seenDaily: boolean
  days: Record<string, Results>
}
function fresh(): Progress {
  return {
    schemaVersion: 3,
    poolVersion: 1,
    tutorialCompleted: 0,
    seenTutorial: false,
    seenDaily: false,
    days: {},
  }
}
export function restore(raw: string | null): Progress {
  const out = fresh()
  try {
    const data = JSON.parse(raw ?? 'null')
    if (data?.schemaVersion === 3) {
      out.seenTutorial = data.seenTutorial === true
      out.seenDaily = data.seenDaily === true
      if (
        Number.isInteger(data.tutorialCompleted) &&
        data.tutorialCompleted >= 0 &&
        data.tutorialCompleted <= 3
      )
        out.tutorialCompleted = data.tutorialCompleted
      for (const [day, result] of Object.entries(data.days ?? {})) {
        if (
          !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
          !Number.isFinite(Date.parse(day)) ||
          new Date(day).toISOString().slice(0, 10) !== day
        )
          continue
        // Unversioned saves used a different pair on this date.
        if (day === '2026-12-26' && data.poolVersion === undefined) {
          out.seenDaily = true
          continue
        }
        for (const t of tiers) {
          const best = (result as Results)?.[t]
          if (
            best !== undefined &&
            Number.isSafeInteger(best) &&
            best >= entry(day, t).par
          ) {
            const scores = (out.days[day] ??= {})
            scores[t] = best
          }
        }
      }
    }
  } catch {
    return fresh()
  }
  out.seenTutorial ||= out.tutorialCompleted > 0
  out.seenDaily ||= Object.keys(out.days).length > 0
  return out
}
export function load() {
  try {
    return restore(localStorage.getItem(storageKey))
  } catch {
    return fresh()
  }
}

export function complete(
  p: Progress,
  day: string,
  tier: Tier,
  moves: number,
): Progress {
  if (!Number.isSafeInteger(moves) || moves < entry(day, tier).par)
    throw Error('Invalid move count')
  const old = p.days[day]
  if ((old?.[tier] ?? Infinity) <= moves) return p
  return { ...p, days: { ...p.days, [day]: { ...old, [tier]: moves } } }
}
export function merge(a: Progress, b: Progress) {
  let merged = {
    ...a,
    seenTutorial: a.seenTutorial || b.seenTutorial,
    seenDaily: a.seenDaily || b.seenDaily,
    tutorialCompleted: Math.max(a.tutorialCompleted, b.tutorialCompleted),
  }
  for (const [day, result] of Object.entries(b.days)) {
    for (const t of tiers)
      if (result[t]) merged = complete(merged, day, t, result[t])
  }
  return merged
}
export function save(progress: Progress) {
  const merged = merge(progress, load())
  try {
    localStorage.setItem(storageKey, JSON.stringify(merged))
  } catch {
    /* Continue in memory. */
  }
  return merged
}

// The dated bests are the streak ledger. A replay can never add another day.
export function streak(p: Progress, day: string) {
  let cursor = Date.parse(day) - (both(p.days[day]) ? 0 : dayMs)
  let count = 0
  while (both(p.days[new Date(cursor).toISOString().slice(0, 10)])) {
    count++
    cursor -= dayMs
  }
  return count
}
