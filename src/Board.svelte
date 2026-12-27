<script module lang="ts">
  export const absorption = {
    direct: { kind: 'direct', delay: 140 + 60, duration: 400 },
    indirect: { kind: 'indirect', delay: 200 + 240, duration: 400 },
  } as const
  export type Absorption = (typeof absorption)[keyof typeof absorption]
</script>

<script lang="ts">
  import { outline } from './lib/outline'
  import { vectors, type State, type Direction, type Level } from './lib/engine'
  let {
    level,
    history,
    step,
    bump,
    joining,
    resetting,
  }: {
    level: Level
    history: readonly State[]
    step: (d: Direction) => void
    joining: Absorption | null
    resetting: boolean
    bump?: { dir: Direction; id: number }
  } = $props()
  let state = $derived(history[history.length - 1])
  // Hold the old perimeter during translation, then reveal the joined shape.
  let cluster = $derived(
    joining
      ? state.cluster.slice(0, history[history.length - 2].cluster.length)
      : state.cluster,
  )
  let w = $derived(level.width)
  // Grow the new outline from each shared edge, in the body's SVG coordinates.
  let joins = $derived.by(() => {
    if (!joining) return []
    return state.cluster.slice(cluster.length).map((cell) => {
      const source = state.head
      const dx = (source % w) - (cell % w)
      const dy = Math.floor(source / w) - Math.floor(cell / w)
      return {
        cell,
        dx,
        dy,
        x: 100 * ((cell % w) - (cluster[0] % w)) + 50 + dx * 55,
        y:
          100 * (Math.floor(cell / w) - Math.floor(cluster[0] / w)) +
          50 +
          dy * 55,
      }
    })
  })
  let nudge = $derived(bump ? vectors[bump.dir] : [0, 0])
  let board: HTMLDivElement | undefined
  $effect(() => {
    if (!bump || !board) return
    for (const anim of board.getAnimations({ subtree: true })) {
      if (
        anim instanceof CSSAnimation &&
        (anim.animationName === 'push-body' ||
          anim.animationName === 'push-face')
      ) {
        anim.currentTime = 0
        anim.play()
      }
    }
  })
  // A tile's original cell identifies it through every translation.
  let tiles = $derived.by(() => {
    const ids = [level.start]
    for (let i = 1; i < history.length; i++)
      ids.push(...history[i].cluster.slice(history[i - 1].cluster.length))
    return [level.start, ...level.looseTiles].map((id) => {
      const index = ids.indexOf(id)
      const cell = index < 0 ? id : state.cluster[index]
      return {
        id,
        cell,
        active: index >= 0 && index < cluster.length,
        join: joins.find((join) => join.cell === cell),
      }
    })
  })
  let drag: { x: number; y: number; id: number } | undefined
  function down(e: PointerEvent & { currentTarget: HTMLElement }) {
    if (!e.isPrimary || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY }
  }
  function swipe(e: PointerEvent, end = false) {
    if (!drag || drag.id !== e.pointerId) return
    const x = e.clientX - drag.x,
      y = e.clientY - drag.y
    if (Math.max(Math.abs(x), Math.abs(y)) >= 24) {
      drag = undefined
      step(
        Math.abs(x) > Math.abs(y)
          ? x > 0
            ? 'right'
            : 'left'
          : y > 0
            ? 'down'
            : 'up',
      )
    } else if (end) {
      drag = undefined
    }
  }
</script>

<div
  class={['tray', { resetting }]}
  role="img"
  aria-label={'Puzzle board, ' +
    state.remaining.length +
    ' loose tiles remaining'}
  onpointerdown={down}
  onpointermove={(e) => swipe(e)}
  onpointerup={(e) => swipe(e, true)}
  onpointercancel={() => (drag = undefined)}
>
  <div
    bind:this={board}
    class="board"
    style:--absorb-delay={joining && joining.delay + 'ms'}
    style:--absorb-duration={joining && joining.duration + 'ms'}
    style:--w={w}
    style:--h={level.height}
    style:--nx={nudge[0]}
    style:--ny={nudge[1]}
  >
    {#each Array(w * level.height) as _, i}
      <div class={['floor', { wall: level.walls.includes(i) }]}></div>
    {/each}
    <svg
      class="exit"
      viewBox={'0 0 ' + 100 * w + ' ' + 100 * level.height}
      aria-hidden="true"
    >
      <path d={outline(level.goal, w)} />
    </svg>
    {#each tiles as tile (tile.id)}
      <div
        class="piece"
        style:transform={'translate(' +
          100 * (tile.cell % w) +
          '%,' +
          100 * Math.floor(tile.cell / w) +
          '%)'}
      >
        <div
          class={['tile', { active: tile.active, bump: bump && tile.active }]}
        >
          {#if tile.id === level.start}
            <svg class="body" viewBox="0 0 100 100" aria-hidden="true">
              <path d={outline(cluster, w, cluster[0])} />
              {#if joins.length}
                <clipPath id="joining-edges">
                  {#each joins as join (join.cell)}
                    <circle class="growth" cx={join.x} cy={join.y} r="0" />
                  {/each}
                </clipPath>
                <path
                  clip-path="url(#joining-edges)"
                  d={outline(state.cluster, w, cluster[0])}
                />
              {/if}
            </svg>
          {:else}
            <div
              class={['pickup', { collecting: tile.join }]}
              style:--pull-x={tile.join && tile.join.dx * 42 + '%'}
              style:--pull-y={tile.join && tile.join.dy * 42 + '%'}
            >
              <svg viewBox="0 0 100 100" aria-hidden="true">
                <path d="M50 35v30M35 50h30" />
              </svg>
            </div>
          {/if}
          {#if tile.cell !== state.head}
            <div class="dimple"></div>
          {/if}
        </div>
      </div>
    {/each}
    <div
      class={['piece face', { sliding: joining?.kind === 'indirect' }]}
      style:transform={'translate(' +
        100 * (state.head % w) +
        '%,' +
        100 * Math.floor(state.head / w) +
        '%)'}
    >
      <svg
        class={{ bump: Boolean(bump) }}
        viewBox="0 0 100 100"
        aria-hidden="true"
      >
        <path
          class="eyes"
          d={bump ? 'M33 43l10 7-10 7M67 43l-10 7 10 7' : 'M39 42v16M61 42v16'}
        />
      </svg>
    </div>
  </div>
</div>
