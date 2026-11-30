import { useEffect, useRef, useState } from 'react'
import { SHOW_MARKETING_TOGGLE } from '../lib/marketingToggle'

// One-click marketing opt-out. Calls the `unsubscribe` edge function, which flips
// users.marketing_opt_out with the service role. The previous client-side update targeted a
// `profiles` table that does not exist and was blocked by RLS anyway, so every unsubscribe
// click errored and nobody was actually opted out (Base audit 2026-09-15).
const UNSUBSCRIBE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/unsubscribe`

// Confirm step (Grant, Nov 30 2026 3:26 PM ET): the page never unsubscribes on load, so a link scanner that opens the page
// cannot opt anyone out. It posts only when the person taps the button. The one-click List-Unsubscribe header (POST to the
// function) is unchanged.
// Two buttons (Grant, Nov 30 2026 3:51 PM ET): "Stop these emails" = the link's own scope (exactly the one-click effect);
// "Unsubscribe from all ROMRx emails" = the same request with &all=1 (unsubscribe function: marketing_opt_out + all three reminder toggles).
export const CONFIRM_HEADING = 'Your ROMRx email choices' // PROPOSED
export const OWN_BUTTON = 'Stop these emails'
export const ALL_BUTTON = 'Unsubscribe from all ROMRx emails'
export const NOTICES_LINE = 'Account and billing notices, and your results after an assessment, still come.' // PROPOSED (Vera fix, Grant to clear): submit-assessment sends the results email regardless of marketing_opt_out
/** One line per link type, matching the server writes (unsubscribe source/apply.ts + SCOPE_SETTING):
 *  updates -> users.updates_opt_out; retest/check7/check14 -> retest_reminders (Settings "Check reminders");
 *  protocol/lapsed -> email_reminders (Settings "Plan day reminders"); digest -> weekly_digest (Settings "Weekly progress email"). */
export const SCOPE_LINES: Record<string, string> = {
  updates: 'This stops update emails only.',
  retest: 'This stops check reminders.',
  check7: 'This stops check reminders.',
  check14: 'This stops check reminders.',
  protocol: 'This stops plan day reminders.',
  lapsed: 'This stops plan day reminders.',
  digest: 'This stops the weekly progress email.',
}
/** Legacy ?email= links (no token): the server sets users.marketing_opt_out, which every marketing and reminder sender skips (lifecycle-emails logic.ts, features-update-email, drips). */
export const EMAIL_PATH_LINE = 'This stops ROMRx marketing and reminder emails.'
/** Approved wording (Grant, Nov 30 2026 3:48 PM ET). Shown on the confirm step for every scope. */
export const SETTINGS_LINE_BEFORE = 'Want to change reminders instead? '
export const SETTINGS_LINK_TEXT = 'Open Settings'
export const SETTINGS_URL = 'https://romrx.io/app/dashboard/settings'

/** Display only: reads the scope named inside a signed token WITHOUT verifying it (the server verifies). null if unreadable. */
export function tokenScope(token: string | null): string | null {
  if (!token) return null
  try {
    const part = token.split('.')[0]
    const b64 = part.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((part.length + 3) % 4)
    const p = JSON.parse(atob(b64)) as { s?: unknown }
    return typeof p?.s === 'string' ? p.s : null
  } catch { return null }
}

export function Unsubscribe() {
  const [status, setStatus] = useState<'confirm' | 'loading' | 'success' | 'error' | 'missing' | 'invalid'>('confirm')
  const [email, setEmail] = useState<string | null>(null)
  // Vera FIX 1 (Nov 16): the marketing-only email sentence shows on the legacy ?email= path only, never after a token.
  const [viaToken, setViaToken] = useState(false)
  const [scope, setScope] = useState<string | null>(null)
  const pending = useRef<{ url: string; allUrl: string | null; request: RequestInit } | null>(null)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const raw = params.get('email')
    const token = params.get('t')

    if (!token && !raw) {
      setStatus('missing')
      return
    }

    // ?email= works exactly as before. ?t= is the signed lifecycle-email token (unsubscribe v9):
    // the token goes in the query string and the body is the RFC 8058 one-click form body.
    // When both are present the token is used and the email is only shown.
    if (token) { setViaToken(true); setScope(tokenScope(token)) }
    let decoded = ''
    if (raw) {
      decoded = decodeURIComponent(raw).trim().toLowerCase()
      setEmail(decoded)
    }

    const request: RequestInit = token
      ? {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY,
          },
          body: 'List-Unsubscribe=One-Click',
        }
      : {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'apikey': import.meta.env.VITE_SUPABASE_ANON_KEY,
          },
          body: JSON.stringify({ email: decoded }),
        }
    const url = token ? `${UNSUBSCRIBE_URL}?t=${encodeURIComponent(token)}` : UNSUBSCRIBE_URL
    // Nothing is sent here. The same request goes out only from confirm() below.
    pending.current = { url, allUrl: token ? `${url}&all=1` : null, request }
  }, [])

  const confirm = (all: boolean) => {
    const p = pending.current
    if (!p) return
    const target = all ? p.allUrl : p.url
    if (!target) return
    pending.current = null
    setStatus('loading')
    fetch(target, p.request)
      .then(async (res) => {
        // Unsubscribe v9 (staged 9632328): 200 {ok:true} = done; 400 {ok:false,error:'invalid_token'} = bad link;
        // 503 {ok:false,error:'unavailable'} and anything else = error. Success needs BOTH a 2xx and body.ok === true.
        const body = await res.json().catch(() => null) as { ok?: unknown; error?: unknown } | null
        if (res.status === 400 && body && body.error === 'invalid_token') {
          setStatus('invalid')
          return
        }
        if (!res.ok) throw new Error(`HTTP ${res.status}`)
        if (!body || body.ok !== true) throw new Error('not ok')
        setStatus('success')
      })
      .catch((err) => {
        console.error('Unsubscribe error:', err)
        setStatus('error')
      })
  }

  return (
    <div style={styles.wrapper}>
      <div style={styles.card}>
        <img
          src="/romrx-logo.png"
          alt="ROMRx"
          style={styles.logo}
          onError={(e) => { (e.target as HTMLImageElement).style.display = 'none' }}
        />

        {status === 'confirm' && (
          <>
            <h1 style={styles.heading}>{CONFIRM_HEADING}</h1>
            {/* An "all" link does the same thing from either button, so it shows only the all button. */}
            {scope !== 'all' && (
              <>
                <button type="button" onClick={() => confirm(false)} style={styles.button}>{OWN_BUTTON}</button>
                {!viaToken && <p style={styles.note}>{EMAIL_PATH_LINE}</p>}
                {viaToken && scope && SCOPE_LINES[scope] && <p style={styles.note}>{SCOPE_LINES[scope]}</p>}
              </>
            )}
            {viaToken && (
              <div style={{ marginTop: '16px' }}>
                <button type="button" onClick={() => confirm(true)} style={styles.button}>{ALL_BUTTON}</button>
              </div>
            )}
            <p style={{ ...styles.note, marginTop: '16px' }}>{NOTICES_LINE}</p>
            <p style={{ ...styles.note, marginTop: '24px' }}>
              {SETTINGS_LINE_BEFORE}<a href={SETTINGS_URL} style={styles.link}>{SETTINGS_LINK_TEXT}</a>
            </p>
          </>
        )}

        {status === 'loading' && (
          <>
            <h1 style={styles.heading}>Unsubscribing…</h1>
            <p style={styles.body}>Please wait a moment.</p>
          </>
        )}

        {status === 'success' && (
          <>
            <h1 style={styles.heading}>You're unsubscribed.</h1>
            <p style={styles.body}>
              {email && !viaToken ? <><strong>{email}</strong> has been removed from ROMRx marketing emails.{' '}</> : null}
              Your email preferences have been updated. You may still receive account and billing notices.
            </p>
            {SHOW_MARKETING_TOGGLE && (
              <p style={styles.note}>
                Changed your mind? Re-enable emails anytime in your{' '}
                <a href="/app/dashboard/settings" style={styles.link}>account settings</a>.
              </p>
            )}
          </>
        )}

        {status === 'error' && (
          <>
            <h1 style={styles.heading}>Something went wrong.</h1>
            <p style={styles.body}>
              We couldn’t process your request. Email us at{' '}
              <a href="mailto:support@romrx.io" style={styles.link}>support@romrx.io</a>{' '}
              and we’ll remove you manually.
            </p>
          </>
        )}

        {/* Bad token (400 invalid_token): heading only. The 'missing the email address' body below is for no email and no token. */}
        {status === 'invalid' && (
          <h1 style={styles.heading}>Invalid link.</h1>
        )}

        {status === 'missing' && (
          <>
            <h1 style={styles.heading}>Invalid link.</h1>
            <p style={styles.body}>
              This unsubscribe link is missing the email address. Please use the link
              directly from your email.
            </p>
          </>
        )}
      </div>
    </div>
  )
}

const styles: Record<string, React.CSSProperties> = {
  wrapper: {
    minHeight: '100vh',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#0F172A',
    fontFamily: 'Inter Tight, Inter, sans-serif',
    padding: '24px',
  },
  card: {
    backgroundColor: '#1E293B',
    border: '1px solid #334155',
    borderRadius: '12px',
    padding: '48px 40px',
    maxWidth: '480px',
    width: '100%',
    textAlign: 'center',
  },
  logo: {
    height: '48px',
    marginBottom: '32px',
  },
  heading: {
    color: '#ffffff',
    fontSize: '24px',
    fontWeight: 700,
    marginBottom: '16px',
  },
  body: {
    color: '#94A3B8',
    fontSize: '16px',
    lineHeight: 1.6,
    marginBottom: '16px',
  },
  note: {
    color: '#64748B',
    fontSize: '14px',
    lineHeight: 1.5,
  },
  button: {
    backgroundColor: '#60A5FA',
    color: '#0F172A',
    border: 'none',
    borderRadius: '10px',
    padding: '12px 24px',
    fontSize: '16px',
    fontWeight: 700,
    cursor: 'pointer',
  },
  link: {
    color: '#60A5FA',
    textDecoration: 'underline',
  },
}
