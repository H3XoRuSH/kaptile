export const vectors = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
} as const
export type Direction = keyof typeof vectors
export type Level = {
  id: string
  width: number
  height: number
  walls: number[]
  start: number
  looseTiles: number[]
  goal: number[]
  par: number
}
export type State = {
  readonly head: number
  readonly cluster: readonly number[]
  readonly remaining: readonly number[]
  readonly moves: number
}

export function parse(id: string, map: string, par: number): Level {
  const rows = map.split('/')
  const width = rows[0].length
  if (!width || rows.some((r) => r.length !== width || /[^.P#ox]/.test(r)))
    throw Error('Invalid grid')
  const cells = (symbol: string) =>
    [...rows.join('')].flatMap((c, i) => (c === symbol ? [i] : []))
  if (cells('P').length !== 1) throw Error('Expected one start')
  return {
    id,
    width,
    height: rows.length,
    start: cells('P')[0],
    walls: cells('#'),
    looseTiles: cells('o'),
    goal: cells('x'),
    par,
  }
}

export function initial(level: Level): State {
  return {
    cluster: [level.start],
    remaining: level.looseTiles,
    moves: 0,
    head: level.start,
  }
}

export function adjacent(a: number, b: number, width: number) {
  return (
    Math.abs((a % width) - (b % width)) +
      Math.abs(Math.floor(a / width) - Math.floor(b / width)) ===
    1
  )
}

export function won(level: Level, state: State) {
  return (
    !state.remaining.length &&
    state.cluster.length === level.goal.length &&
    level.goal.every((c) => state.cluster.includes(c))
  )
}

export function move(level: Level, state: State, d: Direction) {
  const [dx, dy] = vectors[d]
  const { width, height, walls } = level
  const head = state.head + dx + dy * width
  const internal =
    adjacent(state.head, head, width) && state.cluster.includes(head)
  const cluster: number[] = internal ? [...state.cluster] : []
  if (!internal) {
    for (const c of state.cluster) {
      const x = (c % width) + dx
      const dest = c + dx + dy * width
      if (
        x < 0 ||
        x >= width ||
        dest < 0 ||
        dest >= width * height ||
        walls.includes(dest) ||
        state.remaining.includes(dest)
      )
        return { state, moved: false, attached: [], won: false }
      cluster.push(dest)
    }
  }
  // Both translation and an eye slide can bring the head beside loose tiles.
  const attached = state.remaining.filter((c) => adjacent(head, c, width))
  cluster.push(...attached)
  const remaining = attached.length
    ? state.remaining.filter((c) => !attached.includes(c))
    : state.remaining
  const next = { cluster, remaining, head, moves: state.moves + 1 }
  return {
    state: next,
    moved: true,
    attached,
    won: won(level, next),
  }
}

export function undo(history: readonly State[]) {
  return history.length > 1 ? history.slice(0, -1) : history
}
