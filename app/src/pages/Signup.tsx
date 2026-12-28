import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { Loader2, UserPlus, Mail } from 'lucide-react'
import { track } from '../lib/track'
import { trackMetaCompleteRegistration, trackMetaLead } from '../lib/metaAttribution'
import { captureUtmFromUrl, getSignupAttribution } from '../lib/utm'
import { cn } from '../lib/cn'
import { DoNotSellLink } from '../components/ConsentBanner'
import { AGE_BUCKETS } from '../lib/ageBuckets'
import { signupMissing, signupMissingHint, type SignupMissingField } from '../lib/signupMissing'
import { signupConsentMetadata } from '../lib/termsConsent'
import { useAuth } from '../hooks/useAuth'
import { resolvePostAuthDest } from '../lib/postAuthDest'
import { shouldRedirectSignedIn } from '../lib/assessmentDraft'

const GENDERS = [
  { v: 'male', l: 'Male' },
  { v: 'female', l: 'Female' },
  { v: 'other', l: 'Other' },
  { v: 'prefer_not_to_say', l: 'Prefer not to say' },
] as const

export function Signup() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const leadToken = searchParams.get('lead')
  const leadEmail = searchParams.get('email')
  const leadName = searchParams.get('name')
  // ?add= may have been removed from the address bar before the Meta PageView
  // (router still has it in memory; sessionStorage covers a reload).
  const addSport = searchParams.get('add') ?? (() => {
    try { return sessionStorage.getItem('romrx.signup.add') } catch { return null }
  })()
  const sportKey = (addSport ?? '').toLowerCase()
  const SPORT_PROTOCOL_LABELS: Record<string, string> = {
    bjj: 'Position Readiness Protocol\u2122 by ROMRx +BJJ',
    bodybuilding: 'Exercise Readiness Protocol\u2122 by ROMRx +Bodybuilding',
  }
  const protocolLabel = SPORT_PROTOCOL_LABELS[sportKey] ?? 'Finally, a mobility program customized for you.'
  const assessmentDest = `/onboarding/assessment${addSport ? `?add=${encodeURIComponent(addSport)}` : ''}`
  const nextDest = leadToken ? `/unlock/${leadToken}` : assessmentDest
  const [email, setEmail] = useState(leadEmail ?? '')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [fullName, setFullName] = useState(leadName ?? '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [agreedToTerms, setAgreedToTerms] = useState(false)
  const [checkEmail, setCheckEmail] = useState(false)
  // Already signed in (for example Back from the assessment lands here): send them on instead of showing the form.
  // An explicit ?lead= or ?add= keeps its own destination. Never fires while the sign up itself is running.
  const { session: authSession, loading: authLoading } = useAuth()
  useEffect(() => {
    if (!shouldRedirectSignedIn({ authLoading, hasSession: !!authSession, submitting: loading, checkEmail })) return
    let live = true
    resolvePostAuthDest(authSession?.user?.id, leadToken || addSport ? nextDest : null).then(dest => {
      if (live) navigate(dest, { replace: true })
    })
    return () => { live = false }
  }, [authLoading, authSession, loading, checkEmail])
  const [gender, setGender] = useState('')
  const [ageBucket, setAgeBucket] = useState('')
  const [highlight, setHighlight] = useState<SignupMissingField | null>(null)
  const ageRef = useRef<HTMLSelectElement | null>(null)
  const termsRef = useRef<HTMLLabelElement | null>(null)
  const missing = signupMissing({ ageBucket, agreedToTerms })
  const missingHint = signupMissingHint(missing)

  // The button stays tappable. If Age group or the Terms box is missing, a tap scrolls to the
  // first missing one and highlights it instead of doing nothing. Empty text fields above are
  // left to the browser's own required-field check, which runs first in page order.
  const handleSubmitClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (loading || missing.length === 0) return
    const form = e.currentTarget.form
    const textInvalid = form?.querySelector('input:not([type=checkbox]):invalid')
    if (textInvalid) return
    e.preventDefault()
    const first = missing[0]
    setHighlight(first)
    const target = first === 'age' ? ageRef.current : termsRef.current
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    if (first === 'age') ageRef.current?.focus({ preventScroll: true })
    else termsRef.current?.querySelector('input')?.focus({ preventScroll: true })
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password !== confirm) { setError('Passwords do not match.'); return }
    if (password.length < 6) { setError('Password must be at least 6 characters.'); return }
    if (!agreedToTerms) { setError('You must agree to the Terms of Service to continue.'); return }
    if (!ageBucket) { setError('Age group is required.'); return }
    setLoading(true); setError('')
    captureUtmFromUrl()
    const { signup_source, meta: utmMeta } = getSignupAttribution()
    track('signup_submitted', {
      sport_intent: addSport ?? 'general',
      has_lead_token: !!leadToken,
      signup_source,
      ...(utmMeta.utm_campaign ? { utm_campaign: utmMeta.utm_campaign } : {}),
      ...(utmMeta.utm_medium ? { utm_medium: utmMeta.utm_medium } : {}),
    })

    const { data, error: signUpErr } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: fullName,
          signup_source,
          age_bucket: ageBucket,
          ...(gender ? { gender } : {}),
          ...utmMeta,
          ...(addSport ? { add_sport: addSport } : {}),
          // Terms record (Stacy Oct 5): the database writes the consents row from these keys in the
          // same step as the account. If that write fails, signUp fails and nothing is created.
          ...signupConsentMetadata(agreedToTerms, navigator.userAgent),
        },
        emailRedirectTo: `${window.location.origin}/app/auth/confirm?next=${encodeURIComponent(nextDest)}${leadToken ? `&lead=${encodeURIComponent(leadToken)}` : ''}`,
      },
    })

    if (signUpErr) {
      const msg = signUpErr.message || (signUpErr as any).error_description || JSON.stringify(signUpErr)
      setError(msg && msg !== '{}' ? msg : 'Signup failed. This email may already be registered - try signing in instead.')
      setLoading(false)
      return
    }

    if (data.session && data.user) {
      // signup_source and utm_* are set server-side from signUp metadata (ensure_public_user_profile).
      // Sending them here made the whole update 403 (no UPDATE grant on those columns), so age_bucket
      // and gender were never saved (Oct 5 audit). Only send the two columns users may update.
      const { error: demoErr } = await supabase.from('users').update({
        age_bucket: ageBucket,
        gender: gender || null,
      }).eq('id', data.user.id)
      if (demoErr && import.meta.env.DEV) console.warn('[signup] demographics/utm update', demoErr.message)
      trackMetaLead()
      trackMetaCompleteRegistration(data.user.id)
      navigate(nextDest, { replace: true })
      return
    }

    if (data.user) {
      trackMetaLead()
      trackMetaCompleteRegistration(data.user.id)
      setCheckEmail(true)
      setLoading(false)
      return
    }

    setLoading(false)
    setError('Something went wrong. Please try again.')
  }

  if (checkEmail) {
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center px-4">
        <div className="w-full max-w-sm text-center space-y-4">
          <div className="w-16 h-16 bg-cobalt-light rounded-full flex items-center justify-center mx-auto">
            <Mail size={30} className="text-cobalt" />
          </div>
          <h1 className="font-display font-bold text-cobalt-ink text-xl">Confirm your email</h1>
          <p className="text-sm text-slate-500">
            We sent a confirmation link to <strong>{email}</strong>. Open it to activate your
            account and start your assessment.
          </p>
          <div className="pt-4"><DoNotSellLink /></div>
          <p className="text-xs text-slate-500">
            Wrong email?{' '}
            <button type="button" onClick={() => setCheckEmail(false)} className="inline-flex min-h-[44px] items-center text-cobalt underline">
              Go back
            </button>
          </p>
        </div>
      </div>
    )
  }

  return (
    <main className="auth-page min-h-screen bg-surface flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h1 className="font-display font-bold text-cobalt text-3xl">ROMRx</h1>
          <p className="text-slate-500 text-sm mt-1">Finally, a mobility program customized for you.</p>
        </div>

        <form onSubmit={handleSubmit} className="card p-6 space-y-4">
          <div>
            <label htmlFor="signup-name" className="block text-sm font-semibold text-slate-600 mb-1.5">Full name</label>
            <input id="signup-name"
              type="text" value={fullName} onChange={e => setFullName(e.target.value)}
              placeholder="First Last" required autoFocus
              className="input"
            />
          </div>

          <div>
            <label htmlFor="signup-email" className="block text-sm font-semibold text-slate-600 mb-1.5">Email</label>
            <input id="signup-email"
              type="email" value={email} onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com" required
              readOnly={!!leadEmail}
              className={`input${leadEmail ? ' opacity-70 cursor-not-allowed' : ''}`}
            />
          </div>

          <div>
            <label htmlFor="signup-password" className="block text-sm font-semibold text-slate-600 mb-1.5">Password</label>
            <input id="signup-password"
              type="password" value={password} onChange={e => setPassword(e.target.value)}
              placeholder="Min. 6 characters" required
              className="input"
            />
          </div>

          <div>
            <label htmlFor="signup-confirm" className="block text-sm font-semibold text-slate-600 mb-1.5">Confirm password</label>
            <input id="signup-confirm"
              type="password" value={confirm} onChange={e => setConfirm(e.target.value)}
              placeholder="Repeat password" required
              className="input"
            />
          </div>

          <div>
            <p className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">Gender <span className="normal-case font-normal text-slate-600">(optional)</span></p>
            <div className="flex gap-2 flex-wrap">
              {GENDERS.map(g => (
                <button
                  key={g.v}
                  type="button"
                  onClick={() => setGender(gender === g.v ? '' : g.v)}
                  className={cn(
                    'min-h-[44px] min-w-[44px] px-4 py-2 rounded-full text-sm font-semibold transition-colors',
                    gender === g.v
                      ? 'bg-cobalt text-white'
                      : 'bg-white text-cobalt-ink border border-slate-200 hover:bg-slate-50',
                  )}
                >
                  {g.l}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="signup-age" className="block text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">Age group <span className="normal-case font-normal text-slate-600">(required)</span></label>
            <select
              id="signup-age"
              ref={ageRef}
              value={ageBucket}
              onChange={e => { setAgeBucket(e.target.value); if (e.target.value && highlight === 'age') setHighlight(null) }}
              className={cn('input', highlight === 'age' && !ageBucket && 'ring-2 ring-red-500 border-red-500 focus:ring-red-500 focus:border-red-500')}
              aria-invalid={highlight === 'age' && !ageBucket ? true : undefined}
              data-testid="signup-age"
              required
            >
              <option value="">Select...</option>
              {AGE_BUCKETS.map(b => (<option key={b.v} value={b.v}>{b.l}</option>))}
            </select>
          </div>

          <label
            ref={termsRef}
            data-testid="signup-terms"
            className={cn(
              'flex min-h-[44px] items-start gap-3 cursor-pointer rounded-lg py-2',
              highlight === 'terms' && !agreedToTerms && 'ring-2 ring-red-500 ring-offset-4 ring-offset-white',
            )}
          >
            <input
              type="checkbox"
              checked={agreedToTerms}
              onChange={e => { setAgreedToTerms(e.target.checked); if (e.target.checked && highlight === 'terms') setHighlight(null) }}
              aria-invalid={highlight === 'terms' && !agreedToTerms ? true : undefined}
              className="mt-0.5 h-4 w-4 rounded border-cobalt/20 accent-cobalt shrink-0 cursor-pointer"
            />
            <span className="text-xs text-slate-500 leading-relaxed">
              I have read and agree to the ROMRx LLC{' '}
              <a href="https://romrx.io/legal" target="_blank" rel="noopener noreferrer" className="text-cobalt underline font-medium">
                Terms of Service, Privacy Policy & Refund Policy
              </a>
              , a company-wide agreement with ROMRx LLC and its products.
            </span>
          </label>

          {error && <p className="text-xs text-red-700 bg-red-50 rounded-lg px-3 py-2">{error}</p>}

          {/* Stacy's welcome note (Jim go 2026-10-05). The billing and cancel terms (ARL) are shown on Stripe Checkout, not here. */}
          <p data-testid="signup-welcome-note" className="text-sm font-semibold text-cobalt-ink leading-snug mt-2">
            Creating a profile does not require payment. Next you take the assessment and get your results by email, free. You pay only if you choose Base app access.
          </p>

          <button
            type="submit"
            disabled={loading}
            onClick={handleSubmitClick}
            aria-disabled={missing.length > 0 ? true : undefined}
            aria-describedby={missingHint ? 'signup-missing-hint' : undefined}
            className={cn(
              'btn-primary w-full flex items-center justify-center gap-2 mt-2 disabled:opacity-50',
              missing.length > 0 && 'opacity-50',
            )}
          >
            {loading ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />}
            Create account & start assessment
          </button>
          {missingHint && !loading && (
            <p id="signup-missing-hint" data-testid="signup-missing-hint" aria-live="polite" className="text-xs text-slate-600 text-center -mt-1">
              {missingHint}
            </p>
          )}
        </form>

        <p className="text-center text-xs text-slate-500 mt-4">
          Already have an account?{' '}
          <Link to="/login" className="inline-flex min-h-[44px] items-center text-cobalt underline">Sign in</Link>
        </p>
        <p className="text-center text-xs text-slate-500 mt-6">{protocolLabel}</p>
        <div className="text-center mt-4"><DoNotSellLink /></div>
      </div>
    </main>
  )
}
