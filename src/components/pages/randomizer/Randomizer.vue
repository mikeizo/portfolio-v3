<script setup lang="ts">
  import { computed, nextTick, onMounted, ref } from 'vue'
  import {
    copyWords,
    defaultWords,
    loadWords,
    saveWords,
    type WheelWords
  } from '@/utils/randomizerWords'
  import { Pencil, RotateCcw, Volume2, VolumeX } from '@lucide/vue'
  import { planSpins } from '@/utils/wheelPhysics'
  import type { RandomizerCategory } from '@/data/randomizer'
  import { useTickSound } from '@/composables/useTickSound'

  import Wheel from '@/components/pages/randomizer/Wheel.vue'
  import WordEditor from '@/components/pages/randomizer/WordEditor.vue'

  /** Wheels in the first row on phones; the rest go below */
  const FIRST_ROW_COUNT = 3

  const props = defineProps<{
    categories: RandomizerCategory[]
  }>()

  const { isSoundOn, playTick, toggleSound, unlockSound } = useTickSound()

  const defaults = defaultWords(props.categories)
  const words = ref<WheelWords>(copyWords(defaults))
  /** Bumped on save so every wheel starts afresh with its new words */
  const wordsVersion = ref(0)
  const isEditorOpen = ref(false)
  const hasSaveFailed = ref(false)
  const editButtonRef = ref<HTMLButtonElement | null>(null)

  const wheelCategories = computed(() =>
    props.categories.map((category) => ({ ...category, options: words.value[category.id] }))
  )

  const wheelRefs = ref<InstanceType<typeof Wheel>[]>([])
  const slots = ref(props.categories.map(() => 0))
  const moving = ref(props.categories.map(() => false))
  const hasSpun = ref(false)
  const isResetting = ref(false)

  const rows = computed(() => {
    const wheels = wheelCategories.value.map((category, index) => ({ category, index }))
    return [wheels.slice(0, FIRST_ROW_COUNT), wheels.slice(FIRST_ROW_COUNT)]
  })

  const isSpinning = computed(() => moving.value.some(Boolean))
  const canReset = computed(() => !isResetting.value && (hasSpun.value || isSpinning.value))

  const summary = computed(() => {
    if (!hasSpun.value || isSpinning.value) return []

    return wheelCategories.value.map(({ title, options }, index) => ({
      title,
      word: options[slots.value[index]]
    }))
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
    planSpins(wheelCategories.value.map(({ options }) => options.length)).forEach(
      (planned, index) => {
        wheelRefs.value[index]?.spin(planned)
      }
    )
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

  const closeEditor = async () => {
    isEditorOpen.value = false
    await nextTick()
    editButtonRef.value?.focus()
  }

  const onSave = (saved: WheelWords) => {
    hasSaveFailed.value = !saveWords(localStorage, saved, props.categories)
    words.value = saved

    // The old result may name words that no longer exist, so start over
    wordsVersion.value++
    wheelRefs.value = []
    slots.value = props.categories.map(() => 0)
    moving.value = props.categories.map(() => false)
    hasSpun.value = false
    isResetting.value = false
    closeEditor()
  }

  onMounted(async () => {
    words.value = loadWords(localStorage, props.categories)
    await nextTick()
    // Lifts the page's load guard now the right words are showing
    delete document.documentElement.dataset.randomizerWords
  })

  defineOptions({
    name: 'Randomizer'
  })
</script>

<template>
  <div
    class="randomizer__machine"
    :class="{ 'randomizer__machine--landed': summary.length }"
  >
    <div
      v-for="(row, rowIndex) in rows"
      :key="rowIndex"
      class="randomizer__row"
    >
      <Wheel
        v-for="{ category, index } in row"
        :key="`${category.id}-${wordsVersion}`"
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
    <button
      ref="editButtonRef"
      class="randomizer__icon-btn"
      type="button"
      aria-label="Edit wheels"
      aria-haspopup="dialog"
      @click="isEditorOpen = true"
    >
      <Pencil
        :size="20"
        aria-hidden="true"
      />
    </button>
  </div>
  <p
    v-if="hasSaveFailed"
    class="randomizer__notice"
    role="status"
  >
    This browser didn't let us save your words, so they'll go back to the defaults when you leave.
  </p>
  <div
    class="randomizer__summary"
    aria-live="polite"
  >
    <template v-if="summary.length">
      <strong class="randomizer__summary-label">Your challenge:</strong>
      <ul class="randomizer__summary-list">
        <li
          v-for="{ title, word } in summary"
          :key="title"
          class="randomizer__summary-item"
        >
          <span class="randomizer__summary-category">{{ title }}:</span> {{ word }}
        </li>
      </ul>
    </template>
  </div>
  <WordEditor
    :isOpen="isEditorOpen"
    :categories="categories"
    :words="words"
    :defaults="defaults"
    @close="closeEditor"
    @save="onSave"
  />
</template>
