import type { Level } from './engine.ts'
import { route, type Node } from './solver.ts'

function shape(cells: readonly number[], w: number) {
  const min = Math.min(...cells),
    left = Math.min(...cells.map((c) => c % w))
  return cells
    .map((c) => c - left - (min - (min % w)))
    .sort((a, b) => a - b)
    .join(',')
}

// A reverse input may slide the eyes instead of reversing a translation.
// Kosaraju's algorithm groups only mutually reachable positions. Component
// IDs are topological, including one-way movement without a pickup.
export function components(nodes: Node[]) {
  const incoming = nodes.map((): number[] => [])
  nodes.forEach((node, i) => node.edges.forEach((j) => incoming[j].push(i)))
  const visited = new Uint8Array(nodes.length)
  const finish: number[] = []
  const stack = [0]
  while (stack.length) {
    const i = stack.pop()!
    if (i < 0) finish.push(~i)
    else if (!visited[i]) {
      visited[i] = 1
      stack.push(~i, ...nodes[i].edges)
    }
  }
  const ids = new Int32Array(nodes.length).fill(-1)
  const groups: {
    sample: number
    walks: Set<number>
    choices: Set<number>
    winning: boolean
    minDecisions: number
    forks: number
    deep: number
    depth: number
    flexibility: number
  }[] = []
  for (const i of finish.reverse()) {
    if (ids[i] >= 0) continue
    const id = groups.length
    groups.push({
      sample: i,
      walks: new Set(),
      choices: new Set(),
      winning: false,
      minDecisions: Infinity,
      forks: Infinity,
      deep: 0,
      depth: Infinity,
      flexibility: 0,
    })
    ids[i] = id
    const todo = [i]
    for (const k of todo)
      for (const j of incoming[k])
        if (ids[j] < 0) {
          ids[j] = id
          todo.push(j)
        }
  }
  nodes.forEach((n, i) =>
    n.edges.forEach((j) => {
      if (ids[i] === ids[j]) return
      const g = groups[ids[i]]
      if (n.state.remaining.length === nodes[j].state.remaining.length)
        g.walks.add(ids[j])
      else g.choices.add(ids[j])
    }),
  )
  return { ids, groups }
}

export function measure(level: Level, nodes: Node[], goal: number) {
  if (goal < 0) throw Error('No solution')
  const { ids, groups } = components(nodes)
  // An attractive trap has a shape that could still fit inside the target,
  // even though future collections or walls make a win impossible.
  function fits(cells: readonly number[]) {
    const w = level.width
    return level.goal.some((anchor) =>
      cells.every((c) => {
        const dx = (c % w) - (cells[0] % w),
          dy = Math.floor(c / w) - Math.floor(cells[0] / w)
        return (
          (anchor % w) + dx >= 0 &&
          (anchor % w) + dx < w &&
          level.goal.includes(anchor + dx + dy * w)
        )
      }),
    )
  }
  const stateOf = (id: number) => nodes[groups[id].sample].state
  const finishes = new Set(
    nodes.flatMap((n, i) =>
      !n.state.remaining.length &&
      level.goal.every((c) => n.state.cluster.includes(c))
        ? [ids[i]]
        : [],
    ),
  )
  const order = groups.map((_, i) => i).reverse()
  const plausible = groups.map((g) => fits(nodes[g.sample].state.cluster))
  // Every final eye position is acceptable. Work backwards, passing pickup
  // options through one-way walks without charging for navigation.
  const sequences = groups.map(() => new Set<string>())
  const successes = groups.map(() => new Set<string>())
  for (const i of order) {
    const g = groups[i],
      state = stateOf(i)
    if (!state.remaining.length) {
      sequences[i].add('')
      if (finishes.has(i)) {
        g.winning = true
        g.minDecisions = g.forks = g.depth = 0
        g.flexibility = 1
        successes[i].add('')
      }
    }
    for (const j of g.walks) {
      for (const k of groups[j].choices) g.choices.add(k)
      if (groups[j].winning && !state.remaining.length) {
        g.winning = true
        g.minDecisions = g.forks = g.depth = 0
        g.flexibility = 1
        successes[i].add('')
      }
    }
    const options = [...g.choices].filter((j) => plausible[j])
    const mistakes = options.filter((j) => !groups[j].winning)
    // A losing alternative can remain visually viable for this many further pickups.
    const horizon = Math.max(0, ...mistakes.map((j) => groups[j].deep))
    for (const j of g.choices) {
      const next = groups[j]
      if (plausible[j]) g.deep = Math.max(g.deep, 1 + next.deep)
      const batch =
        state.remaining
          .filter((c) => !stateOf(j).remaining.includes(c))
          .join(',') + ';'
      for (const seq of sequences[j]) sequences[i].add(batch + seq)
      if (!next.winning) continue
      for (const seq of successes[j]) successes[i].add(batch + seq)
      g.winning = true
      g.minDecisions = Math.min(
        g.minDecisions,
        next.minDecisions + Number(options.length > 1),
      )
      g.forks = Math.min(g.forks, next.forks + Number(mistakes.length > 0))
      g.depth = Math.min(g.depth, Math.max(horizon, next.depth))
      // Losing options contribute zero. Each winning destination gets one vote.
      g.flexibility += next.flexibility / options.length
    }
  }
  // Compare distinct silhouettes available at a winning position. The same
  // silhouette may be viable via a different pickup, so count it only once.
  let plausibleShapes = 0,
    viableShapes = 0
  const frontier = new Set([0])
  for (const i of frontier) {
    const all = new Set<string>(),
      viable = new Set<string>()
    for (const j of groups[i].choices) {
      if (!plausible[j]) continue
      const key = shape(stateOf(j).cluster, level.width)
      all.add(key)
      if (groups[j].winning) {
        viable.add(key)
        frontier.add(j)
      }
    }
    plausibleShapes += all.size
    viableShapes += viable.size
  }
  // Minimum eye work over ALL winning routes, including longer shortcuts
  // around a tricky pickup. Propagate zero/one costs through the raw graph.
  function requiredSlides(pickupsOnly: boolean) {
    const cost = new Int32Array(nodes.length).fill(nodes.length)
    cost[0] = 0
    const queue = [0]
    let best = nodes.length
    for (const i of queue) {
      const a = nodes[i].state
      if (cost[i] >= best) continue
      if (!a.remaining.length && level.goal.every((c) => a.cluster.includes(c)))
        best = cost[i]
      for (const j of nodes[i].edges) {
        if (!groups[ids[j]].winning) continue
        const b = nodes[j].state
        const slide =
          a.cluster.includes(b.head) &&
          (!pickupsOnly || a.remaining.length !== b.remaining.length)
        const value = cost[i] + Number(slide)
        if (value < cost[j]) {
          cost[j] = value
          queue.push(j)
        }
      }
    }
    return best
  }
  const path = route(nodes, goal)
  let prev = 0,
    lastPickup = 0,
    choices = 0,
    traps = 0,
    ambiguous = 0,
    delayed = 0,
    constrained = 0,
    walk = 0,
    longestWalk = 0,
    turns = 0,
    slides = 0,
    indirect = 0,
    attachments = 0
  const shapes = new Set<string>(),
    finals = new Set<string>()
  for (const i of order) {
    const s = stateOf(i)
    const key = shape(s.cluster, level.width)
    shapes.add(key)
    if (!s.remaining.length) finals.add(key)
  }
  for (const i of path) {
    if (nodes[prev].edges.length <= 2) constrained++
    if (prev && nodes[i].direction !== nodes[prev].direction) turns++
    const slide = nodes[prev].state.cluster.includes(nodes[i].state.head)
    if (slide) slides++
    if (nodes[i].state.remaining.length < nodes[prev].state.remaining.length) {
      if (slide) indirect++
      attachments++
      const options = groups[ids[lastPickup]].choices
      lastPickup = i
      if (options.size > 1) {
        choices += options.size
        for (const j of options)
          if (!groups[j].winning) {
            traps++
            if (plausible[j]) {
              ambiguous++
              if (groups[j].deep) delayed++
            }
          }
      }
      walk = 0
    } else longestWalk = Math.max(longestWalk, ++walk)
    prev = i
  }
  return {
    optimal: path.length,
    states: nodes.length,
    components: groups.length,
    decisions: groups[0].minDecisions,
    forks: groups[0].forks,
    depth: groups[0].depth,
    flexibility: groups[0].flexibility,
    plausibleShapes,
    viableShapes,
    delayed,
    requiredSlides: requiredSlides(false),
    requiredIndirect: requiredSlides(true),
    slides,
    indirect,
    attachments,
    choices,
    traps,
    ambiguous,
    orders: sequences[0].size,
    winningOrders: successes[0].size,
    shapes: shapes.size,
    finalShapes: finals.size,
    turns,
    constrained,
    longestWalk,
  }
}
export type Metrics = ReturnType<typeof measure>

// Frozen calibration from scripts/calibrate.ts. Each continuous signal gets
// one unit at its pooled 90th percentile. Head involvement is a small bonus.
export const tuning = {
  profileShare: 0.24,
  caps: {
    decisions: 4,
    forks: 3,
    depth: 3,
    risk: Math.log2(36),
    order: 4.285402218862249,
    shape: 0.5,
    head: 1,
  },
  weights: {
    decisions: 1,
    forks: 1,
    depth: 1,
    risk: 1,
    order: 1,
    shape: 1,
    head: 0.3,
  },
  easy: {
    min: 38,
    max: 52,
    decisions: 2,
    forks: 1,
    depth: 1,
    flexibility: 1 / 6,
    moves: 15,
    walk: 5,
  },
  hard: { min: 81, max: 94, forks: 3, depth: 3, order: 2, moves: 20, walk: 6 },
}
export function signals(m: Metrics) {
  return {
    decisions: m.decisions,
    forks: m.forks,
    depth: m.depth,
    risk: -Math.log2(m.flexibility),
    order: Math.log2(m.orders / m.winningOrders),
    shape: m.plausibleShapes ? 1 - m.viableShapes / m.plausibleShapes : 0,
    head: Number(m.requiredIndirect > 0),
  }
}
export function evaluate(m: Metrics, config = tuning) {
  const values = signals(m)
  const { weights, caps, easy, hard } = config
  const keys = Object.keys(values) as (keyof typeof values)[]
  const total = keys.reduce((s, k) => s + weights[k], 0)
  const points = {} as typeof values
  let sum = 0
  for (const k of keys) {
    const value = (100 * weights[k] * Math.min(1, values[k] / caps[k])) / total
    sum += value
    points[k] = Math.round(value * 100) / 100
  }
  const score = Math.round(sum)
  let tier: 'easy' | 'hard' | null = null
  if (
    score >= easy.min &&
    score <= easy.max &&
    m.decisions >= easy.decisions &&
    m.forks >= easy.forks &&
    m.depth >= easy.depth &&
    m.flexibility >= easy.flexibility &&
    m.optimal <= easy.moves &&
    m.longestWalk <= easy.walk
  )
    tier = 'easy'
  if (
    score >= hard.min &&
    score <= hard.max &&
    m.forks >= hard.forks &&
    m.depth >= hard.depth &&
    values.order >= hard.order &&
    m.optimal <= hard.moves &&
    m.longestWalk <= hard.walk
  )
    tier = 'hard'
  return { score, points, tier }
}
