<script lang="ts">
  import { onDestroy, onMount, type Snippet } from 'svelte'

  export const DURATION = 600
  const CANCEL_ANNOUNCE_MS = 300
  const RETRACT_EASE = '180ms cubic-bezier(0.23, 1, 0.32, 1)'

  let {
    label,
    holdingLabel,
    accessibleLabel,
    dialogTitle,
    dialogBody,
    confirmButtonLabel,
    disabled = false,
    title = '',
    onconfirm,
    glyph,
  }: {
    label: string
    holdingLabel: string
    accessibleLabel: string
    dialogTitle: string
    dialogBody: string
    confirmButtonLabel: string
    disabled?: boolean
    title?: string
    onconfirm?: () => void | Promise<void>
    glyph?: Snippet
  } = $props()

  const uid = Math.random().toString(36).slice(2, 9)
  const descId = `hold-desc-${uid}`
  const dialogTitleId = `hold-dialog-${uid}`

  type Status = 'idle' | 'holding'
  type InputMode = 'pointer' | 'keyboard' | 'dialog'

  let status = $state<Status>('idle')
  let inputMode = $state<InputMode>('pointer')
  let pending = $state(false)
  let announcement = $state('')

  let buttonEl: HTMLButtonElement
  let fillBgEl: HTMLSpanElement
  let fillLabelEl: HTMLSpanElement
  let confirmDialog: HTMLDialogElement

  let holdTimer: number | undefined
  let holdStartedAt = 0
  let pointerId: number | null = null
  let inBounds = false
  let confirmedThisPress = false
  let activeKey: string | null = null
  let suppressNextClick = false

  function reducedMotion() {
    return matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  function skipMotion() {
    return inputMode === 'keyboard' || reducedMotion()
  }

  function setFill(mode: 'empty' | 'filling' | 'retracting' | 'full') {
    const els = [fillBgEl, fillLabelEl]
    if (!els[0] || !els[1]) return
    if (mode === 'empty') {
      for (const el of els) {
        el.style.setProperty('--clip-transition', 'clip-path 0ms linear')
        el.style.clipPath = 'inset(0 100% 0 0)'
      }
      return
    }
    if (mode === 'full') {
      for (const el of els) {
        el.style.setProperty('--clip-transition', 'clip-path 0ms linear')
        el.style.clipPath = 'inset(0)'
      }
      return
    }
    if (mode === 'filling') {
      for (const el of els) {
        el.style.setProperty('--clip-transition', 'clip-path 0ms linear')
        el.style.clipPath = 'inset(0 100% 0 0)'
      }
      void fillBgEl.offsetWidth
      for (const el of els) {
        el.style.setProperty(
          '--clip-transition',
          `clip-path ${DURATION}ms linear`,
        )
        el.style.clipPath = 'inset(0)'
      }
      return
    }
    const clipTransition = skipMotion()
      ? 'clip-path 0ms linear'
      : `clip-path ${RETRACT_EASE}`
    for (const el of els) {
      el.style.setProperty('--clip-transition', clipTransition)
      el.style.clipPath = 'inset(0 100% 0 0)'
    }
  }

  function attachGlobalListeners() {
    window.addEventListener('blur', onWindowBlur)
    document.addEventListener('visibilitychange', onVisibilityChange)
    window.addEventListener('keydown', onWindowKeydown, { capture: true })
    if (pointerId !== null) {
      document.addEventListener('scroll', onDocumentScroll, {
        capture: true,
        passive: true,
      })
    }
  }

  function detachGlobalListeners() {
    window.removeEventListener('blur', onWindowBlur)
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener('keydown', onWindowKeydown, { capture: true })
    document.removeEventListener('scroll', onDocumentScroll, { capture: true })
  }

  function clearHoldTimer() {
    if (holdTimer !== undefined) {
      clearTimeout(holdTimer)
      holdTimer = undefined
    }
  }

  function startHold(mode: 'pointer' | 'keyboard') {
    if (disabled || pending || confirmedThisPress) return
    clearHoldTimer()
    inputMode = mode
    status = 'holding'
    announcement = ''
    holdStartedAt = performance.now()
    setFill('filling')
    attachGlobalListeners()
    holdTimer = window.setTimeout(() => {
      holdTimer = undefined
      completeHold(mode)
    }, DURATION)
  }

  function cancelHold(announce: boolean) {
    if (status !== 'holding') return
    const elapsed = performance.now() - holdStartedAt
    clearHoldTimer()
    status = 'idle'
    setFill('retracting')
    if (announce && elapsed > CANCEL_ANNOUNCE_MS) {
      announcement = 'Cancelled'
    }
    if (pointerId === null) {
      detachGlobalListeners()
    }
  }

  function releaseAll() {
    cancelHold(true)
    if (pointerId !== null && buttonEl?.hasPointerCapture(pointerId)) {
      try {
        buttonEl.releasePointerCapture(pointerId)
      } catch {
        /* already released */
      }
    }
    pointerId = null
    inBounds = false
    activeKey = null
    confirmedThisPress = false
    detachGlobalListeners()
  }

  function completeHold(mode: InputMode) {
    if (pending) return
    clearHoldTimer()
    detachGlobalListeners()
    inputMode = mode
    if (mode === 'pointer' || mode === 'keyboard') {
      confirmedThisPress = true
    }
    status = 'idle'
    pending = true
    announcement = 'Confirmed'
    setFill('empty')
    buttonEl?.dispatchEvent(new CustomEvent('holdconfirm', { bubbles: true }))
  }

  async function handleHoldConfirm() {
    try {
      await onconfirm?.()
    } finally {
      pending = false
    }
  }

  function hitContactArea(e: PointerEvent) {
    if (!buttonEl) return false
    const r = buttonEl.getBoundingClientRect()
    const hw = Math.max(0, e.width) / 2
    const hh = Math.max(0, e.height) / 2
    return (
      e.clientX >= r.left - hw &&
      e.clientX <= r.right + hw &&
      e.clientY >= r.top - hh &&
      e.clientY <= r.bottom + hh
    )
  }

  function onPointerDown(e: PointerEvent) {
    if (
      disabled ||
      pending ||
      !e.isPrimary ||
      e.button !== 0 ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return
    pointerId = e.pointerId
    inBounds = true
    confirmedThisPress = false
    try {
      buttonEl.setPointerCapture(e.pointerId)
    } catch {
      /* synthetic pointer without capture */
    }
    startHold('pointer')
  }

  function onPointerMove(e: PointerEvent) {
    if (pointerId === null || e.pointerId !== pointerId || confirmedThisPress)
      return
    const inside = hitContactArea(e)
    if (inBounds && !inside) {
      inBounds = false
      cancelHold(true)
    } else if (!inBounds && inside) {
      inBounds = true
      startHold('pointer')
    }
  }

  function onLostPointerCapture(e: PointerEvent) {
    if (pointerId !== null && e.pointerId !== pointerId) return
    if (status === 'holding') cancelHold(true)
    pointerId = null
    inBounds = false
    confirmedThisPress = false
    detachGlobalListeners()
  }

  function onKeyDown(e: KeyboardEvent) {
    if (disabled || pending) return
    if (e.key !== ' ' && e.key !== 'Enter') return
    if (e.ctrlKey || e.metaKey || e.altKey) return
    e.preventDefault()
    if (e.repeat || activeKey !== null) return
    suppressNextClick = true
    activeKey = e.key
    confirmedThisPress = false
    startHold('keyboard')
  }

  function onKeyUp(e: KeyboardEvent) {
    if (e.key === ' ') e.preventDefault()
    if (activeKey === null || e.key !== activeKey) return
    if (status === 'holding') cancelHold(true)
    activeKey = null
    confirmedThisPress = false
    detachGlobalListeners()
    window.setTimeout(() => {
      suppressNextClick = false
    }, 0)
  }

  function onClick(e: MouseEvent) {
    if (suppressNextClick) {
      suppressNextClick = false
      return
    }
    if (disabled || pending) return
    if (e.detail === 0 && !confirmDialog.open) {
      confirmDialog.showModal()
    }
  }

  function onButtonBlur() {
    if (status === 'holding' || pointerId !== null || activeKey !== null) {
      releaseAll()
    }
  }

  function onWindowBlur() {
    releaseAll()
  }

  function onVisibilityChange() {
    if (document.hidden) releaseAll()
  }

  function onWindowKeydown(e: KeyboardEvent) {
    if (e.key !== 'Escape' || status !== 'holding') return
    e.preventDefault()
    e.stopPropagation()
    releaseAll()
  }

  function onDocumentScroll(e: Event) {
    if (!buttonEl || pointerId === null) return
    const target = e.target
    if (
      target === document ||
      target === document.documentElement ||
      (target instanceof Node && target.contains(buttonEl))
    ) {
      releaseAll()
    }
  }

  function acceptDialog() {
    confirmDialog.close()
    completeHold('dialog')
  }

  onMount(() => {
    buttonEl.addEventListener('holdconfirm', handleHoldConfirm)
    const cleanups: (() => void)[] = [
      () => buttonEl.removeEventListener('holdconfirm', handleHoldConfirm),
    ]
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e: PointerEvent) => {
        const r = confirmDialog.getBoundingClientRect()
        return (
          e.clientX < r.left ||
          e.clientX > r.right ||
          e.clientY < r.top ||
          e.clientY > r.bottom
        )
      }
      let pressedOutside = false
      const onDown = (e: PointerEvent) => {
        pressedOutside = outside(e)
      }
      const onUp = (e: PointerEvent) => {
        if (pressedOutside && outside(e)) confirmDialog.close()
        pressedOutside = false
      }
      confirmDialog.addEventListener('pointerdown', onDown)
      confirmDialog.addEventListener('pointerup', onUp)
      cleanups.push(() => {
        confirmDialog.removeEventListener('pointerdown', onDown)
        confirmDialog.removeEventListener('pointerup', onUp)
      })
    }
    return () => cleanups.forEach((fn) => fn())
  })

  onDestroy(() => {
    clearHoldTimer()
    detachGlobalListeners()
  })
</script>

<span class="hold-wrap">
  <button
    type="button"
    class={[
      'hold-btn',
      {
        holding: status === 'holding',
        keyboard: inputMode === 'keyboard',
      },
    ]}
    style:--hold-duration="{DURATION}ms"
    bind:this={buttonEl}
    disabled={disabled || pending}
    aria-label={accessibleLabel}
    aria-describedby={descId}
    {title}
    onpointerdown={onPointerDown}
    onpointermove={onPointerMove}
    onlostpointercapture={onLostPointerCapture}
    onkeydown={onKeyDown}
    onkeyup={onKeyUp}
    onclick={onClick}
    onblur={onButtonBlur}
  >
    <span class="hold-bg" aria-hidden="true"></span>
    <span
      class="hold-fill-bg"
      data-hold-progress
      bind:this={fillBgEl}
      aria-hidden="true"
    ></span>

    <span class="hold-layer base" aria-hidden="true">
      <span class="hold-stack">
        <span class="slot idle">
          {#if glyph}{@render glyph()}{/if}{label}
        </span>
        <span class="slot waiting">{holdingLabel}</span>
      </span>
    </span>

    <span
      class="hold-layer fill"
      data-hold-progress
      bind:this={fillLabelEl}
      aria-hidden="true"
    >
      <span class="hold-stack">
        <span class="slot idle">
          {#if glyph}{@render glyph()}{/if}{label}
        </span>
        <span class="slot waiting">{holdingLabel}</span>
      </span>
    </span>
  </button>

  <span id={descId} class="sr-only">
    Hold for {(DURATION / 1000).toFixed(1)} seconds to confirm. Release early to
    cancel. Activating without holding opens a confirmation dialog.
  </span>
  <span class="sr-only" role="status" aria-live="polite">{announcement}</span>

  <dialog
    bind:this={confirmDialog}
    aria-labelledby={dialogTitleId}
    {...({ closedby: 'any' } as Record<string, string>)}
  >
    <header>
      <h2 id={dialogTitleId}>{dialogTitle}</h2>
      <button
        type="button"
        aria-label="Close"
        onclick={() => confirmDialog.close()}
      >
        <svg viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
          <path
            d="M2 2h3v2h2v2h2V4h2V2h3v3h-2v2h-2v2h2v2h2v3h-3v-2H9v-2H7v2H5v2H2v-3h2V9h2V7H4V5H2Z"
          />
        </svg>
      </button>
    </header>
    <p>{dialogBody}</p>
    <div class="hold-dialog-actions">
      <!-- svelte-ignore a11y_autofocus -->
      <button type="button" autofocus onclick={() => confirmDialog.close()}>
        Cancel
      </button>
      <button type="button" class="primary" onclick={acceptDialog}>
        {confirmButtonLabel}
      </button>
    </div>
  </dialog>
</span>

<style>
  .hold-wrap {
    display: inline-flex;
    position: relative;
  }

  .hold-btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    isolation: isolate;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    background: transparent !important;
    overflow: hidden;
  }

  .hold-btn:enabled:active {
    transform: none;
  }

  .hold-bg,
  .hold-fill-bg {
    position: absolute;
    inset: 0;
    border-radius: inherit;
    pointer-events: none;
    transition:
      transform 140ms ease-out,
      background 0.12s;
  }

  .hold-bg {
    z-index: 0;
    background: transparent;
  }

  .hold-fill-bg {
    z-index: 1;
    background: var(--lime);
    clip-path: inset(0 100% 0 0);
    transition:
      var(--clip-transition, clip-path 0ms linear),
      transform 140ms ease-out;
  }

  @media (hover: hover) {
    .hold-btn:enabled:hover .hold-bg {
      background: #454750;
    }
    .hold-btn:enabled:hover {
      color: white;
    }
  }

  .hold-btn.holding:not(.keyboard) .hold-bg,
  .hold-btn.holding:not(.keyboard) .hold-fill-bg {
    transform: scale(0.98);
  }

  .hold-layer {
    position: relative;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
  }

  .hold-layer.fill {
    position: absolute;
    inset: 0;
    z-index: 3;
    color: var(--ink);
    clip-path: inset(0 100% 0 0);
    transition: var(--clip-transition, clip-path 0ms linear);
  }

  .hold-stack {
    display: grid;
    place-items: center;
  }

  .slot {
    grid-area: 1 / 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    white-space: nowrap;
  }

  .slot.waiting {
    opacity: 0;
  }

  .hold-btn.holding .slot.idle {
    opacity: 0;
  }

  .hold-btn.holding .slot.waiting {
    opacity: 1;
  }

  .hold-dialog-actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin-top: 12px;
  }

  .hold-dialog-actions button {
    margin: 0;
    width: 100%;
    min-height: 50px;
    background: #2b2c31;
  }

  .hold-dialog-actions .primary {
    background: var(--lime);
    color: var(--ink);
  }

  .sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }

  @media (max-width: 460px), (max-height: 770px) {
    .slot {
      gap: 6px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .hold-btn.holding:not(.keyboard) .hold-bg,
    .hold-btn.holding:not(.keyboard) .hold-fill-bg {
      transform: none;
    }
  }

  @media (forced-colors: active) {
    .hold-btn {
      outline: 1px solid ButtonBorder;
    }
    .hold-fill-bg {
      background: Highlight;
    }
    .hold-layer.fill {
      color: HighlightText;
    }
  }
</style>
