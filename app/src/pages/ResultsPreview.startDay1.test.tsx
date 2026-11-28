// @vitest-environment jsdom
// Win-back change 3 (Grant 4:34 PM ET): "Start day 1" on the results screen. Users without Base do not see the button;
// the existing Unlock button stays as is and still goes to checkout. Users who already have Base (base_status active)
// see Start day 1, which opens Protocol day 1 directly with no checkout.
// Change 1 wiring: an active Base user straight after an assessment goes to the after-assessment screen first.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const S = globalThis as unknown as { __baseStatus: string; __justAssessed: boolean }
S.__baseStatus = 'none'; S.__justAssessed = false
const USER = { id: 'u1', email: 'user@example.com', user_metadata: {} }
const SESSION = { access_token: 'user-access-token', user: USER }

vi.mock('../lib/supabase', () => {
  function chain(data: unknown = null): unknown {
    const result = { data, error: null }
    const fn = (..._a: unknown[]) => proxy
    const proxy: unknown = new Proxy(fn, {
      get(_t, prop) {
        if (prop === 'then') return (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => Promise.resolve(result).then(res, rej)
        return proxy
      },
      apply() { return proxy },
    })
    return proxy
  }
  return {
    supabase: {
      from: (t: string) => {
        if (t === 'users') return chain({ base_status: (globalThis as unknown as { __baseStatus: string }).__baseStatus })
        if (t === 'assessments') return chain({
          id: 'a1', assessed_at: '2026-11-20T12:00:00Z',
          hip_er_l: 30, hip_er_r: 40, hip_ir_l: 20, hip_ir_r: 21, hip_abd_l: 10, hip_abd_r: 11, hip_flex_l: 90, hip_flex_r: 92,
          shoulder_er_l: 80, shoulder_er_r: 81, shoulder_flex_l: 150, shoulder_flex_r: 151, ankle_df_l: 8, ankle_df_r: 9,
          cervical_lat_l: 30, cervical_lat_r: 31,
        })
        return chain(null)
      },
      auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
    },
  }
})
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: USER, session: SESSION, loading: false, signOut: vi.fn() }) }))
vi.mock('../lib/hipFlexCutover', () => ({ useHipFlexCutover: () => null, loadHipScoredIds: async () => new Set() }))
vi.mock('../lib/hipFlexGate', () => ({ gateAssessment: (a: unknown) => a }))
vi.mock('../lib/track', () => ({ track: vi.fn() }))
vi.mock('../components/ReminderOptIn', () => ({ ReminderOptIn: () => null }))
vi.mock('../components/ResultsSurvey', () => ({ ResultsSurvey: () => null }))
vi.mock('../lib/resultsSurvey', () => ({ SHOW_RESULTS_SURVEY: false, P1_18B_WORDS: { skip: 'Skip', thanks: 't', error: 'e' } }))
vi.mock('../lib/whatChanged', () => ({
  WHAT_CHANGED_COPY: { title: 'x' },
  WHAT_CHANGED_PATH: '/dashboard/what-changed',
  takeJustAssessed: () => (globalThis as unknown as { __justAssessed: boolean }).__justAssessed,
}))

import { ResultsPreview } from './ResultsPreview'

const fetchCalls: { url: string; body: Record<string, unknown> | null }[] = []
const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  fetchCalls.push({ url: String(input), body: init?.body ? JSON.parse(String(init.body)) : null })
  return new Response(JSON.stringify({ url: 'https://checkout.stripe.com/test' }), { status: 200 })
})
let host: HTMLDivElement; let root: Root
const hrefs: string[] = []

function Where() { const l = useLocation(); return <p data-testid="where">{l.pathname + l.search}</p> }

beforeEach(() => {
  S.__baseStatus = 'none'; S.__justAssessed = false; fetchCalls.length = 0; hrefs.length = 0; fetchSpy.mockClear()
  vi.stubGlobal('fetch', fetchSpy)
  vi.stubEnv('VITE_SUPABASE_URL', 'https://test-project.supabase.co')
  vi.stubEnv('VITE_SUPABASE_ANON_KEY', 'test-anon-key')
  Object.defineProperty(window, 'location', { configurable: true, value: { get href() { return 'http://localhost/' }, set href(v: string) { hrefs.push(v) }, assign() {}, replace() {}, hash: '', search: '' } })
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
})
afterEach(() => { act(() => root.unmount()); host.remove(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

async function settle(n = 12) { for (let i = 0; i < n; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }
async function render() {
  await act(async () => {
    root.render(
      <MemoryRouter initialEntries={['/onboarding/results']}>
        <Routes>
          <Route path="/onboarding/results" element={<ResultsPreview />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    )
  })
  await settle()
}
const btn = () => host.querySelector('[data-testid="results-start-day1"]') as HTMLButtonElement | null

describe('win-back change 3: Start day 1 gating (Grant 4:34 PM ET)', () => {
  const unlockBtn = () => Array.from(host.querySelectorAll('button')).find(b => b.textContent?.includes('Unlock My Dashboard'))

  for (const status of ['none', 'inactive', 'canceled', 'past_due']) {
    it(`without Base (base_status ${status}): no Start day 1 button; Unlock stays and still goes to checkout`, async () => {
      S.__baseStatus = status
      await render()
      expect(host.querySelectorAll('[data-testid="results-start-day1"]')).toHaveLength(0)
      expect(host.textContent).not.toContain('Start day 1')
      const unlock = unlockBtn()
      expect(unlock).toBeTruthy()
      expect(unlock!.textContent).toMatch(/Unlock My Dashboard \(\$60\/yr\)/)
      await act(async () => { unlock!.click() }); await settle()
      const co = fetchCalls.filter(c => c.url.includes('/functions/v1/create-checkout-session'))
      expect(co).toHaveLength(1)
      expect(co[0].body).toEqual({ mode: 'base', user_id: 'u1', email: 'user@example.com' })
      expect(hrefs).toEqual(['https://checkout.stripe.com/test'])
      expect(host.querySelector('[data-testid="where"]')).toBeNull()
    })
  }

  it('with Base (base_status active), not just after an assessment: Start day 1 shows, Unlock does not, and the button opens Protocol day 1 with no checkout', async () => {
    S.__baseStatus = 'active'; S.__justAssessed = false
    await render()
    expect(host.querySelectorAll('[data-testid="results-start-day1"]')).toHaveLength(1)
    expect(btn()!.textContent).toBe('Start day 1')
    expect(unlockBtn()).toBeUndefined()
    await act(async () => { btn()!.click() }); await settle()
    expect(fetchCalls.filter(c => c.url.includes('create-checkout-session'))).toHaveLength(0)
    expect(hrefs).toEqual([])
    expect(host.querySelector('[data-testid="where"]')!.textContent).toBe('/dashboard/my-protocol')
  })

  it('active Base user straight after an assessment: the after-assessment screen first, then What changed', async () => {
    S.__baseStatus = 'active'; S.__justAssessed = true
    await render()
    expect(host.querySelector('[data-testid="where"]')!.textContent).toBe('/onboarding/next-steps?next=%2Fdashboard%2Fwhat-changed')
  })
})
