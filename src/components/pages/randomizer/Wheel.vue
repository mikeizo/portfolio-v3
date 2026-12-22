<script setup lang="ts">
  import { computed, onBeforeUnmount, ref } from 'vue'
  import {
    nudge,
    type PlannedSpin,
    randomTravel,
    release,
    restAt,
    returnToStart,
    slotAt,
    speedForTravel,
    step,
    WHEEL_FEEL,
    wrap
  } from '@/utils/wheelPhysics'
  import type { RandomizerCategory } from '@/data/randomizer'

  // Always 12 sides, whatever the number of words, so every wheel looks equally
  // round. Panels pick their word from where they are as the drum turns.
  const PANEL_COUNT = 12
  const PANEL_ANGLE = 360 / PANEL_COUNT
  /** Movement in pixels that turns a press into a drag */
  const DRAG_THRESHOLD = 6
  /** Swipe speed is measured over this many trailing milliseconds */
  const SWIPE_WINDOW = 80
  /** Ignores the click a browser fires right after a drag or catch */
  const CLICK_GUARD = 300

  const props = defineProps<{
    category: RandomizerCategory
    isResultShown: boolean
  }>()

  const emit = defineEmits<{
    press: []
    start: []
    stop: [slot: number]
    tick: []
  }>()

  const buttonRef = ref<HTMLButtonElement | null>(null)
  const drumRef = ref<HTMLElement | null>(null)
  const isMoving = ref(false)
  /** Whole-number position nearest the arrows; changes once per word passed */
  const centerSlot = ref(0)

  const slotCount = computed(() => props.category.options.length)
  const greatestCommonDivisor = (a: number, b: number): number =>
    b === 0 ? a : greatestCommonDivisor(b, a % b)
  /** After this many slots both the drum and the word order repeat */
  const period = computed(
    () => (PANEL_COUNT * slotCount.value) / greatestCommonDivisor(PANEL_COUNT, slotCount.value)
  )

  const panels = computed(() =>
    Array.from({ length: PANEL_COUNT }, (_, index) => {
      // The slot this panel shows: the one nearest the front that lands on it.
      // The swap happens directly behind the drum, where nobody can see it.
      const slot = index + PANEL_COUNT * Math.round((centerSlot.value - index) / PANEL_COUNT)
      return {
        label: props.category.options[wrap(slot, slotCount.value)],
        transform: `rotateX(${-index * PANEL_ANGLE}deg) translateZ(var(--drum-radius))`
      }
    })
  )

  const frontPanel = computed(() => wrap(centerSlot.value, PANEL_COUNT))
  const currentLabel = computed(
    () => props.category.options[slotAt(centerSlot.value, slotCount.value)]
  )

  let wheel = restAt(0)
  let frameId = 0
  let lastFrameAt = 0
  let delayId: ReturnType<typeof setTimeout> | undefined

  let press: { y: number; position: number; slotHeight: number; wasMoving: boolean } | null = null
  let isDragging = false
  let samples: { time: number; y: number }[] = []
  let ignoreClicksUntil = 0

  const moveTo = (next: typeof wheel) => {
    const hasTicked = Math.round(next.position) !== Math.round(wheel.position)
    wheel = next
    centerSlot.value = Math.round(wheel.position)
    // Written straight to the DOM: re-rendering five wheels every frame is wasteful
    if (drumRef.value) {
      drumRef.value.style.transform = `translateZ(calc(var(--drum-radius) * -1)) rotateX(${wheel.position * PANEL_ANGLE}deg)`
    }
    if (hasTicked) emit('tick')
  }

  const markMoving = () => {
    if (isMoving.value) return
    isMoving.value = true
    emit('start')
  }

  const halt = () => {
    clearTimeout(delayId)
    cancelAnimationFrame(frameId)
  }

  const onFrame = (now: number) => {
    moveTo(step(wheel, Math.max(now - lastFrameAt, 0) / 1000))
    lastFrameAt = now

    if (wheel.phase !== 'idle') {
      frameId = requestAnimationFrame(onFrame)
      return
    }

    // Keep the position small so precision never drifts over a long session
    wheel = restAt(wrap(wheel.position, period.value))
    centerSlot.value = wheel.position
    isMoving.value = false
    emit('stop', slotAt(wheel.position, slotCount.value))
  }

  const animate = (next: typeof wheel) => {
    halt()
    markMoving()
    wheel = next
    lastFrameAt = performance.now()
    frameId = requestAnimationFrame(onFrame)
  }

  /** Spins downwards, like pulling the front of the drum towards you */
  const spin = ({ travel, delay }: PlannedSpin) => {
    const launch = () => animate(release(wheel.position, -speedForTravel(travel)))

    halt()
    markMoving()
    if (delay > 0) delayId = setTimeout(launch, delay * 1000)
    else launch()
  }

  const reset = () => {
    press = null
    animate(returnToStart(wheel, slotCount.value))
  }

  const onPointerDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0 || !buttonRef.value) return

    // Grabbing a moving wheel stops it under the finger
    if (isMoving.value) halt()

    buttonRef.value.setPointerCapture(event.pointerId)
    isDragging = false
    samples = [{ time: event.timeStamp, y: event.clientY }]
    press = {
      y: event.clientY,
      position: wheel.position,
      slotHeight: buttonRef.value.querySelector<HTMLElement>('.wheel__panel')?.offsetHeight || 1,
      wasMoving: isMoving.value
    }
  }

  const onPointerMove = (event: PointerEvent) => {
    if (!press || !event.isPrimary) return

    if (!isDragging) {
      if (Math.abs(event.clientY - press.y) < DRAG_THRESHOLD) return
      isDragging = true
      // Start from here so the wheel doesn't jump by the threshold
      press.y = event.clientY
      markMoving()
    }

    samples = samples.filter(({ time }) => event.timeStamp - time <= SWIPE_WINDOW)
    samples.push({ time: event.timeStamp, y: event.clientY })
    moveTo(restAt(press.position - (event.clientY - press.y) / press.slotHeight))
  }

  const swipeVelocity = (now: number, slotHeight: number) => {
    const recent = samples.filter(({ time }) => now - time <= SWIPE_WINDOW)
    if (recent.length < 2) return 0

    const first = recent[0]
    const last = recent[recent.length - 1]
    const seconds = Math.max(last.time - first.time, 1) / 1000
    return -(last.y - first.y) / slotHeight / seconds
  }

  const onPointerEnd = (event: PointerEvent) => {
    if (!press || !event.isPrimary) return
    const { slotHeight, wasMoving } = press
    press = null
    emit('press')

    if (!isDragging && !wasMoving) return

    ignoreClicksUntil = performance.now() + CLICK_GUARD
    const isSwipe = isDragging && event.type === 'pointerup'
    animate(release(wheel.position, isSwipe ? swipeVelocity(event.timeStamp, slotHeight) : 0))
  }

  const onClick = (event: MouseEvent) => {
    // Keyboard clicks have no detail and never follow a drag
    if (event.detail > 0 && performance.now() < ignoreClicksUntil) return
    if (isMoving.value) return

    emit('press')
    spin({ travel: randomTravel(WHEEL_FEEL.singleTravel, slotCount.value), delay: 0 })
  }

  const onArrowKey = (slots: number) => {
    if (press || (isMoving.value && wheel.phase !== 'settling')) return

    emit('press')
    animate(nudge(wheel, slots))
  }

  onBeforeUnmount(halt)

  defineExpose({ reset, spin })

  defineOptions({
    name: 'Wheel'
  })
</script>

<template>
  <div
    class="wheel"
    :class="{ 'wheel--lit': isResultShown && !isMoving }"
  >
    <div class="wheel__title">{{ category.title }}</div>
    <button
      ref="buttonRef"
      class="wheel__window"
      type="button"
      :aria-label="`Spin ${category.title}, currently ${currentLabel}`"
      aria-describedby="randomizer-keys"
      @click="onClick"
      @keydown.up.prevent="onArrowKey(-1)"
      @keydown.down.prevent="onArrowKey(1)"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerEnd"
      @pointercancel="onPointerEnd"
    >
      <span
        ref="drumRef"
        class="wheel__drum"
        aria-hidden="true"
      >
        <span
          v-for="(panel, index) in panels"
          :key="index"
          class="wheel__panel"
          :class="{ 'wheel__panel--won': isResultShown && !isMoving && index === frontPanel }"
          :style="{ transform: panel.transform }"
        >
          {{ panel.label }}
        </span>
      </span>
    </button>
  </div>
</template>
