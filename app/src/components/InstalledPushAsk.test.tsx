// @vitest-environment jsdom
// Win-back (Grant 4:23 PM ET, Kai v3 L35): the push ask on My Protocol (the web app's start page) once ROMRx is opened from
// the iPhone Home Screen. Installed iPhone only; read-only load; prompt only after a tap.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const G = globalThis as unknown as { __prefRow: Record<string, unknown> | null }
G.__prefRow = null
vi.mock('../lib/supabase', () => {
  function chain(table = ''): unknown {
    const result = { data: table === 'notification_preferences' ? (globalThis as unknown as { __prefRow: unknown }).__prefRow : null, error: null }
    const fn = (..._a: unknown[]) => proxy
    const proxy: unknown = new Proxy(fn, { get(_t, prop) { if (prop === 'then') return (res: (v: unknown) => unknown) => Promise.resolve(result).then(res); return proxy }, apply() { return proxy } })
    return proxy
  }
  return { supabase: { from: (t: string) => chain(t) } }
})
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, session: { access_token: 'tok' }, loading: false }) }))
vi.mock('../lib/track', () => ({ track: vi.fn() }))
import { InstalledPushAsk } from './InstalledPushAsk'

const UA_IPHONE_INSTALLED = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
const UA_IPHONE_SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'
const UA_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'
let ua = UA_IPHONE_INSTALLED; let standalone = true
const requestPermission = vi.fn(async () => 'granted')
const sub = { endpoint: 'https://push.example/ep', toJSON: () => ({}), unsubscribe: vi.fn(async () => true) }
let liveSub: typeof sub | null = null
const subscribe = vi.fn(async () => sub)
const getRegistration = vi.fn(async () => ({ pushManager: { subscribe, getSubscription: async () => liveSub } }))
let host: HTMLDivElement; let root: Root

beforeEach(() => {
  ua = UA_IPHONE_INSTALLED; standalone = true; liveSub = null; G.__prefRow = null; localStorage.clear()
  for (const m of [requestPermission, subscribe, getRegistration]) m.mockClear()
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{"ok":true}', { status: 200 })))
  vi.stubEnv('VITE_SUPABASE_URL', 'https://test-project.supabase.co'); vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon'); vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'test-vapid-key')
  vi.stubGlobal('Notification', Object.assign(function Notification() {}, { requestPermission }))
  vi.stubGlobal('PushManager', function PushManager() {})
  Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration } })
  Object.defineProperty(navigator, 'userAgent', { configurable: true, get: () => ua })
  window.matchMedia = ((q: string) => ({ matches: q.includes('standalone') && standalone })) as never
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); delete (navigator as unknown as { serviceWorker?: unknown }).serviceWorker; delete (navigator as unknown as { userAgent?: unknown }).userAgent })
async function settle() { for (let i = 0; i < 6; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }
async function render() { await act(async () => { root.render(<InstalledPushAsk />) }); await settle() }
const card = () => host.querySelector('[data-testid="installed-push-ask"]')

describe('installed iPhone push ask', () => {
  it('installed iPhone, push off: shows the push switch OFF; no prompt on load', async () => {
    await render()
    expect(card()).not.toBeNull()
    expect(card()!.querySelector('[role="switch"]')!.getAttribute('aria-checked')).toBe('false')
    expect(requestPermission).not.toHaveBeenCalled()
    expect(subscribe).not.toHaveBeenCalled()
  })
  it('tap turns push on (prompt only after the tap)', async () => {
    await render()
    await act(async () => { (card()!.querySelector('[role="switch"]') as HTMLButtonElement).click() }); await settle()
    expect(requestPermission).toHaveBeenCalledTimes(1)
    expect(subscribe).toHaveBeenCalledTimes(1)
    expect(card()!.querySelector('[role="switch"]')!.getAttribute('aria-checked')).toBe('true')
  })
  it('already subscribed on this device: nothing shown', async () => {
    G.__prefRow = { push_reminders: true }; liveSub = sub
    await render()
    expect(card()).toBeNull()
  })
  it('Not now hides it on this device', async () => {
    await render()
    await act(async () => { (Array.from(card()!.querySelectorAll('button')).find(b => b.textContent === 'Not now') as HTMLButtonElement).click() }); await settle()
    expect(card()).toBeNull()
    expect(localStorage.getItem('romrx_hq_winback_installed_push_ask_dismissed')).toBe('1')
  })
  it('iPhone Safari not installed, Android and desktop: nothing shown, nothing read', async () => {
    for (const [u, sa] of [[UA_IPHONE_SAFARI, false], [UA_ANDROID, false], [UA_ANDROID, true]] as const) {
      ua = u; standalone = sa
      act(() => root.unmount()); root = createRoot(host)
      await render()
      expect(card()).toBeNull()
    }
    expect(getRegistration).not.toHaveBeenCalled()
  })
})
