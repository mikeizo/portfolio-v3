import { beforeEach, describe, expect, it } from 'vitest'
import {
  defaultWords,
  findWordProblems,
  loadWords,
  saveWords,
  trimWords,
  type WheelWords,
  WORDS_STORAGE_KEY,
  WORDS_VERSION
} from '@/utils/randomizerWords'
import { randomizerCategories, TIME_CHOICES } from '@/data/randomizer'

const categories = randomizerCategories

class MemoryStorage {
  items = new Map<string, string>()
  getItem = (key: string) => this.items.get(key) ?? null
  setItem = (key: string, value: string) => void this.items.set(key, value)
  removeItem = (key: string) => void this.items.delete(key)
}

const withProtein = (protein: string[]): WheelWords => ({
  ...defaultWords(categories),
  protein
})

const store = (storage: MemoryStorage, value: unknown) =>
  storage.setItem(WORDS_STORAGE_KEY, typeof value === 'string' ? value : JSON.stringify(value))

describe('findWordProblems', () => {
  it('accepts the defaults', () => {
    expect(findWordProblems(defaultWords(categories), categories)).toEqual([])
  })

  it('accepts duplicates, a single word and ten words', () => {
    expect(findWordProblems(withProtein(['Tofu', 'Tofu']), categories)).toEqual([])
    expect(findWordProblems(withProtein(['Tofu']), categories)).toEqual([])
    expect(findWordProblems(withProtein(Array(10).fill('Tofu')), categories)).toEqual([])
  })

  it('flags blank words, including ones that are only spaces', () => {
    expect(findWordProblems(withProtein(['Tofu', '  ', '']), categories)).toEqual([
      { categoryId: 'protein', index: 1, message: 'Enter a word or remove this box.' },
      { categoryId: 'protein', index: 2, message: 'Enter a word or remove this box.' }
    ])
  })

  it('flags words over 24 characters, ignoring surrounding spaces', () => {
    expect(findWordProblems(withProtein(['  ' + 'a'.repeat(24) + '  ']), categories)).toEqual([])
    expect(findWordProblems(withProtein(['a'.repeat(25)]), categories)).toEqual([
      { categoryId: 'protein', index: 0, message: 'Use 24 characters or fewer.' }
    ])
  })

  it('flags a wheel with no words or more than ten', () => {
    const message = 'Protein needs 1 to 10 words.'
    expect(findWordProblems(withProtein([]), categories)).toEqual([
      { categoryId: 'protein', index: null, message }
    ])
    expect(findWordProblems(withProtein(Array(11).fill('Tofu')), categories)[0]).toEqual({
      categoryId: 'protein',
      index: null,
      message
    })
  })
})

describe('time choices', () => {
  it('offers 20 to 60 minutes, 5 minutes apart, then no limit', () => {
    expect(TIME_CHOICES).toEqual([
      '20 min',
      '25 min',
      '30 min',
      '35 min',
      '40 min',
      '45 min',
      '50 min',
      '55 min',
      '60 min',
      'No limit'
    ])
  })

  it('only accepts times from the list', () => {
    const words = { ...defaultWords(categories), time: ['40 min', '40 min'] }
    expect(findWordProblems(words, categories)).toEqual([])
    expect(findWordProblems({ ...words, time: ['No limit'] }, categories)).toEqual([])

    expect(findWordProblems({ ...words, time: ['90 min'] }, categories)).toEqual([
      { categoryId: 'time', index: 0, message: 'Pick a time from the list.' }
    ])
  })

  it('ignores a saved time that is not in the list', () => {
    const storage = new MemoryStorage()
    const words = { ...defaultWords(categories), time: ['15 min'] }
    store(storage, { version: WORDS_VERSION, wheels: words })
    expect(loadWords(storage, categories)).toEqual(defaultWords(categories))
  })
})

describe('trimWords', () => {
  it('trims every word', () => {
    expect(trimWords(withProtein(['  Tofu ', 'Shrimp'])).protein).toEqual(['Tofu', 'Shrimp'])
  })
})

describe('loadWords', () => {
  let storage: MemoryStorage

  beforeEach(() => {
    storage = new MemoryStorage()
  })

  it('uses the defaults when nothing is saved', () => {
    expect(loadWords(storage, categories)).toEqual(defaultWords(categories))
  })

  it('uses saved words', () => {
    const words = withProtein(['Tofu', 'Tempeh'])
    store(storage, { version: WORDS_VERSION, wheels: words })
    expect(loadWords(storage, categories)).toEqual(words)
  })

  it.each([
    ['broken JSON', '{nope'],
    ['an older version', { version: 0, wheels: withProtein(['Tofu']) }],
    ['a missing wheel', { version: WORDS_VERSION, wheels: { protein: ['Tofu'] } }],
    ['a word that is not text', { version: WORDS_VERSION, wheels: withProtein([42 as never]) }],
    ['a blank word', { version: WORDS_VERSION, wheels: withProtein(['']) }],
    ['too many words', { version: WORDS_VERSION, wheels: withProtein(Array(11).fill('Tofu')) }]
  ])('falls back to the defaults on %s', (_, saved) => {
    store(storage, saved)
    expect(loadWords(storage, categories)).toEqual(defaultWords(categories))
  })

  it('falls back to the defaults when storage is blocked', () => {
    const blocked = {
      ...storage,
      getItem: () => {
        throw new Error('SecurityError')
      }
    }
    expect(loadWords(blocked, categories)).toEqual(defaultWords(categories))
  })
})

describe('saveWords', () => {
  it('saves words with a version, and they load back', () => {
    const storage = new MemoryStorage()
    const words = withProtein(['Tofu'])

    expect(saveWords(storage, words, categories)).toBe(true)
    expect(JSON.parse(storage.getItem(WORDS_STORAGE_KEY)!).version).toBe(WORDS_VERSION)
    expect(loadWords(storage, categories)).toEqual(words)
  })

  it('removes the saved copy when the words match the defaults', () => {
    const storage = new MemoryStorage()
    saveWords(storage, withProtein(['Tofu']), categories)

    expect(saveWords(storage, defaultWords(categories), categories)).toBe(true)
    expect(storage.getItem(WORDS_STORAGE_KEY)).toBeNull()
  })

  it('reports when the browser refuses to store them', () => {
    const full = {
      ...new MemoryStorage(),
      setItem: () => {
        throw new Error('QuotaExceededError')
      }
    }
    expect(saveWords(full, withProtein(['Tofu']), categories)).toBe(false)
  })
})
