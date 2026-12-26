import { adjacent, type Level } from './engine.ts'
import { search, validate } from './solver.ts'
import { measure, evaluate, tuning } from './evaluate.ts'

export function randomSource(seed: number) {
  return (max: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor((seed / 4294967296) * max)
  }
}

export function encode(l: Level) {
  return Array.from({ length: l.height }, (_, y) =>
    Array.from({ length: l.width }, (_, x) => {
      const c = y * l.width + x
      return c === l.start
        ? 'P'
        : l.looseTiles.includes(c)
          ? 'o'
          : l.goal.includes(c)
            ? 'x'
            : l.walls.includes(c)
              ? '#'
              : '.'
    }).join(''),
  ).join('/')
}

// Ignore walls as well, so superficial wall changes cannot repackage a board.
export function signature(l: Level) {
  const cells = [l.start, ...l.looseTiles, ...l.goal]
  return Array.from({ length: 8 }, (_, k) =>
    cells
      .map((c, i) => {
        const x = (c % l.width) - (l.start % l.width),
          y = Math.floor(c / l.width) - Math.floor(l.start / l.width)
        const a = (k & 1 ? -1 : 1) * x,
          b = (k & 2 ? -1 : 1) * y
        return (
          (i <= l.looseTiles.length ? 'o' : 'x') +
          (k & 4 ? [b, a] : [a, b]).join(',')
        )
      })
      .sort()
      .join(';'),
  ).sort()[0]
}

type Random = ReturnType<typeof randomSource>
export function drawCandidate(
  random: Random,
  hard: boolean,
  limit = 12000,
  select = false,
) {
  const width = hard ? 6 : 5 + Number(random(4) === 0)
  const count = hard ? 5 + Number(random(4) === 0) : 3 + Number(random(3) === 0)
  const cells = Array.from({ length: width ** 2 }, (_, i) => i)
  const draw = () => cells.splice(random(cells.length), 1)[0]
  const start = draw()
  const looseTiles = Array.from({ length: count }, draw).sort((a, b) => a - b)
  if (looseTiles.some((c) => adjacent(start, c, width))) return null
  const walls = Array.from(
    { length: hard ? 3 + random(5) : 1 + random(4) },
    draw,
  )
  const l: Level = {
    id: 'candidate',
    start,
    looseTiles,
    width,
    height: width,
    walls,
    goal: [],
    par: 0,
  }
  // Reject sealed-off empty pockets that would only clutter the board.
  const open = new Set([start])
  for (const c of open)
    for (const n of [c - 1, c + 1, c - width, c + width]) {
      if (
        n >= 0 &&
        n < width ** 2 &&
        adjacent(c, n, width) &&
        !walls.includes(n)
      )
        open.add(n)
    }
  if (open.size + walls.length !== width ** 2) return null
  const graph = search(l, true, limit, Infinity)
  if (!graph) return null
  // The goal never blocks a move. Search once before placing it and sample
  // reachable full clusters disjoint from the initial tiles.
  // A silhouette accepts any eye position. Only its first BFS visit gives par.
  const seenGoals = new Set<string>()
  const targets: number[] = []
  for (const [i, { state: s }] of graph.nodes.entries()) {
    if (s.remaining.length || !s.cluster.every((c) => cells.includes(c)))
      continue
    const key = s.cluster.toSorted((a, b) => a - b).join(',')
    if (seenGoals.has(key)) continue
    seenGoals.add(key)
    targets.push(i)
  }
  if (!targets.length) return null
  for (let attempt = 0; attempt < 6 && targets.length; attempt++) {
    const [goal] = targets.splice(random(targets.length), 1)
    const end = graph.nodes[goal].state
    l.goal = [...end.cluster]
    l.par = end.moves
    if (select && l.par > (hard ? tuning.hard : tuning.easy).moves) continue
    const metrics = measure(l, graph.nodes, goal)
    const result = evaluate(metrics)
    if (!select || result.tier === (hard ? 'hard' : 'easy'))
      return { level: l, metrics, ...result }
  }
  return null
}
export function candidate(random: Random, hard: boolean, limit = 12000) {
  return drawCandidate(random, hard, limit, true)
}

export function profile({
  tier,
  metrics: m,
}: Pick<NonNullable<ReturnType<typeof candidate>>, 'tier' | 'metrics'>) {
  return [
    tier,
    m.decisions,
    m.forks,
    m.depth,
    m.winningOrders,
    m.requiredIndirect,
  ].join(':')
}
export function generate(count: number, seed = 20261226) {
  const random = randomSource(seed)
  const seen = new Set<string>()
  type Item = NonNullable<ReturnType<typeof candidate>>
  const pools: { easy: Item[]; hard: Item[] } = { easy: [], hard: [] }
  const buckets = new Map<string, number>()
  for (let attempts = 1; attempts <= count * 2000; attempts++) {
    const item = candidate(
      random,
      pools.hard.length < pools.easy.length || pools.easy.length === count,
    )
    if (!item || !item.tier) continue
    const { tier, level } = item
    if (pools[tier].length >= count) continue
    const key = signature(level)
    const bucket = profile(item)
    if (pools[tier].length && profile(pools[tier].at(-1)!) === bucket) continue
    if (
      seen.has(key) ||
      (buckets.get(bucket) ?? 0) >= Math.ceil(count * tuning.profileShare)
    )
      continue
    validate(level)
    seen.add(key)
    buckets.set(bucket, (buckets.get(bucket) ?? 0) + 1)
    level.id = tier + '-' + String(pools[tier].length + 1).padStart(3, '0')
    pools[tier].push(item)
    if (pools.easy.length === count && pools.hard.length === count)
      return { pools, attempts }
  }
  throw Error('Could not fill pool with current thresholds')
}
