<script setup lang="ts">
  import { ChevronDown, Plus, X } from '@lucide/vue'
  import { computed, nextTick, onBeforeUnmount, provide, ref, watch } from 'vue'
  import {
    copyWords,
    findWordProblems,
    MAX_WORD_LENGTH,
    MAX_WORDS,
    MIN_WORDS,
    trimWords,
    type WheelWords,
    type WordProblem
  } from '@/utils/randomizerWords'
  import type { RandomizerCategory } from '@/data/randomizer'

  import Modal from '@/components/Modal.vue'

  const props = defineProps<{
    isOpen: boolean
    categories: RandomizerCategory[]
    words: WheelWords
    defaults: WheelWords
  }>()

  const emit = defineEmits<{
    close: []
    save: [words: WheelWords]
  }>()

  const formRef = ref<HTMLFormElement | null>(null)
  const draft = ref<WheelWords>(copyWords(props.defaults))
  const hasTriedToSave = ref(false)

  const problems = computed<WordProblem[]>(() =>
    hasTriedToSave.value ? findWordProblems(draft.value, props.categories) : []
  )

  const problemFor = (categoryId: string, index: number | null) =>
    problems.value.find((problem) => problem.categoryId === categoryId && problem.index === index)

  const isDirty = computed(() => JSON.stringify(draft.value) !== JSON.stringify(props.words))

  const inputId = (categoryId: string, index: number) => `word-${categoryId}-${index}`

  const focusInput = async (categoryId: string, index: number) => {
    await nextTick()
    formRef.value?.querySelector<HTMLInputElement>(`#${inputId(categoryId, index)}`)?.focus()
  }

  const addWord = ({ id: categoryId, choices }: RandomizerCategory) => {
    const list = draft.value[categoryId]
    if (list.length >= MAX_WORDS) return
    // A dropdown starts on the first choice not already on the wheel
    list.push(choices ? (choices.find((choice) => !list.includes(choice)) ?? choices[0]) : '')
    focusInput(categoryId, list.length - 1)
  }

  const removeWord = (categoryId: keyof WheelWords, index: number) => {
    const list = draft.value[categoryId]
    if (list.length <= MIN_WORDS) return
    list.splice(index, 1)
    focusInput(categoryId, Math.min(index, list.length - 1))
  }

  const restoreDefaults = () => {
    draft.value = copyWords(props.defaults)
  }

  const requestClose = () => {
    if (isDirty.value && !window.confirm('Discard your changes?')) return
    emit('close')
  }

  // Modal's close button and backdrop call whatever is provided here
  provide('closeModal', requestClose)

  const save = async () => {
    hasTriedToSave.value = true
    const trimmed = trimWords(draft.value)
    const found = findWordProblems(trimmed, props.categories)

    if (found.length === 0) {
      emit('save', trimmed)
      return
    }

    const first = found[0]
    await nextTick()
    const target =
      first.index === null
        ? formRef.value?.querySelector<HTMLElement>(`#words-${first.categoryId}`)
        : formRef.value?.querySelector<HTMLElement>(`#${inputId(first.categoryId, first.index)}`)
    target?.scrollIntoView({ block: 'center' })
    target?.focus()
  }

  const onKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') requestClose()
  }

  watch(
    () => props.isOpen,
    async (isOpen) => {
      if (!isOpen) {
        window.removeEventListener('keydown', onKeydown)
        return
      }

      draft.value = copyWords(props.words)
      hasTriedToSave.value = false
      window.addEventListener('keydown', onKeydown)
      // Focus the panel itself, not a text box: nothing is highlighted and phones
      // don't raise the keyboard, but screen readers still announce the panel
      await nextTick()
      formRef.value?.focus()
    }
  )

  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))

  defineOptions({
    name: 'WordEditor'
  })
</script>

<template>
  <Modal
    :isOpen="isOpen"
    :maxWidth="960"
  >
    <form
      ref="formRef"
      class="word-editor"
      role="dialog"
      tabindex="-1"
      aria-modal="true"
      aria-labelledby="word-editor-title"
      novalidate
      @submit.prevent="save"
    >
      <h2
        id="word-editor-title"
        class="word-editor__title"
      >
        Edit the wheels
      </h2>
      <p class="word-editor__hint">
        Each wheel takes {{ MIN_WORDS }} to {{ MAX_WORDS }} words. Add a word twice to make it come
        up more often.
      </p>

      <div class="word-editor__wheels">
        <fieldset
          v-for="category in categories"
          :id="`words-${category.id}`"
          :key="category.id"
          class="word-editor__wheel"
          tabindex="-1"
        >
          <legend class="word-editor__legend">
            {{ category.title }}
            <span class="word-editor__count"
              >{{ draft[category.id].length }} / {{ MAX_WORDS }}</span
            >
          </legend>
          <p
            v-if="problemFor(category.id, null)"
            class="word-editor__error"
            role="alert"
          >
            {{ problemFor(category.id, null)?.message }}
          </p>
          <ol class="word-editor__list">
            <li
              v-for="(_, index) in draft[category.id]"
              :key="index"
              class="word-editor__item"
            >
              <label
                class="word-editor__label"
                :for="inputId(category.id, index)"
              >
                {{ category.title }}, word {{ index + 1 }}
              </label>
              <div class="word-editor__row">
                <div
                  v-if="category.choices"
                  class="word-editor__select-wrap"
                >
                  <select
                    :id="inputId(category.id, index)"
                    v-model="draft[category.id][index]"
                    class="word-editor__input word-editor__select"
                    :class="{ 'word-editor__input--error': problemFor(category.id, index) }"
                    :aria-invalid="problemFor(category.id, index) ? 'true' : undefined"
                    :aria-describedby="
                      problemFor(category.id, index)
                        ? `${inputId(category.id, index)}-error`
                        : undefined
                    "
                  >
                    <option
                      v-for="choice in category.choices"
                      :key="choice"
                      :value="choice"
                    >
                      {{ choice }}
                    </option>
                  </select>
                  <ChevronDown
                    class="word-editor__chevron"
                    :size="16"
                    aria-hidden="true"
                  />
                </div>
                <input
                  v-else
                  :id="inputId(category.id, index)"
                  v-model="draft[category.id][index]"
                  class="word-editor__input"
                  :class="{ 'word-editor__input--error': problemFor(category.id, index) }"
                  type="text"
                  autocomplete="off"
                  :maxlength="MAX_WORD_LENGTH"
                  :aria-invalid="problemFor(category.id, index) ? 'true' : undefined"
                  :aria-describedby="
                    problemFor(category.id, index)
                      ? `${inputId(category.id, index)}-error`
                      : undefined
                  "
                />
                <button
                  v-if="draft[category.id].length > MIN_WORDS"
                  class="word-editor__remove"
                  type="button"
                  :aria-label="`Remove ${draft[category.id][index].trim() || `word ${index + 1}`}`"
                  @click="removeWord(category.id, index)"
                >
                  <X
                    :size="16"
                    aria-hidden="true"
                  />
                </button>
              </div>
              <p
                v-if="problemFor(category.id, index)"
                :id="`${inputId(category.id, index)}-error`"
                class="word-editor__error"
              >
                {{ problemFor(category.id, index)?.message }}
              </p>
            </li>
          </ol>
          <button
            v-if="draft[category.id].length < MAX_WORDS"
            class="word-editor__add"
            type="button"
            @click="addWord(category)"
          >
            <Plus
              :size="16"
              aria-hidden="true"
            />
            Add word<span class="word-editor__label"> to {{ category.title }}</span>
          </button>
        </fieldset>
      </div>

      <div class="word-editor__actions">
        <button
          class="word-editor__restore"
          type="button"
          @click="restoreDefaults"
        >
          Restore defaults
        </button>
        <button
          class="word-editor__cancel btn btn--inverted"
          type="button"
          @click="requestClose"
        >
          Cancel
        </button>
        <button
          class="word-editor__save btn btn--inverted"
          type="submit"
        >
          Save
        </button>
      </div>
    </form>
  </Modal>
</template>
