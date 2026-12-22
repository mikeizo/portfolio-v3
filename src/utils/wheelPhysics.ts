/**
 * Prize-wheel physics. Pure functions, no DOM.
 *
 * Positions are measured in slots (1 = one word) and velocities in slots per
 * second. Position grows as the words move up. Each phase is solved exactly
 * rather than integrated, so where a wheel stops depends only on its launch
 * speed, never on the frame rate.
 */

/** Tune the feel of the wheels here */
export const WHEEL_FEEL = {
  /** Fraction of speed lost per second while coasting; lower spins longer */
  friction: 0.7,
  /** Speed at which a coasting wheel starts to settle into a slot */
  settleSpeed: 4,
  /** Seconds of travel projected ahead when choosing the slot to settle into */
  settleLookahead: 0.25,
  /** Softest pull into a slot at the end of a spin, for a drawn-out finish */
  spinPull: 6,
  /** Softest pull into a slot after a nudge, so it responds promptly */
  nudgePull: 11,
  /** Hardest pull into a slot */
  maxPull: 16,
  /** Fastest speed a swipe can give a wheel */
  maxSpeed: 40,
  /** Shortest distance travelled when one wheel is clicked */
  singleTravel: 18,
  /** Shortest distance travelled by the first wheel when all are spun */
  firstTravel: 12,
  /** Extra distance, and start delay in seconds, for each wheel after the first */
  staggerTravel: 6,
  staggerDelay: 0.4,
  /** Least time in seconds between one wheel stopping and the next */
  stopGap: 0.25
}

const REST_DISTANCE = 0.002
const REST_SPEED = 0.02

export interface WheelState {
  phase: 'idle' | 'coasting' | 'settling'
  position: number
  velocity: number
  /** Whole-number position being settled into (meaningful while settling) */
  target: number
  /** Strength of the pull towards the target (meaningful while settling) */
  pull: number
}

export const restAt = (position: number): WheelState => ({
  phase: 'idle',
  position,
  velocity: 0,
  target: position,
  pull: 0
})

/** Remainder that is never negative, for wrapping around a wheel */
export const wrap = (value: number, size: number): number => ((value % size) + size) % size

/** The word (0 to slotCount - 1) sitting between the arrows at a given position */
export const slotAt = (position: number, slotCount: number): number =>
  wrap(Math.round(position), slotCount)

const settleInto = (
  target: number,
  position: number,
  velocity: number,
  minPull: number
): WheelState => {
  const distance = Math.abs(target - position)
  // The strength at which a wheel starts settling without a visible lurch
  const smoothPull = distance > 0 ? (2 * Math.abs(velocity)) / distance : WHEEL_FEEL.maxPull

  return {
    phase: 'settling',
    position,
    velocity,
    target,
    pull: Math.min(Math.max(smoothPull, minPull), WHEEL_FEEL.maxPull)
  }
}

/** Lets go of a wheel at a given speed: fast ones coast, slow ones settle */
export const release = (position: number, velocity: number): WheelState => {
  const speed = Math.min(Math.abs(velocity), WHEEL_FEEL.maxSpeed)
  const capped = Math.sign(velocity) * speed

  if (speed > WHEEL_FEEL.settleSpeed) {
    return { phase: 'coasting', position, velocity: capped, target: position, pull: 0 }
  }

  return settleInto(
    Math.round(position + capped * WHEEL_FEEL.settleLookahead),
    position,
    capped,
    WHEEL_FEEL.nudgePull
  )
}

/** Moves a wheel by whole slots, stacking onto a move already in progress */
export const nudge = (state: WheelState, slots: number): WheelState => {
  const from = state.phase === 'settling' ? state.target : Math.round(state.position)
  return settleInto(from + slots, state.position, 0, WHEEL_FEEL.nudgePull)
}

/** Rolls a wheel back to its first word, whichever way round is shorter */
export const returnToStart = (state: WheelState, slotCount: number): WheelState =>
  settleInto(
    Math.round(state.position / slotCount) * slotCount,
    state.position,
    0,
    WHEEL_FEEL.nudgePull
  )

/** The speed that carries a wheel roughly `travel` slots before it stops */
export const speedForTravel = (travel: number): number => {
  const { friction, settleSpeed, settleLookahead } = WHEEL_FEEL
  return settleSpeed + friction * (travel - settleSpeed * settleLookahead)
}

/**
 * A random distance of at least `minTravel`. The range spans exactly one full
 * set of the wheel's words, which is what gives every word the same chance.
 */
export const randomTravel = (
  minTravel: number,
  slotCount: number,
  random: () => number = Math.random
): number => minTravel + random() * slotCount

const settle = (state: WheelState, seconds: number): WheelState => {
  const { target, pull } = state
  // Critically damped spring, solved exactly
  const offset = state.position - target
  const drift = state.velocity + pull * offset
  const decay = Math.exp(-pull * seconds)
  const nextOffset = (offset + drift * seconds) * decay
  const velocity = (state.velocity - pull * drift * seconds) * decay

  if (Math.abs(nextOffset) < REST_DISTANCE && Math.abs(velocity) < REST_SPEED) {
    return restAt(target)
  }

  return { ...state, position: target + nextOffset, velocity }
}

/** Advances a wheel by `seconds` */
export const step = (state: WheelState, seconds: number): WheelState => {
  if (state.phase === 'idle') return state
  if (state.phase === 'settling') return settle(state, seconds)

  const { friction, settleSpeed } = WHEEL_FEEL
  const untilSettle = Math.log(Math.abs(state.velocity) / settleSpeed) / friction
  const coastFor = Math.min(seconds, untilSettle)
  const velocity = state.velocity * Math.exp(-friction * coastFor)
  const position = state.position + (state.velocity - velocity) / friction

  if (seconds < untilSettle) return { ...state, position, velocity }

  const target = Math.round(position + velocity * WHEEL_FEEL.settleLookahead)
  return settle(settleInto(target, position, velocity, WHEEL_FEEL.spinPull), seconds - coastFor)
}

export interface PlannedSpin {
  travel: number
  delay: number
}

/** How long a wheel spins before it comes to rest */
const spinSeconds = (travel: number): number => {
  const frame = 1 / 60
  let state = release(0, speedForTravel(travel))
  let frames = 0

  while (state.phase !== 'idle') {
    state = step(state, frame)
    frames++
  }

  return frames * frame
}

/**
 * Plans a spin of every wheel so that they stop one after another. A wheel that
 * would stop too soon after its neighbor starts later instead, which leaves the
 * word it lands on untouched.
 */
export const planSpins = (
  slotCounts: number[],
  random: () => number = Math.random
): PlannedSpin[] => {
  let previousStop = -Infinity

  return slotCounts.map((slotCount, index) => {
    const minTravel = WHEEL_FEEL.firstTravel + index * WHEEL_FEEL.staggerTravel
    const travel = randomTravel(minTravel, slotCount, random)
    const duration = spinSeconds(travel)
    const delay = Math.max(
      index * WHEEL_FEEL.staggerDelay,
      previousStop + WHEEL_FEEL.stopGap - duration
    )

    previousStop = delay + duration
    return { travel, delay }
  })
}
