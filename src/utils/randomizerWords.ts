import type { RandomizerCategory, RandomizerCategoryId } from '@/data/randomizer'

/** Where saved words live in localStorage. Read by the page's load guard too */
export const WORDS_STORAGE_KEY = 'randomizer-words'
/** Bump when the saved shape changes; older saves are then ignored */
export const WORDS_VERSION = 1
export const MIN_WORDS = 1
export const MAX_WORDS = 10
export const MAX_WORD_LENGTH = 24

export type WheelWords = Record<RandomizerCategoryId, string[]>

export interface WordProblem {
  categoryId: RandomizerCategoryId
  /** Index of the word at fault, or null when the problem is the number of words */
  index: number | null
  message: string
}

type Storage = Pick<globalThis.Storage, 'getItem' | 'setItem' | 'removeItem'>

export const defaultWords = (categories: RandomizerCategory[]): WheelWords =>
  Object.fromEntries(categories.map(({ id, options }) => [id, [...options]])) as WheelWords

/** A plain copy that shares no arrays with the original, safe to edit */
export const copyWords = (words: WheelWords): WheelWords =>
  Object.fromEntries(Object.entries(words).map(([id, list]) => [id, [...list]])) as WheelWords

export const trimWords = (words: WheelWords): WheelWords =>
  Object.fromEntries(
    Object.entries(words).map(([id, list]) => [id, list.map((word) => word.trim())])
  ) as WheelWords

/** Every problem with a set of words, in the order they appear on the page */
export const findWordProblems = (
  words: WheelWords,
  categories: RandomizerCategory[]
): WordProblem[] =>
  categories.flatMap(({ id, title, choices }) => {
    const list = words[id] ?? []
    const problems: WordProblem[] = list.flatMap((word, index) => {
      const trimmed = word.trim()
      if (choices) {
        return choices.includes(trimmed)
          ? []
          : [{ categoryId: id, index, message: 'Pick a time from the list.' }]
      }
      if (!trimmed) return [{ categoryId: id, index, message: 'Enter a word or remove this box.' }]
      if (trimmed.length > MAX_WORD_LENGTH) {
        return [{ categoryId: id, index, message: `Use ${MAX_WORD_LENGTH} characters or fewer.` }]
      }
      return []
    })

    if (list.length < MIN_WORDS || list.length > MAX_WORDS) {
      problems.unshift({
        categoryId: id,
        index: null,
        message: `${title} needs ${MIN_WORDS} to ${MAX_WORDS} words.`
      })
    }

    return problems
  })

const sameWords = (a: WheelWords, b: WheelWords, categories: RandomizerCategory[]) =>
  categories.every(({ id }) => JSON.stringify(a[id]) === JSON.stringify(b[id]))

/** Saved words if they are present and valid, otherwise the defaults */
export const loadWords = (storage: Storage, categories: RandomizerCategory[]): WheelWords => {
  const defaults = defaultWords(categories)

  try {
    const saved: unknown = JSON.parse(storage.getItem(WORDS_STORAGE_KEY) ?? 'null')
    if (!saved || typeof saved !== 'object') return defaults

    const { version, wheels } = saved as { version?: unknown; wheels?: unknown }
    if (version !== WORDS_VERSION || !wheels || typeof wheels !== 'object') return defaults

    const words = Object.fromEntries(
      categories.map(({ id }) => {
        const list: unknown = (wheels as Record<string, unknown>)[id]
        return [id, Array.isArray(list) && list.every((w) => typeof w === 'string') ? list : []]
      })
    ) as WheelWords

    const trimmed = trimWords(words)
    return findWordProblems(trimmed, categories).length === 0 ? trimmed : defaults
  } catch {
    // Unreadable storage or broken JSON: fall back rather than break the page
    return defaults
  }
}

/**
 * Saves words, or clears the saved copy when they match the defaults so that
 * later changes to the defaults reach this visitor. Returns false if the
 * browser refused to store them.
 */
export const saveWords = (
  storage: Storage,
  words: WheelWords,
  categories: RandomizerCategory[]
): boolean => {
  try {
    if (sameWords(words, defaultWords(categories), categories)) {
      storage.removeItem(WORDS_STORAGE_KEY)
    } else {
      storage.setItem(WORDS_STORAGE_KEY, JSON.stringify({ version: WORDS_VERSION, wheels: words }))
    }
    return true
  } catch {
    return false
  }
}
