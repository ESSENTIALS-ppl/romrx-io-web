// @vitest-environment jsdom
// Bug 2 in the real component, fake clock: counts to 0:00 and stops, Switch sides then side 2 runs, Done, then the next
// set waits for Start (never restarts itself). Every movement type: timed each-side, timed one-block, reps each-side, reps.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
vi.mock('../lib/track', () => ({ track: () => {}, trackPageView: () => {} }))
vi.mock('../lib/meterAudio', () => ({ playMeterTone: () => Promise.resolve(true), unlockMeterAudio: () => {} }))
import { GuidedPlayer } from './GuidedPlayer'
import { PLAYER_COPY, type PlayerMovement } from '../lib/guidedPlayer'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root | null = null; let host: HTMLDivElement
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-11-30T20:46:00Z')); localStorage.clear() })
afterEach(() => { act(() => root?.unmount()); root = null; host?.remove(); vi.useRealTimers() })
function mount(movements: PlayerMovement[]) {
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  act(() => { root!.render(createElement(GuidedPlayer, { copy: PLAYER_COPY!, movements, completedToday: false, onMarkComplete: () => {}, onClose: () => {} })) })
}
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`) as HTMLElement | null
const clock = () => q('player-clock')?.textContent
const label = () => host.querySelector('p.uppercase')?.textContent
const tick = (ms: number) => act(() => { vi.advanceTimersByTime(ms) })
const tapStart = () => act(() => { q('player-start')!.click() })
const tapNext = () => act(() => { [...host.querySelectorAll('button')].find(b => b.textContent === PLAYER_COPY!.next)!.click() })
const SCM: PlayerMovement = { id: 'scm', name: 'SCM (Sternocleidomastoid) Stretch', dose: '3 sets x 30 sec each side', slot: 'stretch' }

describe('GuidedPlayer timer (bug 2)', () => {
  it('SCM: 0:30 down to 0:00 and stops; Switch sides; side 2 runs; Done; Set 2 waits for Start', () => {
    mount([SCM])
    expect(label()).toBe('Set 1 of 3 · Side 1'); expect(clock()).toBe('0:30')
    tick(5000); expect(clock()).toBe('0:30')
    tapStart(); tick(10_000); expect(clock()).toBe('0:20')
    tick(20_000)
    expect(q('switch-sides')!.textContent).toBe('Switch sides')
    expect(label()).toBe('Set 1 of 3 · Side 2'); expect(clock()).toBe('0:30')
    tick(3000); tick(1000); expect(clock()).toBe('0:29')
    tick(29_000); expect(clock()).toBe('0:00')
    expect(q('player-done')!.textContent).toBe('Done')
    tick(2000)
    expect(label()).toBe('Set 2 of 3 · Side 1'); expect(clock()).toBe('0:30')
    tick(60_000); expect(clock()).toBe('0:30')
    expect(q('player-start')!.textContent).toBe('Start')
  })
  it('one-block hold: stops at 0:00 on Done, then the next movement, stopped', () => {
    mount([{ id: 'r', name: 'Roll', dose: '60-90 sec', slot: 'foam' }, { id: 'x', name: 'Next One', dose: '3 sets x 10 reps', slot: 'exercise' }])
    expect(label()).toBe('Set 1 of 1'); tapStart(); tick(60_000)
    expect(clock()).toBe('0:00'); expect(q('player-done')).not.toBeNull()
    tick(2000); expect(host.querySelector('h2')!.textContent).toBe('Next One')
  })
  it('last hold of the session ends on the finish screen, no restart', () => {
    mount([{ id: 'r', name: 'Roll', dose: '45', slot: 'foam' }])
    tapStart(); tick(45_000); tick(2000)
    expect(host.querySelector('h2')!.textContent).toBe(PLAYER_COPY!.doneTitle)
    tick(60_000); expect(host.querySelector('h2')!.textContent).toBe(PLAYER_COPY!.doneTitle)
  })
  it('pause and resume keep the time; Next while running stops (no carry-over run)', () => {
    mount([SCM])
    tapStart(); tick(5000); tapStart()
    expect(q('player-start')!.textContent).toBe('Resume'); tick(10_000); expect(clock()).toBe('0:25')
    tapStart(); tick(5000); expect(clock()).toBe('0:20')
    tapNext()
    expect(q('switch-sides')).not.toBeNull(); expect(clock()).toBe('0:30'); tick(10_000); expect(clock()).toBe('0:30')
    expect(q('switch-sides')).toBeNull()
  })
  it('reps each-side: Next from Side 1 shows Switch sides, then Side 2', () => {
    mount([{ id: 'b', name: 'Banded Lateral Neck Flexion', dose: '3 sets x 10 reps each side', slot: 'exercise' }])
    expect(label()).toBe('Set 1 of 3 · Side 1'); expect(q('player-start')).toBeNull()
    tapNext(); expect(q('switch-sides')!.textContent).toBe('Switch sides'); expect(label()).toBe('Set 1 of 3 · Side 2')
    tapNext(); expect(q('switch-sides')).toBeNull(); expect(label()).toBe('Set 2 of 3 · Side 1')
  })
})
