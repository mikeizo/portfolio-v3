import { describe, expect, it } from 'vitest'
import { MAX_WORD_LENGTH } from '@/utils/randomizerWords'
import { randomizerCategories } from '@/data/randomizer'

describe('randomizerCategories', () => {
  it('has five wheels of six different default words', () => {
    expect(randomizerCategories).toHaveLength(5)

    for (const { options } of randomizerCategories) {
      expect(new Set(options).size).toBe(6)
    }
  })

  it('picks every default time from the time choices', () => {
    const time = randomizerCategories.find(({ id }) => id === 'time')!
    for (const word of time.options) expect(time.choices).toContain(word)
  })

  it('keeps every default word within the editor limit', () => {
    for (const { options } of randomizerCategories) {
      for (const word of options) expect(word.length).toBeLessThanOrEqual(MAX_WORD_LENGTH)
    }
  })
})
