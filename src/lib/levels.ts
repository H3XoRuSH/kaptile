import { parse, type Level, type State } from './engine'
export const tutorial = [
  parse('1', '...../.P.o./..xx./.....', 2),
  parse('2', '...../P.oo./.xxx./.....', 3),
  parse('3', '...../.P.o./...o./.xx../..x..', 6),
]

export function lessonHint(level: Level, state: State) {
  const { cluster, head, remaining } = state
  const { width, goal } = level
  if (!remaining.length) {
    const shift = Math.min(...goal) - Math.min(...cluster)
    if (!cluster.every((cell) => goal.includes(cell + shift)))
      return 'That shape won’t fit. Undo and approach the + from another side.'
    if (level.id === '1' && shift === width)
      return 'The eyes stayed put. Move down into the outline.'
    if (level.id === '2' && shift === width)
      return 'Move down into empty space to shift the whole shape.'
    if (
      level.id === '3' &&
      shift === 2 * width - 1 &&
      cluster.includes(head + width)
    )
      return 'Down slides the eyes. Down again moves the shape.'
    if (shift === -1 && cluster.includes(head - 1))
      return 'Left slides the eyes. Left again moves the shape.'
    return 'Fit the whole shape inside the dashed outline.'
  }
  if (level.id === '2' && !state.moves)
    return 'Move right. Watch which + the eyes collect.'
  if (level.id === '3' && !state.moves)
    return 'Build the corner shape. Start by approaching the top + from the left.'
  if (
    cluster.includes(head + 1) &&
    remaining.some((c) => c === head + 2 || c === head + 1 + width)
  )
    return level.id === '2'
      ? 'Only the eyes collect +. Move right to slide the eyes over.'
      : 'Move right to slide the eyes onto the next tile.'
  return 'Bring the eyes beside a + to collect it.'
}
