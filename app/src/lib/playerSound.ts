/**
 * Guided player sounds and vibration (Nov 30 2026, Jim iPhone 3:46 PM ET: no sounds at timer start or end).
 *
 * Reuses the meter's Web Audio engine (lib/meterAudio.ts), whose tones and iOS unlock were tuned on Jim's iPhone:
 * - start: GO tone, 3-2-1 before the end: countdown tick, end: the bell (ding).
 * - unlockPlayerAudio() must run synchronously inside the Start tap (iOS Safari only lets a tap resume an AudioContext).
 * - Vibration uses navigator.vibrate where it exists (Android Chrome). iOS Safari and the iOS home screen app have no
 *   Vibration API, so iPhones get sound only.
 * - One mute toggle for the player, saved on this device (localStorage). Muted means no tones and no vibration.
 */
import { playMeterTone, unlockMeterAudio } from './meterAudio'

export const PLAYER_MUTE_KEY = 'romrx_player_muted'
export type PlayerCue = 'start' | 'tick' | 'end'

const TONE: Record<PlayerCue, 'go' | 'tick' | 'ding'> = { start: 'go', tick: 'tick', end: 'ding' }
export const VIBRATE_PATTERN: Record<PlayerCue, number | number[]> = { start: 120, tick: 40, end: [200, 100, 200] }

export function readPlayerMuted(storage: Pick<Storage, 'getItem'> | null = safeStorage()): boolean {
  try { return storage?.getItem(PLAYER_MUTE_KEY) === '1' } catch { return false }
}
export function writePlayerMuted(muted: boolean, storage: Pick<Storage, 'setItem'> | null = safeStorage()): void {
  try { storage?.setItem(PLAYER_MUTE_KEY, muted ? '1' : '0') } catch { /* private mode: in-memory only */ }
}
function safeStorage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage } catch { return null }
}

export function canVibrate(nav: unknown = typeof navigator === 'undefined' ? undefined : navigator): boolean {
  return !!nav && typeof (nav as { vibrate?: unknown }).vibrate === 'function'
}

/** Call inside the Start tap, before any await. Safe to call on every tap. */
export function unlockPlayerAudio(): void { unlockMeterAudio() }

/** Play one cue now. Returns what ran, for tests. */
export function playerCue(kind: PlayerCue, muted: boolean, deps: {
  tone?: (k: 'go' | 'tick' | 'ding') => unknown
  nav?: unknown
} = {}): { sound: boolean; vibrate: boolean } {
  if (muted) return { sound: false, vibrate: false }
  const tone = deps.tone ?? ((k) => { void playMeterTone(k) })
  const nav = deps.nav ?? (typeof navigator === 'undefined' ? undefined : navigator)
  let vibrated = false
  try { tone(TONE[kind]) } catch { /* no audio: the timer still works */ }
  if (canVibrate(nav)) {
    try { vibrated = (nav as { vibrate: (p: number | number[]) => boolean }).vibrate(VIBRATE_PATTERN[kind]) !== false } catch { /* ignore */ }
  }
  return { sound: true, vibrate: vibrated }
}
