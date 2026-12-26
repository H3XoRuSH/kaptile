<script lang="ts">
  import {
    initial,
    move,
    undo,
    won,
    type Direction,
    type State,
  } from './lib/engine'
  import { tutorial as lessons, lessonHint } from './lib/levels'
  import { onMount } from 'svelte'
  import { MediaQuery } from 'svelte/reactivity'
  import {
    load,
    save,
    complete,
    streak,
    storageKey,
    merge,
    restore,
  } from './lib/storage'
  import {
    sampleBoard,
    today,
    nextReset,
    puzzle,
    tiers,
    names,
    entry,
    medal,
    both,
    shareText,
    type Tier,
    type Results,
  } from './lib/daily'
  import Board, { absorption, type Absorption } from './Board.svelte'
  import ByGab from './ByGab.svelte'

  const touch = new MediaQuery('(pointer: coarse), (hover: none)')

  const sample = import.meta.env.DEV
    ? sampleBoard(new URLSearchParams(location.search).get('sample'))
    : null
  const saved = sample ? { ...restore(null), tutorialCompleted: 3 } : load()
  let progress = $state.raw(saved)
  const firstDay = sample?.day ?? today()
  let day = $state(firstDay)
  let lesson = $state(
    saved.tutorialCompleted < 3 ? saved.tutorialCompleted + 1 : 0,
  )
  function firstTier(date: string): Tier {
    const results = progress.days[date]
    return results?.easy && !results.hard ? 'hard' : 'easy'
  }
  let tier = $state<Tier>(sample?.tier ?? firstTier(firstDay))
  let results = $derived<Results>(progress.days[day] ?? {})
  let run = $derived(streak(progress, day))
  let level = $derived(lesson ? lessons[lesson - 1] : puzzle(day, tier))
  let parked: Partial<Record<Tier, readonly State[]>> = {}
  function newBoard() {
    return [initial(level)]
  }
  let history = $state.raw<readonly State[]>(newBoard())
  let current = $derived(history[history.length - 1])
  let finished = $derived(won(level, current))
  let busy = $state(false)
  let bump = $state<Direction>()
  let generation = $state(0)
  let resetting = $state(false)
  let joining = $state<Absorption | null>(null)
  let hintState = $derived(joining ? history[history.length - 2] : current)
  let snapTimer: number
  let timer: number
  let modal: HTMLDialogElement
  let welcome: HTMLDialogElement
  let victory: HTMLDialogElement
  let game: HTMLElement
  const keys: Record<string, Direction> = {
    arrowup: 'up',
    arrowdown: 'down',
    arrowleft: 'left',
    arrowright: 'right',
    w: 'up',
    a: 'left',
    s: 'down',
    d: 'right',
  }
  const icons = {
    fire: 'M7 0h2v2h2v3h2v2h1v6h-2v2H4v-2H2V7h2V5h1v3h2ZM7 10v2H6v2h4v-3H9V9H7Z',
    share: 'M6 1h4v2h2v2h2v2h-4v4H6V7H2V5h2V3h2ZM1 9h3v4h8V9h3v6H1Z',
    help: 'M4 1h8v2h2v5h-2v2H9v1H6V8h3V6h2V4H5v2H2V3h2ZM6 13h3v3H6Z',
    undo: 'M7 1v4h5v1h2v2h1v5h-2v1H6v-2h6V8H7v4H5v-2H3V8H1V5h2V3h2V1Z',
    restart:
      'M7 1h5v1h2v2h1v7h-1v2h-2v1h-2v1H6v-1H4v-1H2v-3h3v1h1v1h5v-1h1V5h-1V4H7v1H6v1h2v2H1V1h2v2h2V2h2Z',
    close:
      'M2 2h3v2h2v2h2V4h2V2h3v3h-2v2h-2v2h2v2h2v3h-3v-2H9v-2H7v2H5v2H2v-3h2V9h2V7H4V5H2Z',
    next: 'M2 2h2v2h2v2h2v4H6v2H4v2H2v-4h2V6H2ZM9 2h2v2h2v2h2v4h-2v2h-2v2H9v-4h2V6H9Z',
  }

  function step(d: Direction) {
    if (
      rollover() ||
      busy ||
      finished ||
      welcome.open ||
      modal.open ||
      victory.open ||
      sharing.open
    )
      return
    clearTimeout(timer)
    resetting = false
    const result = move(level, current, d)
    const indirect = current.cluster.includes(result.state.head)
    if (result.moved) history = [...history, result.state]
    else bump = d
    busy = true
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    let delay = reduced ? 0 : 145
    if (!reduced && result.attached.length) {
      joining = indirect ? absorption.indirect : absorption.direct
      const snapAt = joining.delay + joining.duration
      snapTimer = window.setTimeout(() => (joining = null), snapAt)
      delay = snapAt + 120
    }
    if (result.won) {
      const updated = lesson
        ? {
            ...progress,
            tutorialCompleted: Math.max(progress.tutorialCompleted, lesson),
          }
        : complete(progress, day, tier, result.state.moves)
      progress = sample ? updated : save(updated)
    }
    timer = window.setTimeout(() => {
      busy = false
      bump = undefined
      if (result.won) victory.showModal()
    }, delay)
  }
  function reset(action: 'restart' | 'undo' | 'load', resume?: readonly State[]) {
    clearTimeout(timer)
    clearTimeout(snapTimer)
    joining = null
    bump = undefined
    busy = false
    sharing.close()
    victory.close()
    modal.close()
    game.focus({ preventScroll: true })
    if (action === 'restart') {
      if (!current.moves) return
      resetting = true
      history = newBoard()
      timer = window.setTimeout(() => (resetting = false), 220)
      return
    }
    resetting = false
    generation++
    history = action === 'undo' ? undo(history) : (resume ?? newBoard())
  }
  function park() {
    if (!lesson) parked[tier] = finished ? undefined : history
  }
  function introduce() {
    const flag = lesson ? 'seenTutorial' : 'seenDaily'
    if (sample || progress[flag]) return
    welcome.showModal()
    progress = save({ ...progress, [flag]: true })
  }
  function play(t: Tier) {
    if (rollover()) return
    park()
    lesson = 0
    tier = t
    reset('load', parked[t])
    introduce()
  }
  function tutorial(n: number) {
    park()
    lesson = n
    reset('load')
  }
  function rollover() {
    if (sample) return false
    const date = today()
    if (date === day) return false
    day = date
    parked = {}
    if (lesson) return false
    tier = firstTier(date)
    reset('load')
    return true
  }
  onMount(() => {
    let midnight: number
    function sync() {
      clearTimeout(midnight)
      rollover()
      const now = new Date()
      midnight = window.setTimeout(
        sync,
        Math.max(1, nextReset(now) - now.getTime()),
      )
    }
    function update(e: StorageEvent) {
      if (e.key === storageKey) progress = merge(progress, restore(e.newValue))
    }
    if (sample) return
    sync()
    introduce()
    document.addEventListener('visibilitychange', sync)
    window.addEventListener('focus', sync)
    window.addEventListener('storage', update)
    return () => {
      clearTimeout(midnight)
      clearTimeout(timer)
      clearTimeout(snapTimer)
      document.removeEventListener('visibilitychange', sync)
      window.removeEventListener('focus', sync)
      window.removeEventListener('storage', update)
    }
  })

  let sharing: HTMLDialogElement
  let copyArea: HTMLTextAreaElement
  let copied = $state('')
  function share() {
    if (sample || rollover()) return
    copied = ''
    sharing.showModal()
  }
  async function copy() {
    if (rollover()) return
    try {
      await navigator.clipboard.writeText(shareText(day, results))
      copied = 'Copied!'
    } catch {
      copyArea.focus()
      copyArea.select()
      copied = 'Select Copy on your device.'
    }
  }
  function keyboard(e: KeyboardEvent) {
    if (
      welcome.open ||
      sharing.open ||
      modal.open ||
      victory.open ||
      e.altKey ||
      e.shiftKey ||
      !(e.target instanceof HTMLElement) ||
      (e.target !== document.body && !game.contains(e.target)) ||
      e.target.isContentEditable ||
      e.target.matches('input,textarea,select')
    )
      return
    const k = e.key.toLowerCase()
    if ((e.metaKey || e.ctrlKey) && k !== 'z') return
    if (!Object.hasOwn(keys, k) && k !== 'z' && k !== 'r') return
    e.preventDefault()
    if (e.repeat) return
    if (k === 'z') reset('undo')
    else if (k === 'r') reset('restart')
    else step(keys[k])
  }
</script>

<svelte:window onkeydown={keyboard} />
{#snippet icon(name: keyof typeof icons)}
  <svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor">
    <path d={icons[name]} />
  </svg>
{/snippet}
<main bind:this={game} tabindex="-1">
  <header>
    <h1><img alt="Kaptile" src={`${import.meta.env.BASE_URL}kaptile.svg`} /></h1>
    <nav aria-label="Game menu">
      {#if !lesson && !sample}
        <button
          aria-label="Share results"
          title="Share results"
          onclick={share}
          disabled={busy || (!results.easy && !results.hard)}
        >
          {@render icon('share')}
        </button>
      {/if}
      <button
        aria-label="Help"
        title="Help"
        disabled={busy}
        onclick={() => modal.showModal()}
      >
        {@render icon('help')}
      </button>
    </nav>
  </header>
  {#if lesson}
    <div class="status">
      <span>
        Tutorial {lesson}/3
      </span>{#if progress.tutorialCompleted === 3}<button
          onclick={() => play(tier)}
        >
          Daily puzzles {@render icon('next')}
        </button>{/if}
    </div>
    <p class="hint" aria-live="polite">
      {#if lesson === 1 && !hintState.moves}
        {touch.current ? 'Swipe right' : 'Press Right or D'} to bring the eyes beside
        <span class="target">
          the <svg viewBox="0 0 100 100" role="img" aria-label="plus tile">
            <path d="M50 35v30M35 50h30" />
          </svg>
        </span>
      {:else}
        {lessonHint(level, hintState)}
      {/if}
    </p>
  {:else}
    <div class="status">
      {#if sample}<span>Preview · {level.id}</span>{:else}<time datetime={day}>
          {day}
        </time>{/if}
      <span class="streak" title="Finish both puzzles to extend your streak">
        {@render icon('fire')}{run} day{run === 1 ? '' : 's'}
      </span>
    </div>
    <section class="tiers" aria-label="Daily puzzles">
      {#each tiers as t}
        <button
          aria-pressed={tier === t}
          onclick={() => {
            if (t !== tier) play(t)
          }}
        >
          {names[t]}
          {#if results[t]}<span class="best">
              {medal(results[t]!, entry(day, t).par)}
              {results[t]}/{entry(day, t).par}
            </span>{/if}
        </button>
      {/each}
    </section>
  {/if}
  {#key generation}
    <Board {level} {history} {step} {bump} {joining} {resetting} />
  {/key}
  <section class="tools" aria-label="Game controls">
    <output>
      <b>{current.moves}</b>
      {current.moves === 1 ? 'move' : 'moves'}
    </output>
    <button
      disabled={!current.moves}
      onclick={() => reset('undo')}
      title={touch.current ? 'Undo' : 'Undo (Z)'}
    >
      {@render icon('undo')}Undo
    </button>
    <button
      disabled={!current.moves}
      onclick={() => reset('restart')}
      title={touch.current ? 'Restart' : 'Restart (R)'}
    >
      {@render icon('restart')}Restart
    </button>
  </section>
  <footer><ByGab /></footer>
</main>
<dialog class="welcome" bind:this={welcome} aria-labelledby="greeting">
  <h2 id="greeting">
    {lesson ? 'Welcome to Kaptile!' : 'Welcome to your first daily game!'}
  </h2>
  {#if lesson}
    <p>
      Only the tile with eyes can collect + tiles. Try three short puzzles to
      learn how to move the eyes and steer your shape.
    </p>
  {:else}
    <p>
      Play <span class="easy">Easy</span> and <span class="hard">Hard</span> in any
      order. Finish both to build your streak.
    </p>
    <p>
      Both puzzles reset at midnight each day in Manila.
    </p>
  {/if}
  <button class="primary" onclick={() => welcome.close()}>
    {lesson ? 'Start tutorial' : 'Play ' + names[tier]}
    {@render icon('next')}
  </button>
</dialog>
<dialog bind:this={modal} aria-label="Help">
  <header>
    <h2>How to play</h2>
    <button aria-label="Close help" onclick={() => modal.close()}>
      {@render icon('close')}
    </button>
  </header>
  <p>
    {touch.current ? 'Swipe to move.' : 'Move with arrows or WASD.'}
    {#if !touch.current}Z to undo, R to restart.{/if}
  </p>
  <p>
    Move toward a green tile to slide the eyes. Move toward empty space to
    shift the whole shape.
  </p>
  <p>
    Only the eyes collect adjacent + tiles. Collect them all and match the
    outline.
  </p>
  <p>
    Solve both before midnight in Manila to extend your streak.
  </p>
  <button class="primary" onclick={() => tutorial(1)}>Replay tutorial</button>
  {#if lesson && progress.tutorialCompleted === 3}
    <button onclick={() => play(tier)}>Back to daily puzzles</button>
  {/if}
</dialog>
<dialog
  bind:this={victory}
  aria-labelledby="success"
  oncancel={(e) => {
    e.preventDefault()
    reset('undo')
  }}
>
  <h2 id="success">
    {lesson
      ? 'Tutorial ' + lesson + ' complete'
      : medal(current.moves, level.par) + ' ' + names[tier] + ' complete'}
  </h2>
  <p>{current.moves} moves · Optimal {level.par}</p>
  {#if lesson}
    <button
      class="primary"
      onclick={() => (lesson < 3 ? tutorial(lesson + 1) : play(tier))}
    >
      {lesson < 3 ? 'Next lesson' : 'Daily puzzles'}
      {@render icon('next')}
    </button>
  {:else}
    {#if both(results)}
      <p class="streak">{@render icon('fire')}{run}-day streak</p>
    {:else}
      <button
        class="primary"
        onclick={() => play(tier === 'easy' ? 'hard' : 'easy')}
      >
        Play {tier === 'easy' ? 'Hard' : 'Easy'}
        {@render icon('next')}
      </button>
    {/if}
    {#if !sample}<button class={{ primary: both(results) }} onclick={share}>
        {@render icon('share')}Share results
      </button>{/if}
  {/if}
  <button onclick={() => reset('restart')}>{@render icon('restart')}Play again</button>
</dialog>
<dialog bind:this={sharing} aria-label="Share results">
  <header>
    <h2>Share results</h2>
    <button aria-label="Close results" onclick={() => sharing.close()}>
      {@render icon('close')}
    </button>
  </header>
  <textarea
    aria-label="Results"
    readonly
    rows="4"
    bind:this={copyArea}
    value={shareText(day, results)}
    onclick={() => copyArea.select()}></textarea>
  <button class="primary" onclick={copy}>Copy results</button>
  <div aria-live="polite">{copied}</div>
</dialog>
