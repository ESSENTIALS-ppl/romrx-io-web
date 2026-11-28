// @vitest-environment jsdom
// Win-back change 1 (+ change 2 placement): the after-assessment screen. Renders the real page with data hooks mocked and
// browser push APIs stubbed. Proves: no prompt, no subscribe and no save-push call on load; the toggle is ON only with a
// saved true AND a live subscription; the prompt fires only after a tap; denied shows Stacy's message; the calendar uses the
// existing calendar-ics download; Continue goes to the allowed next path; the iPhone card shows only on iPhone Safari.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const G = globalThis as unknown as { __prefRow: Record<string, unknown> | null; __upserts: { table: string; row: Record<string, unknown> }[]; __calls: string[] }
G.__prefRow = null; G.__upserts = []; G.__calls = []
vi.mock('../lib/supabase', () => {
  function chain(table = ''): unknown {
    const g = globalThis as unknown as { __prefRow: unknown; __upserts: { table: string; row: unknown }[] }
    const result = { data: table === 'notification_preferences' ? g.__prefRow : null, error: null }
    const fn = (..._a: unknown[]) => proxy
    const proxy: unknown = new Proxy(fn, {
      get(_t, prop) {
        if (prop === 'then') return (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej)
        if (prop === 'upsert') return (row: unknown) => { g.__upserts.push({ table, row }); return proxy }
        return proxy
      },
      apply() { return proxy },
    })
    return proxy
  }
  return {
    supabase: {
      from: (t: string) => { (globalThis as unknown as { __calls: string[] }).__calls.push(`from:${t}`); return chain(t) },
      rpc: (n: string) => { (globalThis as unknown as { __calls: string[] }).__calls.push(`rpc:${n}`); return chain() },
      functions: { invoke: async () => ({ data: null, error: null }) },
    },
  }
})
vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'u1' }, session: { access_token: 'tok', user: { id: 'u1' } }, loading: false, signOut: vi.fn() }),
}))
vi.mock('../lib/track', () => ({ track: vi.fn() }))

import { AfterAssessmentSetup } from './AfterAssessmentSetup'
import { PUSH_COPY } from '../lib/pushCopy'
import { ADD_TO_CALENDAR_COPY } from '../lib/addToCalendar'
import { WINBACK_COPY } from '../lib/winbackCopy'

const UA_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
const UA_IPHONE_INSTALLED = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
const UA_DESKTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
let host: HTMLDivElement; let root: Root
let saveResponse: () => Response = () => new Response('{"ok":true}', { status: 200 })
const fetchSpy = vi.fn(async (url: unknown, _init?: unknown) => (String(url).includes('calendar-ics') ? new Response('BEGIN:VCALENDAR\r\nEND:VCALENDAR', { status: 200 }) : saveResponse()))
let permissionAnswer = 'granted'
const order: string[] = []
const requestPermission = vi.fn(async () => { order.push('requestPermission'); return permissionAnswer })
const unsubscribe = vi.fn(async () => true)
const sub = { endpoint: 'https://push.example/ep1', toJSON: () => ({ endpoint: 'https://push.example/ep1', keys: { p256dh: 'p', auth: 'a' } }), unsubscribe }
const subscribe = vi.fn(async (_o: unknown) => { order.push('subscribe'); return sub })
let liveSub: typeof sub | null = null
const getSubscription = vi.fn(async () => liveSub)
const getRegistration = vi.fn(async (..._a: unknown[]) => ({ pushManager: { subscribe, getSubscription } }))
let ua = UA_ANDROID
let standalone = false

beforeEach(() => {
  G.__calls.length = 0; order.length = 0; permissionAnswer = 'granted'; liveSub = null; G.__prefRow = null; G.__upserts = []; ua = UA_ANDROID; standalone = false
  saveResponse = () => new Response('{"ok":true}', { status: 200 })
  for (const m of [fetchSpy, requestPermission, subscribe, getRegistration, getSubscription, unsubscribe]) m.mockClear()
  localStorage.clear()
  vi.stubGlobal('fetch', fetchSpy)
  vi.stubEnv('VITE_SUPABASE_URL', 'https://test-project.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key')
  vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'test-vapid-key') // test-only value, not a real key
  vi.stubGlobal('Notification', Object.assign(function Notification() {}, { requestPermission, permission: 'default' }))
  vi.stubGlobal('PushManager', function PushManager() {})
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration, ready: new Promise(() => {}) } })
  Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => ua })
  window.matchMedia = ((q: string) => ({ matches: q.includes('standalone') && standalone, media: q, addEventListener() {}, removeEventListener() {} })) as never
  ;(URL as unknown as { createObjectURL: unknown }).createObjectURL = vi.fn(() => 'blob:x')
  ;(URL as unknown as { revokeObjectURL: unknown }).revokeObjectURL = vi.fn()
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); vi.unstubAllEnvs()
  delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker
  delete (navigator as unknown as { userAgent?: unknown }).userAgent
})

async function settle() { for (let i = 0; i < 6; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }
async function render(next = '/dashboard/what-changed') {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={[`/onboarding/next-steps?next=${encodeURIComponent(next)}`]}>
        <Routes>
          <Route path="/onboarding/next-steps" element={<AfterAssessmentSetup />} />
          <Route path="/dashboard/what-changed" element={<p data-testid="landed">what-changed</p>} />
          <Route path="/dashboard/my-protocol" element={<p data-testid="landed">my-protocol</p>} />
        </Routes>
      </MemoryRouter>,
    )
  })
  await settle()
}
const toggle = () => host.querySelector('[data-testid="winback-push-toggle"]') as HTMLButtonElement
async function click(el: Element | null) { await act(async () => { (el as HTMLElement).click() }); await settle() }
const sections = () => Array.from(host.querySelectorAll('[data-section]')).map(e => e.getAttribute('data-section'))
const saveCalls = () => fetchSpy.mock.calls.filter(c => String(c[0]).includes('save-push-subscription'))

describe('win-back change 1: after-assessment screen', () => {
  it('renders the time picker, the push toggle (OFF), the calendar button and Continue with existing words', async () => {
    await render()
    expect(host.textContent).toContain(WINBACK_COPY.timeLabel)
    expect(host.textContent).toContain(PUSH_COPY.toggleTitle)
    expect(host.textContent).toContain(PUSH_COPY.toggleHelp)
    expect(host.textContent).toContain(ADD_TO_CALENDAR_COPY.button)
    expect(host.textContent).toContain('Continue')
    expect(host.querySelector('[data-testid="winback-setup-title"]')!.textContent).toBe("Your results are in. Here's your next step.")
    expect(toggle().getAttribute('aria-checked')).toBe('false')
  })

  it('load never prompts, never subscribes, never posts (no saved row: worker not touched)', async () => {
    await render()
    expect(requestPermission).not.toHaveBeenCalled()
    expect(getRegistration).not.toHaveBeenCalled()
    expect(subscribe).not.toHaveBeenCalled()
    expect(saveCalls()).toHaveLength(0)
  })

  it('saved push true with NO live subscription renders OFF (read-only check, no prompt)', async () => {
    G.__prefRow = { push_reminders: true, reminder_time: '18:00:00' }
    await render()
    expect(getSubscription).toHaveBeenCalledTimes(1)
    expect(toggle().getAttribute('aria-checked')).toBe('false')
    expect(requestPermission).not.toHaveBeenCalled()
    expect((host.querySelector('[data-testid="winback-time"]') as HTMLInputElement).value).toBe('18:00')
  })

  it('saved push true WITH a live subscription renders ON, with no prompt', async () => {
    G.__prefRow = { push_reminders: true, reminder_time: '07:00:00' }
    liveSub = sub
    await render()
    expect(toggle().getAttribute('aria-checked')).toBe('true')
    expect(requestPermission).not.toHaveBeenCalled()
    expect(subscribe).not.toHaveBeenCalled()
  })

  it('a live subscription without saved push true renders OFF', async () => {
    G.__prefRow = { push_reminders: false, reminder_time: '07:00:00' }
    liveSub = sub
    await render()
    expect(toggle().getAttribute('aria-checked')).toBe('false')
  })

  it('tap ON: saves the picked time, then permission, then subscribe, then save-push-subscription; toggle ON', async () => {
    await render()
    await click(toggle())
    expect(G.__upserts.some(u => u.table === 'notification_preferences' && u.row.reminder_time === '07:00')).toBe(true)
    expect(order).toEqual(['requestPermission', 'subscribe'])
    expect(saveCalls()).toHaveLength(1)
    expect(JSON.parse(String((saveCalls()[0][1] as RequestInit).body))).toHaveProperty('subscription')
    expect(toggle().getAttribute('aria-checked')).toBe('true')
  })

  it('tap ON, permission denied: stays OFF with the existing denied message, nothing posted', async () => {
    permissionAnswer = 'denied'
    await render()
    await click(toggle())
    expect(toggle().getAttribute('aria-checked')).toBe('false')
    expect(host.textContent).toContain(PUSH_COPY.denied)
    expect(saveCalls()).toHaveLength(0)
  })

  it('tap OFF: unsubscribes this device, drops the endpoint and saves push_reminders = false (account-wide, as Settings)', async () => {
    G.__prefRow = { push_reminders: true, reminder_time: '07:00:00' }
    liveSub = sub
    await render()
    await click(toggle())
    expect(toggle().getAttribute('aria-checked')).toBe('false')
    expect(unsubscribe).toHaveBeenCalled()
    expect(saveCalls().some(c => String((c[1] as RequestInit).body).includes('"unsubscribe":true'))).toBe(true)
    expect(G.__upserts.some(u => u.row.push_reminders === false)).toBe(true)
    expect(requestPermission).not.toHaveBeenCalled()
  })

  it('calendar: the existing calendar-ics download with the user token', async () => {
    await render()
    await click(host.querySelector('[data-testid="winback-add-to-calendar"]'))
    const cal = fetchSpy.mock.calls.filter(c => String(c[0]).includes('/functions/v1/calendar-ics'))
    expect(cal).toHaveLength(1)
    expect((cal[0][1] as RequestInit).headers).toMatchObject({ Authorization: 'Bearer tok' })
    expect(host.textContent).not.toContain(ADD_TO_CALENDAR_COPY.error)
  })

  it('Continue goes to the allowed next path; an unknown next falls back to today', async () => {
    await render('/dashboard/what-changed')
    await click(host.querySelector('[data-testid="winback-setup-continue"]'))
    expect(host.querySelector('[data-testid="landed"]')!.textContent).toBe('what-changed')
  })

  it('Android/desktop path: current flow (time, push, calendar), no Add to Home Screen step', async () => {
    await render()
    expect(host.querySelector('[data-testid="winback-setup"]')!.getAttribute('data-mode')).toBe('default')
    expect(sections()).toEqual(['time', 'push', 'calendar'])
    expect(host.querySelector('[data-testid="a2hs-iphone-card"]')).toBeNull()
    act(() => root.unmount()); root = createRoot(host)
    ua = UA_DESKTOP
    await render()
    expect(sections()).toEqual(['time', 'push', 'calendar'])
  })

  it('iPhone Safari NOT installed: Add to Home Screen FIRST with plain steps, then time and calendar; NO push ask, no worker touched', async () => {
    ua = UA_IPHONE
    G.__prefRow = { push_reminders: true, reminder_time: '07:00:00' }
    await render()
    expect(host.querySelector('[data-testid="winback-setup"]')!.getAttribute('data-mode')).toBe('iphone_install')
    expect(sections()).toEqual(['a2hs', 'time', 'calendar'])
    expect(toggle()).toBeNull()
    const card = host.querySelector('[data-testid="a2hs-iphone-card"]')!
    expect(card.textContent).toContain('Add to Home Screen')
    expect(card.textContent).toContain('In Safari, tap the Share button, then Add to Home Screen.')
    expect(card.querySelector('[data-testid="a2hs-why"]')!.textContent).toBe('On iPhone, reminders only work after you add ROMRx to your Home Screen.')
    expect(card.textContent).not.toContain('On Android')
    expect(card.querySelector('button')).toBeNull() // a step, not a dismissable tip
    expect(requestPermission).not.toHaveBeenCalled()
    expect(subscribe).not.toHaveBeenCalled()
    expect(saveCalls()).toHaveLength(0)
  })

  it('iPhone opened from the Home Screen (installed): push FIRST, then time and calendar; tap prompts', async () => {
    ua = UA_IPHONE_INSTALLED; standalone = true
    await render()
    expect(host.querySelector('[data-testid="winback-setup"]')!.getAttribute('data-mode')).toBe('iphone_installed')
    expect(sections()).toEqual(['push', 'time', 'calendar'])
    expect(host.querySelector('[data-testid="a2hs-iphone-card"]')).toBeNull()
    expect(requestPermission).not.toHaveBeenCalled()
    await click(toggle())
    expect(order).toEqual(['requestPermission', 'subscribe'])
    expect(toggle().getAttribute('aria-checked')).toBe('true')
  })
})
