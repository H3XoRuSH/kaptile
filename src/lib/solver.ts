import {
  adjacent,
  initial,
  move,
  vectors,
  type Direction,
  type State,
  type Level,
} from './engine.ts'

export type Node = {
  state: State
  parent: number
  direction?: Direction
  edges: number[]
}
const directions = Object.keys(vectors) as Direction[]
const numeric = (a: number, b: number) => a - b
function key(s: State) {
  return (
    s.cluster.toSorted(numeric).join(',') +
    '|' +
    s.remaining.toSorted(numeric).join(',') +
    '|' +
    s.head
  )
}

// Solving stops at the first win. Authoring exhausts the same search so we
// can compare every irreversible choice, including moves off the best path.
export function search(
  level: Level,
  exhaustive: boolean,
  limit = 100000,
  ms = 3000,
) {
  if (limit < 1) return null
  const end = performance.now() + ms
  const start = initial(level)
  const nodes: Node[] = [{ state: start, parent: -1, edges: [] }]
  const seen = new Map([[key(start), 0]])
  let goal = -1
  for (let i = 0; i < nodes.length; i++) {
    if (performance.now() >= end) return null
    const node = nodes[i]
    for (const direction of directions) {
      const result = move(level, node.state, direction)
      if (!result.moved) continue
      const id = key(result.state)
      let index = seen.get(id)
      if (index === undefined) {
        if (nodes.length >= limit) return null
        index = nodes.length
        seen.set(id, index)
        nodes.push({ state: result.state, parent: i, direction, edges: [] })
      }
      node.edges.push(index)
      if (result.won) {
        if (goal < 0) goal = index
        if (!exhaustive) return { nodes, goal }
      }
    }
  }
  return { nodes, goal }
}

export function route(nodes: Node[], goal: number) {
  const path: number[] = []
  for (let i = goal; i > 0; i = nodes[i].parent) path.push(i)
  return path.reverse()
}

export function solve(level: Level, limit = 100000, ms = 3000) {
  const graph = search(level, false, limit, ms)
  if (!graph) return { status: 'BUDGET_EXCEEDED' } as const
  if (graph.goal < 0) return { status: 'UNSOLVABLE' } as const
  const path = route(graph.nodes, graph.goal).map(
    (i) => graph.nodes[i].direction!,
  )
  return { status: 'SOLVED', path } as const
}

export function validate(l: Level) {
  const { width, height, walls, start, looseTiles, goal } = l
  const cells = [start, ...walls, ...looseTiles, ...goal]
  if (
    ![width, height].every((n) => Number.isInteger(n) && n > 0) ||
    new Set(cells).size !== cells.length ||
    cells.some((c) => !Number.isInteger(c) || c < 0 || c >= width * height) ||
    looseTiles.some((c) => adjacent(c, start, width)) ||
    goal.length !== looseTiles.length + 1
  )
    throw Error('Invalid layout ' + l.id)
  const connected = new Set([goal[0]])
  for (const c of connected)
    for (const g of goal) if (adjacent(c, g, width)) connected.add(g)
  if (connected.size !== goal.length) throw Error('Disconnected exit')
  const solution = solve(l)
  if (solution.status !== 'SOLVED') throw Error(solution.status)
  if (l.par !== solution.path.length) throw Error('Incorrect par ' + l.id)
  return solution.path
}
