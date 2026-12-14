// @vitest-environment jsdom
// Bugs 1, 3 and 4 in the player: how-to (approved cue, tap to expand, clip), sounds + mute, movement checked when finished.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
vi.mock('../lib/track', () => ({ track: () => {}, trackPageView: () => {} }))
const h = vi.hoisted(() => ({ tones: [] as string[], unlocks: 0 }))
vi.mock('../lib/meterAudio', () => ({ playMeterTone: (k: string) => { h.tones.push(k); return Promise.resolve(true) }, unlockMeterAudio: () => { h.unlocks++ } }))
import { GuidedPlayer } from './GuidedPlayer'
import { PLAYER_COPY, PLAYER_EXTRA_COPY, type PlayerMovement } from '../lib/guidedPlayer'
import rows from '../lib/__fixtures__/baseLibrary-cues-20261130.json'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root | null = null; let host: HTMLDivElement
const vib: unknown[] = []
beforeEach(() => { vi.useFakeTimers(); h.tones.length = 0; h.unlocks = 0; vib.length = 0; localStorage.clear()
  Object.defineProperty(navigator, 'vibrate', { configurable: true, value: (p: unknown) => { vib.push(p); return true } }) })
afterEach(() => { act(() => root?.unmount()); root = null; host?.remove(); vi.useRealTimers(); delete (navigator as { vibrate?: unknown }).vibrate })
function mount(movements: PlayerMovement[], extra: Record<string, unknown> = {}) {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => { root!.render(createElement(GuidedPlayer, { copy: PLAYER_COPY!, movements, completedToday: false, onMarkComplete: () => {}, onClose: () => {}, ...extra })) })
}
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null
const btn = (t: string) => [...host.querySelectorAll('button')].find(b => b.textContent === t)!
const scmRow = (rows as Array<{ name: string; coaching_cue: string }>).find(r => r.name === 'SCM (Sternocleidomastoid) Stretch')!
const SCM: PlayerMovement = { id: 'scm', name: scmRow.name, dose: '3 sets x 30 sec each side', slot: 'stretch', cue: scmRow.coaching_cue, videoUrl: null }

describe('how-to (bug 1)', () => {
  it('"How to do it" under the name, collapsed; tap shows the approved cue byte for byte', () => {
    mount([SCM])
    const toggle = btn(PLAYER_EXTRA_COPY.howTo)
    expect(toggle.getAttribute('aria-expanded')).toBe('false'); expect(q('player-cue')).toBeNull()
    act(() => toggle.click())
    expect(q('player-cue')!.textContent).toBe(scmRow.coaching_cue)
    expect(host.textContent).not.toContain(PLAYER_EXTRA_COPY.watchDemo)
  })
  it('clip: a file plays inline, a page link shows "Watch demo"; no cue and no clip shows nothing new', () => {
    mount([{ ...SCM, videoUrl: 'https://romrx.io/videos/x.mp4' }]); act(() => btn(PLAYER_EXTRA_COPY.howTo).click())
    expect(host.querySelector('video')!.getAttribute('src')).toBe('https://romrx.io/videos/x.mp4'); act(() => root!.unmount()); host.remove()
    mount([{ ...SCM, videoUrl: 'https://example.com/demo' }]); act(() => btn(PLAYER_EXTRA_COPY.howTo).click())
    expect(host.querySelector('a')!.textContent).toBe('Watch demo'); act(() => root!.unmount()); host.remove()
    mount([{ ...SCM, cue: '', videoUrl: null }]); expect(q('player-howto')).toBeNull()
  })
  it('every Base movement in the data has a cue (the how-to always has text)', () => {
    for (const r of rows as Array<{ name: string; coaching_cue: string | null }>) expect((r.coaching_cue ?? '').trim().length, r.name).toBeGreaterThan(0)
  })
})

describe('sounds (bug 3)', () => {
  it('Start unlocks audio in the tap and plays the start tone; 3-2-1 ticks; end bell; vibrate each', () => {
    mount([{ id: 'r', name: 'Roll', dose: '10 sec', slot: 'foam' }])
    act(() => q('player-start')!.click())
    expect(h.unlocks).toBe(1); expect(h.tones).toEqual(['go'])
    act(() => { vi.advanceTimersByTime(10_000) })
    expect(h.tones).toEqual(['go', 'tick', 'tick', 'tick', 'ding'])
    expect(vib.length).toBe(5)
  })
  it('mute toggle: labels, aria-pressed, saved, and silences tones and vibration', () => {
    mount([{ id: 'r', name: 'Roll', dose: '5 sec', slot: 'foam' }])
    const m = q('player-mute')!
    expect(m.textContent).toBe(PLAYER_EXTRA_COPY.soundOn); expect(m.getAttribute('aria-pressed')).toBe('false')
    act(() => m.click())
    expect(m.textContent).toBe(PLAYER_EXTRA_COPY.soundOff); expect(m.getAttribute('aria-pressed')).toBe('true')
    expect(localStorage.getItem('romrx_player_muted')).toBe('1')
    act(() => q('player-start')!.click()); act(() => { vi.advanceTimersByTime(5000) })
    expect(h.tones).toEqual([]); expect(vib).toEqual([])
    act(() => root!.unmount()); host.remove()
    mount([{ id: 'r', name: 'Roll', dose: '5 sec', slot: 'foam' }])
    expect(q('player-mute')!.textContent).toBe(PLAYER_EXTRA_COPY.soundOff)
  })
})

describe('finishing a movement checks it off (bug 4)', () => {
  it('onMovementDone fires once per movement, after its last step (timer or Next)', () => {
    const done: string[] = []
    mount([{ id: 'a', name: 'A', dose: '2 sets x 10', slot: 'exercise' }, { id: 'b', name: 'B', dose: '5 sec', slot: 'foam' }], { onMovementDone: (id: string) => done.push(id) })
    act(() => btn(PLAYER_COPY!.next).click()); expect(done).toEqual([])
    act(() => btn(PLAYER_COPY!.next).click()); expect(done).toEqual(['a'])
    act(() => q('player-start')!.click()); act(() => { vi.advanceTimersByTime(5000) }); act(() => { vi.advanceTimersByTime(2000) })
    expect(done).toEqual(['a', 'b'])
  })
})
