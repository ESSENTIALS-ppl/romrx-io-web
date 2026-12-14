// Grant 4:21 PM ET Nov 30 2026: 'protocol_session_logged' fires once per user per local day.
//
// Where the event comes from: the database writes it (trigger zz_pe_protocol_session -> tg_pe_protocol_session ->
// log_product_event) on every INSERT into protocol_sessions. Unchecking a movement on a done day deletes the day row
// (kept on purpose), so finishing the day again inserts it again and the trigger logs a second event.
// The real guard is the unapplied migration supabase/migrations/20261130214706_protocol_session_logged_once.sql (applied Nov 30 2026).
// This client guard, keyed on user + local date and kept in localStorage, stops the web app itself from ever adding
// a second one (product_events RLS lets a signed-in user insert their own events). It cannot stop the trigger.

export const SESSION_LOGGED_EVENT = 'protocol_session_logged'
const PREFIX = 'romrx_session_logged'

export function sessionLoggedKey(userId: string, localDate: string): string {
  return `${PREFIX}:${userId}:${localDate}`
}

export function sessionLoggedAlready(userId: string | null | undefined, localDate: string | null | undefined): boolean {
  if (!userId || !localDate) return false
  try { return localStorage.getItem(sessionLoggedKey(userId, localDate)) === '1' } catch { return false }
}

export function markSessionLogged(userId: string | null | undefined, localDate: string | null | undefined): void {
  if (!userId || !localDate) return
  try { localStorage.setItem(sessionLoggedKey(userId, localDate), '1') } catch { /* ignore */ }
}

/**
 * True when this client should send the event now (and records it), false when it was already logged for
 * this user and local date. Other events always pass.
 */
export function claimSessionLogged(event: string, userId: string | null | undefined, localDate: string | null | undefined): boolean {
  if (event !== SESSION_LOGGED_EVENT) return true
  if (!userId || !localDate) return false // no user or day: cannot key it, so never send a duplicate-prone event
  if (sessionLoggedAlready(userId, localDate)) return false
  markSessionLogged(userId, localDate)
  return true
}
