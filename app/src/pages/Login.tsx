import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useAuth } from '../hooks/useAuth'
import { Link } from 'react-router-dom'
import { Lock, Mail, Loader2, Eye, EyeOff } from 'lucide-react'
import { DoNotSellLink } from '../components/ConsentBanner'
import { resolvePostAuthDest } from '../lib/postAuthDest'
import { packReturnKey, safeNextPath, stashPostAuthNext } from '../lib/packReturn'

export function Login() {
  const { session } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  // Expired or already-used sign-in link: /app/login?error=link_expired (from AuthConfirm / AuthCallback),
  // or Supabase error params in the query or hash (#error=access_denied&error_code=otp_expired).
  const [error, setError] = useState(() => {
    const q = new URLSearchParams(window.location.search)
    const h = new URLSearchParams(window.location.hash.replace(/^#/, ''))
    const code = q.get('error_code') ?? h.get('error_code')
    const err = q.get('error') ?? h.get('error')
    const expired = err === 'link_expired' || code === 'otp_expired' || err === 'access_denied'
    return expired ? 'That sign-in link expired or was already used. Request a new sign-in link or sign in with your password.' : ''
  })
  const [magicSent, setMagicSent] = useState(false)
  const [mode, setMode] = useState<'password' | 'magic'>('password')
  const [cooldown, setCooldown] = useState(0) // seconds remaining

  // ?next=/some/in-app/path (e.g. a pack app sending a member to the Base assessment,
  // or Unlock). Only same-app paths are honored (lib/packReturn safeNextPath).
  const [nextPath] = useState(() => safeNextPath(new URLSearchParams(window.location.search).get('next')))
  const fromPack = nextPath ? packReturnKey(nextPath.split('?')[1] ?? '') !== null : false

  useEffect(() => {
    // Kept briefly so a magic link opened in this browser still lands on `next`.
    if (nextPath) stashPostAuthNext(nextPath)
  }, [nextPath])

  useEffect(() => {
    if (!session) return
    let active = true
    resolvePostAuthDest(session.user?.id, nextPath).then((dest) => {
      if (active) navigate(dest, { replace: true })
    })
    return () => { active = false }
  }, [session, navigate, nextPath])

  // Restore cooldown from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem('romrx_magic_sent_at')
    if (stored) {
      const secondsLeft = 60 - Math.floor((Date.now() - Number(stored)) / 1000)
      if (secondsLeft > 0) setCooldown(secondsLeft)
    }
  }, [])

  // Count down the cooldown timer
  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown(c => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  // ---- Email + password sign-in ----
  const handlePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || !password) return
    setLoading(true); setError('')

    const { error: err } = await supabase.auth.signInWithPassword({ email, password })
    setLoading(false)
    if (err) {
      setError(err.message === 'Invalid login credentials'
        ? 'Incorrect email or password.'
        : err.message)
    }
    // success -> useEffect above handles redirect via session change
  }

  // ---- Magic link fallback ----
  const handleMagic = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || cooldown > 0) return
    setLoading(true); setError('')

    const { error: err } = await supabase.auth.signInWithOtp({
      email,
      // Must include the /app basename so the link lands on a real SPA route.
      // Origin-based so localhost and Netlify previews keep working.
      // shouldCreateUser: false. A magic link must never create an account: account creation only
      // happens on /signup, where the terms checkbox is shown (Stacy, Oct 5).
      options: { emailRedirectTo: `${window.location.origin}/app/auth/confirm`, shouldCreateUser: false },
    })
    setLoading(false)
    // Privacy (Stacy, Oct 5): never reveal whether an email has an account. With
    // shouldCreateUser: false, Supabase answers an unknown email with otp_disabled /
    // "Signups not allowed for otp" / user not found. Treat that exactly like success:
    // same screen, same cooldown, no error text.
    const noAccount = !!err && /signups? not allowed|otp_disabled|user[_ ]not[_ ]found/i.test(`${err.message} ${(err as { code?: string }).code ?? ''}`)
    if (err && !noAccount) {
      setError(err.message.includes('rate') || err.message.includes('many')
        ? 'Too many attempts. Wait a minute and try again, or use your password instead.'
        : err.message)
    } else {
      setMagicSent(true)
      // Set 60-second cooldown, persisted in localStorage so page refresh doesn't bypass it
      localStorage.setItem('romrx_magic_sent_at', String(Date.now()))
      setCooldown(60)
    }
  }

  return (
    <main className="auth-page auth-page-login min-h-screen bg-surface flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="auth-brand text-center mb-8">
          <h1 className="font-display font-bold text-cobalt text-3xl">ROMRx</h1>
          <p className="text-slate-600 text-sm mt-1">Sign in to ROMRx Base</p>
          {fromPack && (
            <p className="text-slate-600 text-sm mt-3" data-testid="pack-assessment-signin-note">
              Sign in to take your assessment. Use the same email and password you use on your sport site.
            </p>
          )}
        </div>

        <div className="card p-6">
          {/* Mode tabs */}
          <div className="flex gap-1 bg-surface rounded-card p-1 mb-5">
            <button
              onClick={() => { setMode('password'); setError('') }}
              className={`flex-1 py-1.5 rounded-card text-sm font-medium transition-all ${
                mode === 'password' ? 'bg-white text-cobalt shadow-sm' : 'text-slate-500 hover:text-cobalt-ink'
              }`}
            >
              Password
            </button>
            <button
              onClick={() => { setMode('magic'); setError(''); setMagicSent(false) }}
              className={`flex-1 py-1.5 rounded-card text-sm font-medium transition-all ${
                mode === 'magic' ? 'bg-white text-cobalt shadow-sm' : 'text-slate-500 hover:text-cobalt-ink'
              }`}
            >
              Magic link
            </button>
          </div>

          {mode === 'password' ? (
            <form onSubmit={handlePassword} className="space-y-4">
              <div>
                <label htmlFor="login-email" className="block text-sm font-semibold text-slate-600 mb-1.5">
                  Email
                </label>
                <input
                  id="login-email"
                  type="email" value={email} onChange={e => setEmail(e.target.value)}
                  placeholder="you@example.com" required autoFocus
                  className="input"
                />
              </div>

              <div>
                <label htmlFor="login-password" className="block text-sm font-semibold text-slate-600 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                  id="login-password"
                    type={showPw ? 'text' : 'password'}
                    value={password} onChange={e => setPassword(e.target.value)}
                    placeholder="••••••••" required
                    className="input pr-12"
                  />
                  <button type="button" onClick={() => setShowPw(s => !s)}
                    aria-label={showPw ? 'Hide password' : 'Show password'}
                    aria-pressed={showPw}
                    className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex h-11 w-11 items-center justify-center rounded-card text-slate-500 hover:text-cobalt">
                    {showPw ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {error && <p className="text-xs text-red-700 bg-red-50 rounded-lg px-3 py-2">{error}</p>}

              <button type="submit" disabled={loading} className="btn-primary w-full flex items-center justify-center gap-2">
                {loading ? <Loader2 size={15} className="animate-spin" /> : <Lock size={15} />}
                Sign in
              </button>

              <div className="flex items-center justify-between">
                <button type="button"
                  onClick={() => { setMode('magic'); setError(''); setMagicSent(false) }}
                  className="text-xs text-cobalt underline">
                  Forgot password?
                </button>
                <button type="button"
                  onClick={() => { setMode('magic'); setError(''); setMagicSent(false) }}
                  className="text-xs text-slate-500 underline">
                  Use magic link
                </button>
              </div>
            </form>
          ) : magicSent ? (
            <div className="text-center py-4">
              <div className="w-12 h-12 bg-cobalt-light rounded-full flex items-center justify-center mx-auto mb-3">
                <Mail size={22} className="text-cobalt" />
              </div>
              <h2 className="font-display font-bold text-base text-cobalt-ink mb-1">Check your email</h2>
              <p className="text-sm text-slate-500">If that email has an account, we sent a sign-in link.</p>
              <p className="text-sm text-slate-500 mt-2" data-testid="magic-new-here">New here? <Link to="/signup" className="text-cobalt underline">Create an account</Link>.</p>
              <button onClick={() => { setMagicSent(false); setMode('password') }}
                className="mt-4 text-cobalt text-xs underline">
                Use password instead
              </button>
            </div>
          ) : (
            <form onSubmit={handleMagic} className="space-y-4">
              <div>
                <label htmlFor="login-magic-email" className="block text-sm font-semibold text-slate-600 mb-1.5">
                  Email
                </label>
                <input
                  id="login-magic-email"
                  type="email" value={email} onChange={e => setEmail(e.target.value)}
                  placeholder="you@example.com" required autoFocus
                  className="input"
                />
              </div>

              {error && <p className="text-xs text-red-700 bg-red-50 rounded-lg px-3 py-2">{error}</p>}

              <button type="submit" disabled={loading || cooldown > 0} className="btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-60">
                {loading ? <Loader2 size={15} className="animate-spin" /> : <Mail size={15} />}
                {cooldown > 0 ? `Resend in ${cooldown}s` : 'Send magic link'}
              </button>
            </form>
          )}
        </div>

        {!magicSent && (
          <p className="text-center text-xs text-slate-500 mt-4">
            New to ROMRx?{' '}
            <Link to="/signup" className="text-cobalt underline">Create an account</Link>
          </p>
        )}
        <p className="text-center text-xs text-slate-500 mt-3">ROMRx™ and related marks are trademarks of ROMRx LLC. All rights reserved.</p>
        <div className="text-center mt-4"><DoNotSellLink /></div>
      </div>
    </main>
  )
}
