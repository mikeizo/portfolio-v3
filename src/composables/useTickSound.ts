import { onBeforeUnmount } from 'vue'
import { useStorage } from '@vueuse/core'

const STORAGE_KEY = 'randomizer-sound'
/** Five wheels at full speed would blur into noise, so ticks are spaced out */
const MIN_TICK_GAP = 0.03
const TICK_LENGTH = 0.03
const TICK_VOLUME = 0.3

/** Synthesised wheel tick with a remembered on/off setting, off by default */
export function useTickSound() {
  // Read after mount so the server and first client render agree
  const isSoundOn = useStorage(STORAGE_KEY, false, undefined, { initOnMounted: true })

  let context: AudioContext | null = null
  let tickBuffer: AudioBuffer | null = null
  let lastTickAt = 0

  function createTickBuffer(audio: AudioContext): AudioBuffer {
    const buffer = audio.createBuffer(1, audio.sampleRate * TICK_LENGTH, audio.sampleRate)
    const samples = buffer.getChannelData(0)

    for (let i = 0; i < samples.length; i++) {
      const time = i / audio.sampleRate
      const tone = Math.sin(2 * Math.PI * 1800 * time)
      const noise = Math.random() * 2 - 1
      samples[i] = (tone * 0.6 + noise * 0.4) * Math.exp(-time * 220) * TICK_VOLUME
    }

    return buffer
  }

  /** Browsers only allow audio after a user gesture, so call this from one */
  function unlockSound(): void {
    if (!isSoundOn.value) return
    context ??= new AudioContext()
    tickBuffer ??= createTickBuffer(context)
    if (context.state !== 'running') context.resume().catch(() => {})
  }

  function playTick(): void {
    if (!isSoundOn.value || !tickBuffer || context?.state !== 'running') return
    if (context.currentTime - lastTickAt < MIN_TICK_GAP) return

    lastTickAt = context.currentTime
    const source = context.createBufferSource()
    source.buffer = tickBuffer
    source.connect(context.destination)
    source.start()
  }

  function toggleSound(): void {
    isSoundOn.value = !isSoundOn.value
    unlockSound()
  }

  onBeforeUnmount(() => {
    context?.close().catch(() => {})
  })

  return { isSoundOn, playTick, toggleSound, unlockSound }
}
