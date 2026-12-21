import { describe, expect, it } from 'vitest'
import {
  nudge,
  planSpins,
  randomTravel,
  release,
  restAt,
  returnToStart,
  SLOT_COUNT,
  slotAt,
  speedForTravel,
  step,
  WHEEL_FEEL,
  type WheelState
} from '@/utils/wheelPhysics'

const FRAME = 1 / 60

const run = (start: WheelState, frame = FRAME) => {
  let state = start
  let seconds = 0

  while (state.phase !== 'idle') {
    state = step(state, frame)
    seconds += frame
    if (seconds > 30) throw new Error('wheel never stopped')
  }

  return { position: state.position, seconds }
}

describe('slotAt', () => {
  it('wraps in both directions', () => {
    expect(slotAt(0)).toBe(0)
    expect(slotAt(7)).toBe(1)
    expect(slotAt(-1)).toBe(5)
    expect(slotAt(-12)).toBe(0)
  })
})

describe('release', () => {
  it('always stops exactly on a slot', () => {
    for (let velocity = -45; velocity <= 45; velocity += 0.37) {
      const { position } = run(release(0.3, velocity))
      expect(Number.isInteger(position)).toBe(true)
    }
  })

  it('stops in the same place at any frame rate', () => {
    for (let velocity = 5; velocity <= 40; velocity += 1.3) {
      const expected = run(release(0, velocity), 1 / 60).position
      expect(run(release(0, velocity), 1 / 120).position).toBe(expected)
      expect(run(release(0, velocity), 1 / 9).position).toBe(expected)
    }
  })

  it('travels further the harder it is thrown, in the direction thrown', () => {
    const soft = run(release(0, 8)).position
    const hard = run(release(0, 25)).position
    expect(soft).toBeGreaterThan(0)
    expect(hard).toBeGreaterThan(soft)
    expect(run(release(0, -25)).position).toBe(-hard)
  })

  it('lets a gentle swipe nudge one slot', () => {
    expect(run(release(0.6, 1)).position).toBe(1)
  })

  it('falls back to the slot it came from after a tiny drag', () => {
    expect(run(release(0.2, 0)).position).toBe(0)
  })

  it('caps the speed of a very fast swipe', () => {
    expect(release(0, 500).velocity).toBe(WHEEL_FEEL.maxSpeed)
    expect(release(0, -500).velocity).toBe(-WHEEL_FEEL.maxSpeed)
  })
})

describe('nudge', () => {
  it('moves one slot either way', () => {
    expect(run(nudge(restAt(3), 1)).position).toBe(4)
    expect(run(nudge(restAt(3), -1)).position).toBe(2)
  })

  it('stacks repeated presses', () => {
    expect(run(nudge(nudge(restAt(0), 1), 1)).position).toBe(2)
  })
})

describe('returnToStart', () => {
  it('rolls back to the first word by the shorter way round', () => {
    expect(run(returnToStart(restAt(2))).position).toBe(0)
    expect(run(returnToStart(restAt(5))).position).toBe(6)
    expect(slotAt(run(returnToStart(release(10.4, 30))).position)).toBe(0)
  })
})

describe('random spins', () => {
  it('gives every word the same chance', () => {
    const draws = 1200
    const counts = Array.from({ length: SLOT_COUNT }, () => 0)

    for (let i = 0; i < draws; i++) {
      // Evenly spaced draws stand in for a uniform random source
      const travel = randomTravel(WHEEL_FEEL.singleTravel, () => (i + 0.5) / draws)
      counts[slotAt(run(release(0, -speedForTravel(travel))).position)]++
    }

    expect(counts).toEqual(Array.from({ length: SLOT_COUNT }, () => draws / SLOT_COUNT))
  })

  it('stops the wheels left to right, within the speed cap, whatever the draws', () => {
    // Small seeded generator so a failure is repeatable
    let seed = 1
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return seed / 2147483647
    }

    for (let round = 0; round < 300; round++) {
      const spins = planSpins(5, random)
      const stops = spins.map(
        ({ travel, delay }) => delay + run(release(0, -speedForTravel(travel))).seconds
      )

      expect(stops).toEqual(stops.toSorted((a, b) => a - b))
      expect(stops[4]).toBeLessThan(8)
      expect(Math.max(...spins.map(({ travel }) => speedForTravel(travel)))).toBeLessThan(
        WHEEL_FEEL.maxSpeed
      )
    }
  })
})
