import { parse } from './engine'
import legacy from './legacy.json'
import pool from './pool.json'

export const tiers = ['easy', 'hard'] as const
export type Tier = (typeof tiers)[number]
export const names = { easy: 'Easy', hard: 'Hard' }
export type Results = Partial<Record<Tier, number>>
export const dayMs = 86_400_000
export const epoch = Date.UTC(2026, 11, 27)
const manila = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Manila',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

export function today(now = new Date()) {
  const parts = manila.formatToParts(now)
  const field = (name: string) => parts.find((p) => p.type === name)!.value
  return [field('year'), field('month'), field('day')].join('-')
}
export function nextReset(now = new Date()) {
  // Manila is UTC+08 year round. Use UTC calendar arithmetic, independent of device zone.
  return Date.parse(today(now) + 'T00:00:00+08:00') + dayMs
}
export function slot(day: string, tier: Tier) {
  const n = (Date.parse(day) - epoch) / dayMs
  const count = pool[tier].length
  return ((n % count) + count) % count
}
export function entry(day: string, tier: Tier) {
  const calendar = Date.parse(day) < epoch ? legacy : pool
  return calendar[tier][slot(day, tier)]
}
export function puzzle(day: string, tier: Tier) {
  const { map, par } = entry(day, tier)
  return parse(
    tier + '-' + String(slot(day, tier) + 1).padStart(3, '0'),
    map,
    par,
  )
}
export function medal(moves: number, par: number) {
  return moves === par ? '★' : '✓'
}
export function both(results?: Results) {
  return Boolean(results?.easy && results.hard)
}
export function shareText(day: string, results: Results) {
  const lines = tiers.map((t) => {
    const moves = results[t]
    if (!moves) return names[t] + ' —'
    const par = entry(day, t).par
    return (
      names[t] + ' ' + medal(moves, par) + ' ' + moves + '/' + par + ' moves'
    )
  })
  return ['Kaptile · ' + day, ...lines, 'https://kaptile.bygab.dev/'].join('\n')
}

export function sampleBoard(id: string | null) {
  const match = id?.match(/^(easy|hard)-(\d{3})$/)
  if (!match) return null
  const tier = match[1] as Tier
  const index = Number(match[2]) - 1
  if (!pool[tier][index]) return null
  return {
    tier,
    day: new Date(epoch + dayMs * index).toISOString().slice(0, 10),
  }
}
