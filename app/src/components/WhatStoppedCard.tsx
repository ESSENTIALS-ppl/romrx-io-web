// Win-back change 5: one-tap "What stopped you?" (Kai L33) with an Other box. Shown with the welcome-back card.
// Storage: WHAT_STOPPED_STORE in lib/winback.ts. Grant 4:34 PM ET: the flag stays 'none' (off) in this build, so nothing
// is written. When flipped to 'product_events', only the reason code is logged; the Other text is never sent. No new table.
import { useState } from 'react'
import { track } from '../lib/track'
import {
  WHAT_STOPPED_STORE, canSendWhatStopped, normalizeOtherText, whatStoppedDoneKey, whatStoppedEventProps,
  WHAT_STOPPED_OTHER_MAX, type WhatStoppedReason, type WhatStoppedStore,
} from '../lib/winback'
import { WINBACK_COPY as W } from '../lib/winbackCopy'

export type WhatStoppedSubmit = (answer: { reason: WhatStoppedReason; otherText: string | null }) => Promise<{ ok: boolean }>

/** Default submit for the configured store. 'none' writes nothing. */
export function submitForStore(store: WhatStoppedStore): WhatStoppedSubmit {
  return async ({ reason }) => {
    if (store === 'product_events') track('winback_what_stopped', whatStoppedEventProps(reason))
    return { ok: true }
  }
}

const OPTIONS: { reason: WhatStoppedReason; label: string }[] = [
  { reason: 'opt1', label: W.stoppedOpt1 },
  { reason: 'opt2', label: W.stoppedOpt2 },
  { reason: 'opt3', label: W.stoppedOpt3 },
  { reason: 'opt4', label: W.stoppedOpt4 },
  { reason: 'other', label: W.stoppedOther },
]

export function WhatStoppedCard({ userId, submit }: { userId: string; submit?: WhatStoppedSubmit }) {
  const send = submit ?? submitForStore(WHAT_STOPPED_STORE)
  const [done, setDone] = useState(() => { try { return localStorage.getItem(whatStoppedDoneKey(userId)) === '1' } catch { return false } })
  const [thanks, setThanks] = useState(false)
  const [otherOpen, setOtherOpen] = useState(false)
  const [otherText, setOtherText] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  if (done && !thanks) return null

  const finish = () => {
    try { localStorage.setItem(whatStoppedDoneKey(userId), '1') } catch { /* ignore */ }
    setDone(true)
  }

  const answer = async (reason: WhatStoppedReason) => {
    if (busy || !canSendWhatStopped(reason, otherText)) return
    setBusy(true); setErr('')
    const res = await send({ reason, otherText: reason === 'other' ? normalizeOtherText(otherText) : null }).catch(() => ({ ok: false }))
    setBusy(false)
    if (!res.ok) { setErr(W.error); return }
    setThanks(true)
    finish()
  }

  const skip = () => { finish(); track('winback_what_stopped_skipped', {}) }

  if (thanks) {
    return (
      <div className="rounded-card border border-slate-200 bg-white p-4" data-testid="what-stopped-thanks">
        <p className="text-sm text-slate-700">{W.thanks}</p>
      </div>
    )
  }

  return (
    <div className="rounded-card border border-slate-200 bg-white p-4 space-y-3" data-testid="what-stopped-card">
      <p className="text-sm font-bold text-cobalt-ink">{W.stoppedQuestion}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={W.stoppedQuestion}>
        {OPTIONS.map(o => (
          <button
            key={o.reason}
            type="button"
            data-reason={o.reason}
            disabled={busy}
            aria-pressed={o.reason === 'other' ? otherOpen : undefined}
            onClick={() => (o.reason === 'other' ? setOtherOpen(v => !v) : void answer(o.reason))}
            className="rounded-full border border-cobalt/30 px-3 py-1.5 text-xs font-semibold text-cobalt-ink hover:bg-cobalt/5 disabled:opacity-60"
          >
            {o.label}
          </button>
        ))}
      </div>
      {otherOpen && (
        <div className="space-y-2">
          <textarea
            data-testid="what-stopped-other"
            aria-label={W.stoppedOther}
            value={otherText}
            maxLength={WHAT_STOPPED_OTHER_MAX}
            onChange={e => setOtherText(e.target.value)}
            rows={3}
            className="input w-full text-sm"
          />
          <button
            type="button"
            data-testid="what-stopped-send"
            disabled={busy || !canSendWhatStopped('other', otherText)}
            onClick={() => void answer('other')}
            className="btn-primary text-sm disabled:opacity-50"
          >
            {W.send}
          </button>
        </div>
      )}
      {err && <p className="text-xs text-red-600">{err}</p>}
      <button type="button" onClick={skip} className="text-xs font-semibold text-slate-500 hover:underline">{W.skip}</button>
    </div>
  )
}
