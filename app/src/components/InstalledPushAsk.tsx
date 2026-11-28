// Win-back (Grant 4:23 PM ET, Kai v3 L35): once ROMRx is opened from the iPhone Home Screen, ask for push here, on the web
// app's start page (manifest start_url /app/dashboard/my-protocol). Installed iPhone only; nothing prompts until a tap.
import { useState } from 'react'
import { useAuth } from '../hooks/useAuth'
import { useWinbackPush } from '../hooks/useWinbackPush'
import { isStandalone } from '../lib/addToHomeScreen'
import { INSTALLED_PUSH_ASK_DISMISS_KEY, setupMode, shouldShowInstalledPushAsk } from '../lib/winback'
import { track } from '../lib/track'
import { WINBACK_COPY as W } from '../lib/winbackCopy'
import { WinbackPushToggle } from './WinbackPushToggle'

export function InstalledPushAsk() {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  const mode = setupMode(ua, typeof window === 'undefined' ? false : isStandalone(window as never))
  if (mode !== 'iphone_installed') return null
  return <InstalledPushAskInner />
}

function InstalledPushAskInner() {
  const { user, session } = useAuth()
  const push = useWinbackPush({ userId: user?.id, accessToken: session?.access_token, source: 'installed_ask' })
  const [dismissed, setDismissed] = useState(() => { try { return localStorage.getItem(INSTALLED_PUSH_ASK_DISMISS_KEY) === '1' } catch { return false } })
  const [onAtLoad, setOnAtLoad] = useState<boolean | null>(null)
  if (push.loaded && onAtLoad === null) setOnAtLoad(push.pushOn)
  if (onAtLoad === null || !shouldShowInstalledPushAsk('iphone_installed', onAtLoad, dismissed)) return null

  const dismiss = () => {
    try { localStorage.setItem(INSTALLED_PUSH_ASK_DISMISS_KEY, '1') } catch { /* ignore */ }
    setDismissed(true)
    track('winback_installed_push_ask_dismissed', {})
  }
  return (
    <div className="rounded-card border border-cobalt/30 bg-white p-4 space-y-3" data-testid="installed-push-ask">
      <WinbackPushToggle on={push.pushOn} busy={push.busy} msg={push.msg} onToggle={v => void push.toggle(v)} />
      {!push.pushOn && <button type="button" className="btn-ghost text-sm px-3" onClick={dismiss}>{W.notNow}</button>}
    </div>
  )
}
