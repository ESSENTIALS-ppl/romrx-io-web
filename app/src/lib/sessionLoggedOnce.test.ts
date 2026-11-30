// @vitest-environment jsdom
// Grant 4:21 PM ET Nov 30 2026: 'protocol_session_logged' once per user per local day (client guard, persisted).
import { describe, it, expect, beforeEach } from 'vitest'
import { claimSessionLogged, markSessionLogged, sessionLoggedAlready, sessionLoggedKey } from './sessionLoggedOnce'

beforeEach(() => localStorage.clear())

describe('session logged once per user per local day', () => {
  it('first claim passes, the second the same user and day is dropped', () => {
    expect(claimSessionLogged('protocol_session_logged', 'u1', '2026-11-30')).toBe(true)
    expect(claimSessionLogged('protocol_session_logged', 'u1', '2026-11-30')).toBe(false)
    expect(localStorage.getItem(sessionLoggedKey('u1', '2026-11-30'))).toBe('1')
  })
  it('keyed on user + local date: another day or another user passes', () => {
    claimSessionLogged('protocol_session_logged', 'u1', '2026-11-30')
    expect(claimSessionLogged('protocol_session_logged', 'u1', '2026-12-01')).toBe(true)
    expect(claimSessionLogged('protocol_session_logged', 'u2', '2026-11-30')).toBe(true)
  })
  it('persists: survives a reload (a new read of localStorage)', () => {
    markSessionLogged('u1', '2026-11-30')
    expect(sessionLoggedAlready('u1', '2026-11-30')).toBe(true)
    expect(claimSessionLogged('protocol_session_logged', 'u1', '2026-11-30')).toBe(false)
  })
  it('other events always pass; no user or no day never sends this event', () => {
    markSessionLogged('u1', '2026-11-30')
    expect(claimSessionLogged('page_view', 'u1', '2026-11-30')).toBe(true)
    expect(claimSessionLogged('protocol_session_logged', null, '2026-11-30')).toBe(false)
    expect(claimSessionLogged('protocol_session_logged', 'u1', null)).toBe(false)
  })
})
