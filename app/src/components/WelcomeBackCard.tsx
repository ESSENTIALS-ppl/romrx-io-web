// Win-back change 4: welcome-back card on My Body (the login landing). Shows the last results and the next step.
// Data: only what My Body already loads (latest full assessment, joint scores, protocol session days). No new server reads.
// Shown when the latest activity the client can see is 7+ days old; Not now hides it for this browser session.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Calendar } from 'lucide-react'
import { track } from '../lib/track'
import { formatScoreBand, type BandScore } from '../lib/mobilityBands'
import { shouldShowWelcomeBack, welcomeBackDismissKey, welcomeNextStep, retestDueAt } from '../lib/winback'
import { WINBACK_COPY as W } from '../lib/winbackCopy'
import { WhatStoppedCard } from './WhatStoppedCard'

type Props = {
  userId: string
  assessedAt: string
  prs: number
  band: BandScore
  sessionDates: readonly string[]
  nowMs?: number
}

const fmtShort = (ms: number) => new Date(ms).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const fmtLong = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })

export function WelcomeBackCard({ userId, assessedAt, prs, band, sessionDates, nowMs }: Props) {
  const now = nowMs ?? Date.now()
  const [dismissed, setDismissed] = useState(() => { try { return sessionStorage.getItem(welcomeBackDismissKey(userId)) === '1' } catch { return false } })
  const [shown] = useState(() => shouldShowWelcomeBack({ assessedAt, sessionDates, nowMs: now, dismissed: false }))

  if (!shown || dismissed) return null

  const step = welcomeNextStep({ assessedAt, sessionCount: sessionDates.length, nowMs: now })
  const cta = step.kind === 'retest' ? W.retestNow : step.kind === 'day1' ? W.startDay1 : W.todaySession
  const dismiss = () => {
    try { sessionStorage.setItem(welcomeBackDismissKey(userId), '1') } catch { /* ignore */ }
    setDismissed(true)
    track('winback_welcome_dismissed', {})
  }

  return (
    <div className="space-y-3">
      <div className="rounded-card border border-cobalt/30 bg-white p-4 space-y-3" data-testid="welcome-back-card">
        <p className="text-base font-bold text-cobalt-ink" data-testid="welcome-back-title">{W.welcomeTitle}</p>
        <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2">
          <p className="text-[11px] font-bold tracking-wider uppercase text-cobalt">{W.mobilityBand}</p>
          <p className="text-lg font-bold text-slate-900" data-testid="welcome-back-score">{formatScoreBand(prs, band)}</p>
          <p className="text-xs text-slate-500">{W.assessedOn(fmtLong(assessedAt))}</p>
        </div>
        <div className="flex items-center gap-2">
          <Calendar size={14} className="text-cobalt shrink-0" />
          <p className="text-xs font-semibold text-slate-700" data-testid="welcome-back-retest">
            {step.kind === 'retest' ? W.retestNowLine : W.nextRetestLine(fmtShort(retestDueAt(assessedAt)))}
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            to={step.path}
            className="btn-primary text-sm flex-1 text-center"
            data-testid="welcome-back-cta"
            data-step={step.kind}
            onClick={() => track('winback_welcome_cta', { step: step.kind })}
          >
            {cta}
          </Link>
          <button type="button" className="btn-ghost text-sm px-3" onClick={dismiss}>{W.notNow}</button>
        </div>
      </div>
      <WhatStoppedCard userId={userId} />
    </div>
  )
}
