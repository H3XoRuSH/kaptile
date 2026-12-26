import { readFileSync, writeFileSync } from 'node:fs'
import { generate, encode } from '../src/lib/generator.ts'
import { parse } from '../src/lib/engine.ts'
import { search } from '../src/lib/solver.ts'
import { measure, evaluate, tuning, type Metrics } from '../src/lib/evaluate.ts'

const count = 730
const { pools, attempts } = generate(count)
type Item = (typeof pools.easy)[number]
function pack({ level }: Item) {
  return { map: encode(level), par: level.par }
}
function rationale({ tier, metrics: m }: Item) {
  const band = tuning[tier!]
  return (
    tier +
    ' ' +
    band.min +
    '-' +
    band.max +
    ' / ' +
    (tier === 'easy'
      ? m.decisions +
        ' choices with ' +
        (100 * m.flexibility).toFixed(1) +
        '% modeled success'
      : m.forks +
        ' traps on separate stages with ' +
        m.depth +
        ' pickups of foresight')
  )
}
const rows = [...pools.easy, ...pools.hard].map((item) => ({
  id: item.level.id,
  preview: '/?sample=' + item.level.id,
  score: item.score,
  rationale: rationale(item),
  ...item.metrics,
  ...Object.fromEntries(
    Object.entries(item.points).map(([k, v]) => [k + 'Points', v]),
  ),
  map: encode(item.level),
}))
const report = [
  '# Puzzle difficulty audit',
  '',
  'The new pool contains 730 boards per tier from ' +
    attempts +
    ' layout draws. The comparison uses the same evaluator on every old and new board. Values are means except the final two columns. See the [metric guide](difficulty.md) and [per-board diagnostics](difficulty.csv).',
  '',
  '| Pool | Score | Moves | Decisions | Forks | Depth | Modeled success | Longest walk | Under 14 moves | Pass current tier |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
]
function row(values: (number | string)[]) {
  report.push('| ' + values.join(' | ') + ' |')
}
const legacy = JSON.parse(readFileSync('src/lib/legacy.json', 'utf8'))
for (const tier of ['easy', 'hard'] as const) {
  const old: Metrics[] = legacy[tier].map(
    ({ map, par }: { map: string; par: number }) => {
      const l = parse(tier, map, par)
      const g = search(l, true, 12000, Infinity)!
      return measure(l, g.nodes, g.goal)
    },
  )
  for (const [name, metrics] of Object.entries({
    old,
    new: pools[tier].map((i) => i.metrics),
  })) {
    const mean = (fn: (m: Metrics) => number) =>
      (metrics.reduce((sum, m) => sum + fn(m), 0) / metrics.length).toFixed(2)
    row([
      name + ' ' + tier,
      mean((m) => evaluate(m).score),
      mean((m) => m.optimal),
      mean((m) => m.decisions),
      mean((m) => m.forks),
      mean((m) => m.depth),
      mean((m) => 100 * m.flexibility) + '%',
      mean((m) => m.longestWalk),
      metrics.filter((m) => m.optimal < 14).length,
      metrics.filter((m) => evaluate(m).tier === tier).length,
    ])
  }
}
report.push(
  '',
  '## Playtest sample',
  '',
  'Open the preview paths on the local development server. Each tier includes five score percentiles and its shortest puzzle. Shape and order counts show viable / possible. Head means a pickup by sliding the eyes is mandatory. Modeled success assumes uniform choice among plausible outcomes.',
  '',
  '| Rank | Preview | Score | Moves | Decisions | Forks | Depth | Shapes | Orders | Head | Why it qualifies |',
  '|---|---|---:|---:|---:|---:|---:|---:|---:|---|---|',
)
for (const items of Object.values(pools)) {
  const sorted = items.toSorted((a, b) => a.score - b.score)
  for (const q of [0, 25, 50, 75, 100, -1]) {
    const item =
      q < 0
        ? items.reduce((a, b) => (a.level.par <= b.level.par ? a : b))
        : sorted[Math.floor(((count - 1) * q) / 100)]
    const m = item.metrics
    row([
      q < 0 ? 'Shortest' : q + '%',
      '/?sample=' + item.level.id,
      item.score,
      m.optimal,
      m.decisions,
      m.forks,
      m.depth,
      m.viableShapes + '/' + m.plausibleShapes,
      m.winningOrders + '/' + m.orders,
      m.requiredIndirect ? 'Yes' : 'No',
      rationale(item),
    ])
  }
}
writeFileSync(
  'src/lib/pool.json',
  JSON.stringify(
    { easy: pools.easy.map(pack), hard: pools.hard.map(pack) },
    null,
    2,
  ) + '\n',
)
writeFileSync(
  'docs/difficulty.csv',
  [
    Object.keys(rows[0]).join(','),
    ...rows.map((row) => Object.values(row).join(',')),
  ].join('\n') + '\n',
)
writeFileSync('docs/calibration.md', report.join('\n') + '\n')
