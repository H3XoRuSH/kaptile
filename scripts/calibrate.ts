import { drawCandidate, randomSource, profile } from '../src/lib/generator.ts'
import { evaluate, signals, tuning, type Metrics } from '../src/lib/evaluate.ts'

function sample(hard: boolean) {
  const r = randomSource(7401 + Number(hard))
  const rows: Metrics[] = []
  while (rows.length < 1000) {
    const draw = drawCandidate(r, hard)
    if (draw) rows.push(draw.metrics)
  }
  return rows
}
function percentile(rows: Metrics[], fn: (m: Metrics) => number, p: number) {
  return rows.map(fn).sort((a, b) => a - b)[
    Math.ceil((rows.length * p) / 100) - 1
  ]
}
const easy = sample(false),
  hard = sample(true)
const caps = { ...tuning.caps }
for (const key of Object.keys(caps) as (keyof typeof caps)[]) {
  if (key !== 'head')
    caps[key] = percentile([...easy, ...hard], (m) => signals(m)[key], 90)
}
const score = (m: Metrics) => evaluate(m, { ...tuning, caps }).score
const e = (fn: (m: Metrics) => number, p: number) => percentile(easy, fn, p)
const h = (fn: (m: Metrics) => number, p: number) => percentile(hard, fn, p)
const calibrated = {
  caps,
  weights: tuning.weights,
  easy: {
    min: e(score, 50),
    max: e(score, 75),
    decisions: e((m) => m.decisions, 50),
    forks: e((m) => m.forks, 50),
    depth: e((m) => m.depth, 50),
    flexibility: e((m) => m.flexibility, 30),
    moves: e((m) => m.optimal, 70),
    walk: e((m) => m.longestWalk, 70),
  },
  hard: {
    min: h(score, 70),
    max: h(score, 95),
    forks: h((m) => m.forks, 75),
    depth: h((m) => m.depth, 50),
    order: h((m) => signals(m).order, 25),
    moves: h((m) => m.optimal, 60),
    walk: h((m) => m.longestWalk, 70),
  },
}
function largestShare(rows: Metrics[], tier: 'easy' | 'hard') {
  const counts = new Map<string, number>()
  const accepted = rows.filter(
    (m) => evaluate(m, { ...calibrated, profileShare: 1 }).tier === tier,
  )
  for (const metrics of accepted) {
    const key = profile({ metrics, tier })
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return Math.max(...counts.values()) / accepted.length
}
const profileShare =
  Math.round(
    100 * Math.max(largestShare(easy, 'easy'), largestShare(hard, 'hard')),
  ) / 100
console.log(JSON.stringify({ profileShare, ...calibrated }, null, 2))
