// @vitest-environment jsdom
// Bug 4 (Jim iPhone Nov 30 3:46-3:51 PM ET; Asana 1221035561699006): Mark Today Complete showed "Completed today" but
// all six movement circles stayed empty. One source of truth: the same protocol_sessions / protocol_completions records.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { newStore, fakeSupabase, type Store } from '../test/fakeSupabase'
const h = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('../lib/supabase', () => ({ get supabase() { return h.client } }))
vi.mock('../lib/track', () => ({ track: () => {}, trackPageView: () => {} }))
vi.mock('../lib/meterAudio', () => ({ playMeterTone: () => Promise.resolve(true), unlockMeterAudio: () => {} }))
import { TodayCard, groupByJoint } from './MyProtocol'
import rows from '../lib/__fixtures__/baseLibrary-cues-20261130.json'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const lib = groupByJoint(rows as never)
const ranked = [0, 1, 2].map(() => ({ def: { key: 'cervical_ext', label: 'Neck Extension', rxKey: 'cervical_ext', why: '' }, score: 0 }))
const USER = 'u-test'
let roots: Root[] = []; let hosts: HTMLDivElement[] = []
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date(2026, 10, 30, 15, 46))
  localStorage.clear(); localStorage.setItem(`romrx_hq_session_length_${USER}`, 'full')
})
afterEach(() => { act(() => roots.forEach(r => r.unmount())); roots = []; hosts.forEach(x => x.remove()); hosts = []; vi.useRealTimers() })

async function device(store: Store) {
  h.client = fakeSupabase(store)
  const host = document.createElement('div'); document.body.appendChild(host); hosts.push(host)
  const root = createRoot(host); roots.push(root)
  await act(async () => { root.render(createElement(MemoryRouter, null, createElement(TodayCard, { ranked: ranked as never, rxLibrary: lib, areaLibrary: lib, assessedAt: '2026-11-20T15:00:00Z', userId: USER, assessmentId: 'as-1' }))) })
  for (let k = 0; k < 5; k++) await act(async () => {})
  const circles = () => [...host.querySelectorAll('[data-testid="movement-check"]')] as HTMLButtonElement[]
  const checked = () => circles().map(c => c.getAttribute('aria-pressed') === 'true')
  const completed = () => host.textContent!.includes('Completed today')
  const markBtn = () => [...host.querySelectorAll('button')].find(b => b.textContent === 'Mark Today Complete') ?? null
  const settle = async () => { for (let k = 0; k < 6; k++) await act(async () => {}) }
  return { host, circles, checked, completed, markBtn, settle }
}
const ALL = [true, true, true, true, true, true]

describe('Today card: one source of truth (bug 4)', () => {
  it('Mark Today Complete checks all six movements, writes one row each, and survives a reload', async () => {
    const store = newStore()
    const d = await device(store)
    expect(d.circles().length).toBe(6)
    expect(d.checked()).toEqual([false, false, false, false, false, false])
    await act(async () => { d.markBtn()!.click() }); await d.settle()
    expect(d.completed()).toBe(true)
    expect(d.checked()).toEqual(ALL)
    expect(store.protocol_sessions).toHaveLength(1)
    expect(store.protocol_completions.filter(r => r.exercise_id)).toHaveLength(6)
    expect(store.log.indexOf('insert protocol_completions 6')).toBeLessThan(store.log.findIndex(l => l.startsWith('upsert protocol_sessions')))
    localStorage.clear(); localStorage.setItem(`romrx_hq_session_length_${USER}`, 'full')
    const again = await device(store)
    expect(again.completed()).toBe(true); expect(again.checked()).toEqual(ALL)
  })
  it('checking every movement one by one marks the day done; another device sees it', async () => {
    const store = newStore()
    const d = await device(store)
    for (let k = 0; k < 6; k++) { await act(async () => { d.circles()[k].click() }); await d.settle() }
    expect(d.checked()).toEqual(ALL); expect(d.completed()).toBe(true)
    expect(store.protocol_sessions).toHaveLength(1); expect(store.protocol_completions).toHaveLength(6)
    const phone2 = await device(store)
    expect(phone2.completed()).toBe(true); expect(phone2.checked()).toEqual(ALL)
  })
  it('partial progress syncs across devices and does not mark the day', async () => {
    const store = newStore()
    const d = await device(store)
    await act(async () => { d.circles()[0].click() }); await d.settle()
    await act(async () => { d.circles()[2].click() }); await d.settle()
    expect(d.completed()).toBe(false)
    const other = await device(store)
    expect(other.checked()).toEqual([true, false, true, false, false, false])
    expect(store.protocol_sessions).toHaveLength(0)
  })
  it('unchecking one movement on a done day un-does the day; the other five stay checked, everywhere', async () => {
    const store = newStore()
    const d = await device(store)
    await act(async () => { d.markBtn()!.click() }); await d.settle()
    await act(async () => { d.circles()[1].click() }); await d.settle()
    expect(d.completed()).toBe(false)
    expect(d.checked()).toEqual([true, false, true, true, true, true])
    expect(store.protocol_sessions).toHaveLength(0)
    const other = await device(store)
    expect(other.completed()).toBe(false); expect(other.checked()).toEqual([true, false, true, true, true, true])
    await act(async () => { d.circles()[1].click() }); await d.settle()
    expect(d.completed()).toBe(true); expect(store.protocol_sessions).toHaveLength(1)
  })
  it('saving the day records the once-per-day session logged guard for this user and local date (persisted)', async () => {
    const store = newStore()
    const d = await device(store)
    expect(localStorage.getItem(`romrx_session_logged:${USER}:2026-11-30`)).toBeNull()
    await act(async () => { d.markBtn()!.click() }); await d.settle()
    expect(localStorage.getItem(`romrx_session_logged:${USER}:2026-11-30`)).toBe('1')
    await act(async () => { d.circles()[0].click() }); await d.settle() // uncheck: day un-done (kept)
    expect(d.completed()).toBe(false)
    expect(localStorage.getItem(`romrx_session_logged:${USER}:2026-11-30`)).toBe('1') // still logged today
  })
  it('a day marked before this fix (day row only, no movement rows) shows every circle checked', async () => {
    const store = newStore()
    store.protocol_sessions.push({ id: 'old', user_id: USER, session_date: '2026-11-30', protocol_day: 'P2' })
    store.protocol_completions.push({ id: 'trg', user_id: USER, exercise_id: null, protocol_session_id: 'old', completed_at: new Date(2026, 10, 30, 15, 50).toISOString() })
    const d = await device(store)
    expect(d.completed()).toBe(true); expect(d.checked()).toEqual(ALL)
  })
  it('finishing a movement in the player checks its circle (same records)', async () => {
    const store = newStore()
    const d = await device(store)
    await act(async () => { [...d.host.querySelectorAll('button')].find(b => b.textContent === 'Start')!.click() })
    const player = d.host.querySelector('[data-testid="guided-player"]')!
    const first = player.querySelector('h2')!.textContent
    for (let k = 0; k < 20 && player.querySelector('h2')!.textContent === first; k++) {
      await act(async () => { [...player.querySelectorAll('button')].find(b => b.textContent === 'Next')!.click() })
    }
    await d.settle()
    expect(d.checked()[0]).toBe(true)
    expect(d.checked().slice(1).some(Boolean)).toBe(false)
    expect(store.protocol_completions).toHaveLength(1)
  })
})
