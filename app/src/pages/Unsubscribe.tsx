import { useEffect, useRef, useState } from 'react'
import { SHOW_MARKETING_TOGGLE } from '../lib/marketingToggle'

// One-click marketing opt-out. Calls the `unsubscribe` edge function, which flips
// users.marketing_opt_out with the service role. The previous client-side update targeted a
// `profiles` table that does not exist and was blocked by RLS anyway, so every unsubscribe
// click errored and nobody was actually opted out (Base audit 2026-09-15).
const UNSUBSCRIBE_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/unsubscribe`

// Confirm step (Grant, Nov 30 2026 3:26 PM ET): the page never unsubscribes on load, so a link scanner that opens the page
// cannot opt anyone out. It posts only when the person taps the button. The one-click List-Unsubscribe header (POST to the
// function) is unchanged. Button words approved by Grant (Nov 30 2026 3:36 PM ET); the heading and updates line are still PROPOSED.
export const CONFIRM_HEADING = 'Unsubscribe from ROMRx emails?' // PROPOSED
export const CONFIRM_BUTTON = 'Yes, unsubscribe' // approved, Grant Nov 30 3:36 PM ET
/** Approved wording (Grant, Nov 30 2026 3:48 PM ET). Shown on the confirm step for every scope. */
export const SETTINGS_LINE_BEFORE = 'Want to change reminders instead? '
export const SETTINGS_LINK_TEXT = 'Open Settings'
export const SETTINGS_URL = 'https://romrx.io/app/dashboard/settings'
export const UPDATES_SCOPE_LINE = 'This stops product update emails only. Your reminder settings stay the same.' // PROPOSED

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
  const pending = useRef<{ url: string; request: RequestInit } | null>(null)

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
    pending.current = { url, request }
  }, [])

  const confirm = () => {
    const p = pending.current
    if (!p) return
    pending.current = null
    setStatus('loading')
    fetch(p.url, p.request)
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
            {scope === 'updates' && <p style={styles.body}>{UPDATES_SCOPE_LINE}</p>}
            <button type="button" onClick={confirm} style={styles.button}>{CONFIRM_BUTTON}</button>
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
