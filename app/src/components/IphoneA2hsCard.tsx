// Win-back change 2: "Add to Home Screen" card on iPhone Safari only (iPhone web push needs the installed web app).
// Title: Kai L30. Body and steps: Stacy's existing P1-13 words (addToHomeScreen.ts), iPhone part only. Nothing is prompted.
import { useState } from 'react'
import { Smartphone } from 'lucide-react'
import { track } from '../lib/track'
import { isStandalone } from '../lib/addToHomeScreen'
import { IPHONE_A2HS_DISMISS_KEY, shouldShowIphoneA2hsCard } from '../lib/winback'
import { WINBACK_COPY as W } from '../lib/winbackCopy'

/** placement 'setup' = the first step of the after-assessment screen on iPhone Safari (not dismissable, with the plain why line).
 *  placement 'settings' = a dismissable card above the Settings push switch. */
export function IphoneA2hsCard({ placement }: { placement: 'setup' | 'settings' }) {
  const step = placement === 'setup'
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent
  const standalone = typeof window === 'undefined' ? false : isStandalone(window as never)
  const [dismissed, setDismissed] = useState(() => { try { return localStorage.getItem(IPHONE_A2HS_DISMISS_KEY) === '1' } catch { return false } })

  if (!shouldShowIphoneA2hsCard(ua, standalone, step ? false : dismissed)) return null

  const dismiss = () => {
    try { localStorage.setItem(IPHONE_A2HS_DISMISS_KEY, '1') } catch { /* ignore */ }
    setDismissed(true)
    track('winback_a2hs_iphone_dismissed', { placement })
  }

  return (
    <div className="rounded-card border border-cobalt/20 bg-white p-4 space-y-2" data-testid="a2hs-iphone-card" data-placement={placement}>
      <div className="flex items-start gap-2">
        <Smartphone size={16} className="text-cobalt mt-0.5 shrink-0" />
        <div>
          <p className="text-sm font-bold text-cobalt-ink">{W.a2hsTitle}</p>
          {step && <p className="text-xs text-slate-700 mt-1" data-testid="a2hs-why">{W.a2hsWhy}</p>}
          {!step && W.a2hsBody && <p className="text-xs text-slate-600 mt-1">{W.a2hsBody}</p>}
          {W.a2hsSteps && <p className="text-xs text-slate-600 mt-1">{W.a2hsSteps}</p>}
        </div>
      </div>
      {!step && (
        <div className="flex">
          <button type="button" className="btn-ghost text-sm px-3" onClick={dismiss}>{W.notNow}</button>
        </div>
      )}
    </div>
  )
}
