import { describe, it, expect, vi } from 'vitest'
vi.mock('./meterAudio', () => ({ playMeterTone: vi.fn(), unlockMeterAudio: vi.fn() }))
import { playerCue, readPlayerMuted, writePlayerMuted, canVibrate, PLAYER_MUTE_KEY, VIBRATE_PATTERN, unlockPlayerAudio } from './playerSound'
import * as meter from './meterAudio'

describe('player sounds (bug 3)', () => {
  it('start = GO tone, tick = countdown tick, end = bell; vibration where navigator.vibrate exists', () => {
    const tone = vi.fn(); const vibrate = vi.fn(() => true)
    expect(playerCue('start', false, { tone, nav: { vibrate } })).toEqual({ sound: true, vibrate: true })
    playerCue('tick', false, { tone, nav: { vibrate } }); playerCue('end', false, { tone, nav: { vibrate } })
    expect(tone.mock.calls.map(c => c[0])).toEqual(['go', 'tick', 'ding'])
    expect(vibrate.mock.calls.map(c => (c as unknown[])[0])).toEqual([VIBRATE_PATTERN.start, VIBRATE_PATTERN.tick, VIBRATE_PATTERN.end])
  })
  it('iPhone Safari / home screen app: no navigator.vibrate, so sound only and nothing throws', () => {
    const tone = vi.fn()
    expect(canVibrate({})).toBe(false)
    expect(playerCue('end', false, { tone, nav: {} })).toEqual({ sound: true, vibrate: false })
    expect(tone).toHaveBeenCalledWith('ding')
  })
  it('muted: no tone, no vibration', () => {
    const tone = vi.fn(); const vibrate = vi.fn()
    expect(playerCue('start', true, { tone, nav: { vibrate } })).toEqual({ sound: false, vibrate: false })
    expect(tone).not.toHaveBeenCalled(); expect(vibrate).not.toHaveBeenCalled()
  })
  it('mute is saved and read back', () => {
    const m = new Map<string, string>()
    const st = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } }
    expect(readPlayerMuted(st)).toBe(false)
    writePlayerMuted(true, st); expect(m.get(PLAYER_MUTE_KEY)).toBe('1'); expect(readPlayerMuted(st)).toBe(true)
    writePlayerMuted(false, st); expect(readPlayerMuted(st)).toBe(false)
  })
  it('unlock goes through the meter unlock (resume + silent buffer inside the tap)', () => {
    unlockPlayerAudio(); expect(meter.unlockMeterAudio).toHaveBeenCalledTimes(1)
  })
})
