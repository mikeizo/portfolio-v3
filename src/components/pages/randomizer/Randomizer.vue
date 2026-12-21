<script setup lang="ts">
  import { computed, ref } from 'vue'
  import {
    describeChallenge,
    type RandomizerCategory,
    type RandomizerCategoryId,
    type RandomizerOption
  } from '@/data/randomizer'
  import { RotateCcw, Volume2, VolumeX } from '@lucide/vue'
  import { planSpins } from '@/utils/wheelPhysics'
  import { useTickSound } from '@/composables/useTickSound'

  import Wheel from '@/components/pages/randomizer/Wheel.vue'

  /** Wheels in the first row on phones; the rest go below */
  const FIRST_ROW_COUNT = 3

  const props = defineProps<{
    categories: RandomizerCategory[]
  }>()

  const { isSoundOn, playTick, toggleSound, unlockSound } = useTickSound()

  const wheelRefs = ref<InstanceType<typeof Wheel>[]>([])
  const slots = ref(props.categories.map(() => 0))
  const moving = ref(props.categories.map(() => false))
  const hasSpun = ref(false)
  const isResetting = ref(false)

  const rows = computed(() => {
    const wheels = props.categories.map((category, index) => ({ category, index }))
    return [wheels.slice(0, FIRST_ROW_COUNT), wheels.slice(FIRST_ROW_COUNT)]
  })

  const isSpinning = computed(() => moving.value.some(Boolean))
  const canReset = computed(() => !isResetting.value && (hasSpun.value || isSpinning.value))

  const summary = computed(() => {
    if (!hasSpun.value || isSpinning.value) return ''

    const picks = Object.fromEntries(
      props.categories.map(({ id, options }, index) => [id, options[slots.value[index]]])
    ) as Record<RandomizerCategoryId, RandomizerOption>

    return describeChallenge(picks)
  })

  const setWheelRef = (wheel: unknown, index: number) => {
    if (wheel) wheelRefs.value[index] = wheel as InstanceType<typeof Wheel>
  }

  const onStart = (index: number) => {
    moving.value[index] = true
  }

  const onStop = (index: number, slot: number) => {
    slots.value[index] = slot
    moving.value[index] = false

    // Rolling back to the start isn't a result
    if (!isResetting.value) hasSpun.value = true
    else if (!isSpinning.value) isResetting.value = false
  }

  const spinAll = () => {
    if (isSpinning.value) return

    unlockSound()
    planSpins(props.categories.length).forEach((planned, index) => {
      wheelRefs.value[index]?.spin(planned)
    })
  }

  const resetAll = () => {
    if (!canReset.value) return

    unlockSound()
    hasSpun.value = false
    isResetting.value = true
    wheelRefs.value.forEach((wheel) => wheel.reset())
  }

  const onPress = () => {
    // Taking hold of a wheel mid-reset makes its next stop count again
    isResetting.value = false
    unlockSound()
  }

  defineOptions({
    name: 'Randomizer'
  })
</script>

<template>
  <div
    class="randomizer__machine"
    :class="{ 'randomizer__machine--landed': summary }"
  >
    <div
      v-for="(row, rowIndex) in rows"
      :key="rowIndex"
      class="randomizer__row"
    >
      <Wheel
        v-for="{ category, index } in row"
        :key="category.id"
        :ref="(wheel) => setWheelRef(wheel, index)"
        :category="category"
        :is-result-shown="hasSpun"
        @press="onPress"
        @start="onStart(index)"
        @stop="onStop(index, $event)"
        @tick="playTick"
      />
    </div>
  </div>
  <p
    id="randomizer-keys"
    hidden
  >
    Use the up and down arrow keys to move one word at a time.
  </p>
  <div class="randomizer__controls">
    <!-- aria-disabled rather than disabled, so keyboard focus isn't lost mid-spin -->
    <button
      class="randomizer__spin btn"
      type="button"
      :aria-disabled="isSpinning"
      @click="spinAll"
    >
      Spin
    </button>
    <button
      class="randomizer__icon-btn"
      type="button"
      aria-label="Reset wheels"
      :aria-disabled="!canReset"
      @click="resetAll"
    >
      <RotateCcw
        :size="20"
        aria-hidden="true"
      />
    </button>
    <button
      class="randomizer__icon-btn"
      type="button"
      aria-label="Ticking sound"
      :aria-pressed="isSoundOn"
      @click="toggleSound"
    >
      <component
        :is="isSoundOn ? Volume2 : VolumeX"
        :size="20"
        aria-hidden="true"
      />
    </button>
  </div>
  <p
    class="randomizer__summary"
    aria-live="polite"
  >
    <template v-if="summary">
      <strong class="randomizer__summary-label">Your challenge:</strong> {{ summary }}
    </template>
  </p>
</template>
