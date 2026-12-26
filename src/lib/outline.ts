// Trace exposed edges clockwise in 100-unit cells. Keep the filled side on
// the right, including at vertices where two corners touch diagonally.
const steps = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
] as const
type Edge = { x: number; y: number; d: number }

export function outline(cells: readonly number[], width: number, anchor = 0) {
  const edges: Edge[] = []
  for (const cell of cells) {
    const col = cell % width
    const x = col - (anchor % width)
    const y = Math.floor(cell / width) - Math.floor(anchor / width)
    if (!cells.includes(cell - width)) edges.push({ x, y, d: 0 })
    if (col === width - 1 || !cells.includes(cell + 1))
      edges.push({ x: x + 1, y, d: 1 })
    if (!cells.includes(cell + width)) edges.push({ x: x + 1, y: y + 1, d: 2 })
    if (!col || !cells.includes(cell - 1)) edges.push({ x, y: y + 1, d: 3 })
  }
  const pending = new Set(edges)
  let path = ''
  for (const first of edges) {
    if (!pending.has(first)) continue
    let edge = first
    let start = true
    do {
      pending.delete(edge)
      const [dx, dy] = steps[edge.d]
      const x = edge.x + dx,
        y = edge.y + dy
      const outgoing = edges.filter((e) => e.x === x && e.y === y)
      const next = outgoing.find((e) => e.d === (edge.d + 1) % 4) ?? outgoing[0]
      if (next.d !== edge.d) {
        const [nx, ny] = steps[next.d]
        // Intersect the two inset edges and round their common vertex.
        const cx = x * 100 - (dy + ny) * 5,
          cy = y * 100 + (dx + nx) * 5
        const r = dx * ny - dy * nx > 0 ? 17 : 12
        path += (start ? 'M' : 'L') + (cx - dx * r) + ' ' + (cy - dy * r)
        path += 'Q' + cx + ' ' + cy + ' ' + (cx + nx * r) + ' ' + (cy + ny * r)
        start = false
      }
      edge = next
    } while (edge !== first)
    path += 'Z'
  }
  return path
}
