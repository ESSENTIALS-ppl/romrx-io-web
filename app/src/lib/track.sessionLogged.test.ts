// @vitest-environment jsdom
// track() sends 'protocol_session_logged' at most once per user per local day; other events are untouched.
import { describe, it, expect, vi, beforeEach } from 'vitest'
const h = vi.hoisted(() => ({ inserts: [] as Array<{ event: string }> }))
vi.mock('./supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }) },
    from: () => ({ insert: async (row: { event: string }) => { h.inserts.push(row); return { error: null } } }),
  },
}))
import { track } from './track'
import { markSessionLogged } from './sessionLoggedOnce'
const flush = () => new Promise(r => setTimeout(r, 0))

beforeEach(() => { localStorage.clear(); h.inserts = [] })

describe('track: session logged dedupe', () => {
  it('two calls the same day write one event; page views write every time', async () => {
    track('protocol_session_logged', { session_date: '2026-11-30' }); await flush()
    track('protocol_session_logged', { session_date: '2026-11-30' }); await flush()
    track('page_view', { path: '/a' }); track('page_view', { path: '/a' }); await flush()
    expect(h.inserts.filter(r => r.event === 'protocol_session_logged')).toHaveLength(1)
    expect(h.inserts.filter(r => r.event === 'page_view')).toHaveLength(2)
  })
  it('a day the app already saved (server logged it) is not sent again from the client', async () => {
    markSessionLogged('u1', '2026-11-30')
    track('protocol_session_logged', { session_date: '2026-11-30' }); await flush()
    expect(h.inserts).toHaveLength(0)
  })
})
