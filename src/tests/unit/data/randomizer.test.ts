import { describe, expect, it } from 'vitest'
import { describeChallenge, randomizerCategories } from '@/data/randomizer'
import { SLOT_COUNT } from '@/utils/wheelPhysics'

describe('randomizerCategories', () => {
  it('has five wheels of six different words', () => {
    expect(randomizerCategories).toHaveLength(5)

    for (const { options } of randomizerCategories) {
      expect(new Set(options.map(({ label }) => label)).size).toBe(SLOT_COUNT)
    }
  })
})

describe('describeChallenge', () => {
  it('reads as a sentence', () => {
    expect(
      describeChallenge({
        protein: { label: 'Shrimp', phrase: 'shrimp' },
        produce: { label: 'Corn', phrase: 'corn' },
        equipment: { label: 'Air fryer', phrase: 'an air fryer' },
        style: { label: 'Thai', phrase: 'Thai style' },
        time: { label: '45 min', phrase: '45 minutes' }
      })
    ).toBe('Shrimp with corn, Thai style, using an air fryer, in 45 minutes.')
  })
})
