import { directionForField } from '../lib/meterDirection'
import { StepVideo } from '../components/StepVideo'
import { SAVE_STATUS_FAILED, SAVE_STATUS_SAVED } from '../lib/assessmentDraftCopy'
import { Loader2, ChevronLeft, ChevronRight, ChevronDown, CheckCircle2, AlertTriangle, SkipForward } from 'lucide-react'
import { cn } from '../lib/cn'
import { STEPS as ALL_STEPS } from './assessmentSteps'
import { MeasureInput } from './AssessmentMeasure'
import { HIP_FLEX_LEFT_RIGHT_DIFFERENT, HIP_FLEX_RANGE_SOURCE, HIP_FLEX_TYPICAL_RANGE, SHOW_SLR_TYPICAL_RANGE, hipFlexScreenCopy } from '../lib/hipFlexCopy'
import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { PhoneMeter } from '../components/PhoneMeter'
import { meterLikelyAvailable } from '../lib/meterSensor'
import { METER_COPY, MEASUREMENTS_HEADER, MORE_HELP_LABEL } from '../lib/meterCopy'
import type { Field, Step } from './assessmentMeta'
import { STOP_LINE } from '../lib/stopLine'
/** Whole-flow count (Jim, Oct 26 2026 8:10 PM ET): setup (1) and ROMood (2) come before the measure steps. */
const STEPS_BEFORE_MEASURE = 2
const DEFAULT_BEFORE_MEASURE = STEPS_BEFORE_MEASURE

/** Safety, not-medical-advice or warm-up wording that must never fold under More help (Stacy, Oct 6). */
export const SAFETY_TEXT = /pain|stop if|hurt|medical|advice|warm[ -]?up|injur|doctor/i

export function AssessmentMeasureScreen(p: {
  stepIdx: number
  values: Record<string, string>
  loading: boolean
  error: string
  setPhase: (ph: 'setup' | 'mood' | 'measure' | 'lead' | 'done' | 'lead-done') => void
  setStepIdx: Dispatch<SetStateAction<number>>
  handleChange: (key: string, val: string) => void
  /** `skipped` tells the page this step was skipped (its fields count as empty even before state updates). */
  handleNext: (opts?: { skipped?: boolean }) => void
  /** Progress saving status for signed-in members. Hidden when undefined or 'idle'. */
  saveStatus?: 'idle' | 'saved' | 'failed'
  /** Profile gender, when signed in. Only male or female counts as sex known. */
  gender?: string | null
  /** P1-06 quick check: measure only these steps (default: the full assessment). */
  steps?: Step[]
  /** P1-06: screens shown before measuring, for the counter (default 2: setup and mood). */
  beforeMeasure?: number
  /** P1-06: Back on the first step (default: back to the mood screen). */
  onBackFirst?: () => void
}) {
  const { stepIdx, values, loading, error } = p
  const STEPS = p.steps ?? ALL_STEPS
  // P1-06: the quick check passes 1 (its intro screen); the full assessment keeps 2 (setup and mood).
  const STEPS_BEFORE_MEASURE = p.beforeMeasure ?? DEFAULT_BEFORE_MEASURE
  const step = STEPS[stepIdx]
  const isHip = step.id === 'hip_flex'
  const hipCopy = hipFlexScreenCopy(p.gender, parseFloat(values.hip_flex_l ?? ''), parseFloat(values.hip_flex_r ?? ''))
  const totalMeasureSteps = STEPS.length
  // Progress fills over all 11 screens, same as the counter (Quinn Oct 26): (stepIdx + 1 + 2) / (STEPS.length + 2).
  const progress = ((stepIdx + 1 + STEPS_BEFORE_MEASURE) / (totalMeasureSteps + STEPS_BEFORE_MEASURE)) * 100
  // Phone meter: one side at a time on this screen. Entering a meter step opens it on the first empty
  // side; Use this number fills THAT side (same path as typing), collapses it to "Saved: Left 48°",
  // and moves the meter to the next empty side. Switching steps resets this.
  const [meterAvail] = useState(meterLikelyAvailable)
  const meterFields = step.meter ? step.fields.filter(f => f.unit === '°') : []
  const meterOn = meterAvail && meterFields.length > 0
  const [active, setActive] = useState<{ step: number; key: string | null; notice?: string } | null>(null)
  const [savedByMeter, setSavedByMeter] = useState<Record<string, true>>({})
  if (meterOn && active?.step !== stepIdx) {
    const first = meterFields.find(f => (values[f.key] ?? '') === '')
    setActive({ step: stepIdx, key: first?.key ?? null })
  }
  const activeKey = active?.step === stepIdx ? active.key : null
  const canMeter = (f: Field) => meterOn && meterFields.includes(f)
  const useFromMeter = (f: Field, deg: number) => {
    p.handleChange(f.key, String(deg))                    // exactly the typed-entry path
    setSavedByMeter(s => ({ ...s, [f.key]: true }))
    const next = meterFields.find(o => o !== f && (values[o.key] ?? '') === '')
    setActive({ step: stepIdx, key: next?.key ?? null, notice: next ? METER_COPY.nextReady(next.label) : undefined })
  }
  // Layout item 7: the typical range shows once per step, on the side being measured now (or the first
  // side still open), never repeated on the other side. Only real "Typical range" notes move; other
  // notes (ankle "Best of 3, in cm", the SLR sex note when the range switch is off) are untouched.
  const isRangeNote = (f: Field) => f.key.startsWith('hip_flex') ? SHOW_SLR_TYPICAL_RANGE
    : !f.referenceNote && !!f.rangeSource && f.normalLow != null && f.normalHigh != null
  const isCollapsed = (f: Field) => canMeter(f) && activeKey !== f.key && (values[f.key] ?? '') !== '' && !!savedByMeter[f.key]
  const rangeOpen = step.fields.filter(f => isRangeNote(f) && !isCollapsed(f))
  const rangeKey = (rangeOpen.find(f => f.key === activeKey) ?? rangeOpen[0])?.key
  // Layout item 9: on meter steps, How to Measure + Common mistake + the lock tip fold under one
  // "More help" toggle (closed when a step opens). Setup stays open. Typed-only steps are unchanged.
  // Stacy guardrail (Oct 6, 11:43): Setup and any safety, not-medical-advice or warm-up text stay visible,
  // never under More help. A step whose How to Measure / Common mistake carries such a line (the SLR's
  // "Stop if you feel sharp pain.") keeps them open, like typed-only steps. Words unchanged.
  const safetyInHelp = [...step.howTo, step.mistake, step.mistakeFix].some(l => SAFETY_TEXT.test(l))
  const moreHelp = !!step.meter && meterAvail && !safetyInHelp
  const [help, setHelp] = useState<{ step: number; open: boolean }>({ step: stepIdx, open: false })
  const helpOpen = help.step === stepIdx && help.open
  const allMeterSaved = meterOn && meterFields.every(f => (values[f.key] ?? '') !== '') && meterFields.some(f => savedByMeter[f.key])
  const [undoSkip, setUndoSkip] = useState<{ index: number; title: string; previous: Record<string, string> } | null>(null)
  const [review, setReview] = useState<{ skipped: boolean } | null>(null)
  const [returnToReview, setReturnToReview] = useState(false)
  const reviewRef = useRef<HTMLDivElement>(null)
  const isLast = stepIdx === STEPS.length - 1
  const Root = p.steps ? 'div' : 'main'
  const Heading = p.steps ? 'h2' : 'h1'

  useEffect(() => {
    if (review) {
      reviewRef.current?.focus({ preventScroll: true })
      reviewRef.current?.scrollIntoView?.({ block: 'start' })
    }
  }, [review])

  const advance = () => {
    setUndoSkip(null)
    if (isLast) { setReview({ skipped: false }); return }
    if (returnToReview) {
      setReturnToReview(false)
      p.setStepIdx(STEPS.length - 1)
      setReview({ skipped: false })
      return
    }
    p.handleNext()
  }
  const skip = () => {
    const previous: Record<string, string> = {}
    for (const field of step.fields) previous[field.key] = values[field.key] ?? ''
    if (isLast) {
      for (const field of step.fields) p.handleChange(field.key, '')
      setUndoSkip({ index: stepIdx, title: step.title, previous })
      setReview({ skipped: true })
      return
    }
    if (returnToReview) {
      for (const field of step.fields) p.handleChange(field.key, '')
      setUndoSkip({ index: stepIdx, title: step.title, previous })
      setReturnToReview(false)
      p.setStepIdx(STEPS.length - 1)
      setReview({ skipped: false })
      return
    }
    for (const field of step.fields) p.handleChange(field.key, '')
    setUndoSkip({ index: stepIdx, title: step.title, previous })
    p.handleNext({ skipped: true })
  }
  const restoreSkip = () => {
    if (!undoSkip) return
    for (const [key, value] of Object.entries(undoSkip.previous)) p.handleChange(key, value)
    p.setStepIdx(undoSkip.index)
    setUndoSkip(null)
    setReview(null)
    window.scrollTo({ top: 0 })
  }
  const jumpToEntry = () => {
    const area = document.getElementById('assessment-measurements')
    area?.scrollIntoView?.({ block: 'start' })
    const input = area?.querySelector<HTMLInputElement>('input')
    input?.focus({ preventScroll: true })
  }

  return (
    <Root className="min-h-screen bg-surface py-6 px-4">
      <div className="max-w-lg mx-auto space-y-4">
        {/* Progress */}
        <div className="flex items-center gap-3">
          <div className="flex-1 h-1.5 bg-cobalt-light rounded-full overflow-hidden">
            <div className="h-full bg-cobalt rounded-full transition-all duration-500" data-testid="flow-progress"
              style={{ width: `${progress}%` }} />
          </div>
          <span className="text-xs text-slate-500 whitespace-nowrap" data-testid="flow-counter">Step {stepIdx + 1 + STEPS_BEFORE_MEASURE} of {totalMeasureSteps + STEPS_BEFORE_MEASURE}</span>
        </div>

        {/* Joint card */}
        {undoSkip && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-cobalt/20 bg-cobalt-light px-4 py-2 text-sm text-cobalt-ink" role="status" data-testid="skip-undo">
            <span>Skipped {undoSkip.title}.</span>
            <button type="button" onClick={restoreSkip} disabled={loading} className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center px-2 font-semibold text-cobalt underline underline-offset-4">Undo skip</button>
          </div>
        )}
        <div className="bg-white rounded-card border border-cobalt/10 shadow-sm overflow-clip">
          {/* Header */}
          <div className="bg-cobalt px-5 py-5">
            <Heading className="font-display font-bold text-xl sm:text-2xl text-white">{step.title}</Heading>
            <p className="text-white text-sm leading-relaxed mt-1">{isHip ? hipCopy.why : step.why}</p>
            <button type="button" onClick={jumpToEntry} className="mt-1 inline-flex min-h-[44px] items-center text-sm font-semibold text-white underline underline-offset-4">Enter measurement</button>
          </div>

          <div className="p-5 space-y-5">
            {/* Tool badge */}
            <div className="flex items-center gap-2 text-xs text-slate-500 bg-surface rounded-card px-3 py-2">
              <span className="text-base">📐</span>
              <span className="font-medium">{step.tool}</span>
            </div>

            {/* Demo video slot: /videos/<step id>.mp4, hidden when there is no file (lib/stepVideo.ts). */}
            <StepVideo key={step.id} stepId={step.id} title={step.title} />

            {/* Setup */}
            <div>
              <p className="text-xs font-bold text-cobalt-ink uppercase tracking-wide mb-2">Setup</p>
              <ol className="space-y-1.5">
                {step.position.map((s, i) => (
                  <li key={i} className="flex gap-2.5 text-sm text-slate-600 leading-relaxed">
                    <span className="w-5 h-5 bg-cobalt-light text-cobalt text-xs font-bold rounded-full flex items-center justify-center shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    {s}
                  </li>
                ))}
              </ol>
              {/* Jim, Oct 6 12:26 PM: always visible on every step, never under More help */}
              <p className="mt-2 text-sm font-semibold text-cobalt-ink leading-snug" data-stop-line>{STOP_LINE}</p>
            </div>

            {moreHelp && (
              <button type="button" onClick={() => setHelp({ step: stepIdx, open: !helpOpen })}
                aria-expanded={helpOpen} aria-controls="more-help" data-more-help
                className="flex items-center gap-1.5 min-h-[44px] text-sm font-semibold text-cobalt hover:underline">
                {MORE_HELP_LABEL}
                <ChevronDown size={16} aria-hidden className={cn('transition-transform', helpOpen && 'rotate-180')} />
              </button>
            )}
            {(!moreHelp || helpOpen) && (<div id={moreHelp ? 'more-help' : undefined} className="space-y-5" data-help-body>
            {/* How to */}
            <div>
              <p className="text-xs font-bold text-cobalt-ink uppercase tracking-wide mb-2">How to Measure</p>
              <ol className="space-y-1.5">
                {step.howTo.map((s, i) => (
                  <li key={i} className="flex gap-2.5 text-sm text-slate-600 leading-relaxed">
                    <span className="w-5 h-5 bg-surface border border-cobalt/10 text-slate-500 text-xs font-bold rounded-full flex items-center justify-center shrink-0 mt-0.5">
                      {i + 1}
                    </span>
                    {s}
                  </li>
                ))}
              </ol>
            </div>

            {/* Common mistake */}
            <div className="flex gap-2.5 bg-yellow-50 border border-yellow-200 rounded-card p-3">
              <AlertTriangle size={15} className="text-yellow-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold text-yellow-700">Common mistake</p>
                <p className="text-xs text-yellow-700 mt-0.5">{step.mistake}</p>
                <p className="text-xs text-yellow-800 font-medium mt-1">Fix: {step.mistakeFix}</p>
              </div>
            </div>

            {/* Hands-free tip on meter steps: the meter locks on hold (moved under More help, item 9) */}
            </div>)}
            {moreHelp && (
              <p className="text-sm text-slate-600" data-lock-tip>🔒 Can't see the screen at the end? Hold still. The number locks and dings, so you can read it after.</p>
            )}

            {/* Input fields */}
            <div id="assessment-measurements" className="space-y-4 pt-4 border-t border-cobalt/10 scroll-mt-20">
              <p className="text-xs font-bold text-cobalt-ink uppercase tracking-wide" data-measurements-header>{MEASUREMENTS_HEADER}</p>
              {step.meter && !meterAvail && <p className="text-xs text-slate-500" data-desktop-note>{METER_COPY.desktopNote}</p>}
              {step.fields.map(f => {
                const v = values[f.key] ?? ''
                const isActive = activeKey === f.key && !!step.meter
                if (canMeter(f) && !isActive && v !== '' && savedByMeter[f.key]) {
                  return (
                    <div key={f.key} data-saved-row={f.key}
                      className="flex items-center gap-2 rounded-card border border-meter-text/20 bg-meter-tint pl-3 pr-1 min-h-[44px]">
                      <CheckCircle2 size={16} className="text-meter-text shrink-0" />
                      <span className="text-sm font-bold text-cobalt-ink">{METER_COPY.saved(f.label, v)}</span>
                      <button type="button" onClick={() => setActive({ step: stepIdx, key: f.key })}
                        className="ml-auto min-h-[44px] px-2 text-sm font-semibold text-meter-text hover:underline">{METER_COPY.measureAgain}</button>
                    </div>
                  )
                }
                return (
                  <div key={f.key} className="space-y-3">
                    <MeasureInput field={f.key.startsWith('hip_flex') ? { ...f, referenceNote: SHOW_SLR_TYPICAL_RANGE ? HIP_FLEX_TYPICAL_RANGE : hipCopy.inputNote } : f} value={v} onChange={p.handleChange}
                      onMeasure={canMeter(f) ? () => setActive({ step: stepIdx, key: f.key }) : undefined} measuring={isActive}
                      upNext={canMeter(f) && !isActive && activeKey != null && v === ''}
                      hideRange={isRangeNote(f) && f.key !== rangeKey} />
                    {isActive && step.meter && (
                      <PhoneMeter key={`${stepIdx}-${f.key}`} movement={step.title} sideLabel={f.label} grip={step.meter.grip} direction={directionForField(f.key)}
                        notice={active?.notice}
                        onUse={deg => useFromMeter(f, deg)} onClose={() => setActive({ step: stepIdx, key: null })} />
                    )}
                  </div>
                )
              })}
              {allMeterSaved && activeKey == null && (
                <p className="flex items-center gap-1.5 text-sm font-semibold text-meter-text" role="status" data-all-saved>
                  <CheckCircle2 size={16} /> {METER_COPY.allSaved(meterFields.map(f => f.label))}
                </p>
              )}
              {(() => {
                const src = [...new Set(step.fields.filter(f => f.rangeSource && f.normalLow != null).map(f => f.rangeSource!))]
                return src.length ? <p className="text-xs text-slate-600" data-range-source>Source: {src.join('; ')}</p> : null
              })()}
              {isHip && (
                <div className="text-xs text-slate-500 space-y-1" data-unscored-note>
                  {SHOW_SLR_TYPICAL_RANGE && <p data-range-source>{HIP_FLEX_RANGE_SOURCE}</p>}
                  {hipCopy.lines.map(l => (
                    <p key={l} className={l === HIP_FLEX_LEFT_RIGHT_DIFFERENT ? 'font-semibold text-slate-600' : undefined}>{l}</p>
                  ))}
                </div>
              )}
            </div>

            {/* Typed-only angle steps (and no-meter devices) keep the screenshot tip here; on meter steps
                the lock tip lives under More help (item 9). */}
            {moreHelp ? null : step.fields.some(f => f.unit === '°') ? (
              <p className="text-center text-xs text-slate-500">
                📸 Can't tap the screen? Say <span className="font-semibold">&ldquo;Hey Siri, take a screenshot&rdquo;</span> (iPhone) or <span className="font-semibold">&ldquo;Hey Google, take a screenshot&rdquo;</span> (Android).
              </p>
            ) : null}

            {error && <p className="text-xs text-red-700 bg-red-50 rounded-lg px-3 py-2">{error}</p>}

            {p.saveStatus && p.saveStatus !== 'idle' ? (
              <p className={p.saveStatus === 'failed' ? 'text-center text-xs text-amber-700' : 'text-center text-xs text-slate-500'} data-save-status={p.saveStatus} role="status">
                {p.saveStatus === 'failed' ? SAVE_STATUS_FAILED : SAVE_STATUS_SAVED}
              </p>
            ) : null}

            {review && (
              <div ref={reviewRef} tabIndex={-1} role="region" aria-labelledby="assessment-review-title" className="rounded-card border border-cobalt/20 bg-surface p-4 scroll-mt-20 outline-none" data-testid="assessment-review">
                <h2 id="assessment-review-title" className="font-display text-lg font-bold text-cobalt-ink">Review your measurements</h2>
                <p className="mt-1 text-sm text-slate-600">Check what you completed before submitting. You can go back to any step.</p>
                <ul className="mt-3 divide-y divide-slate-200">
                  {STEPS.map((st, i) => {
                    const vals = st.fields.map(field => (i === stepIdx && review.skipped ? '' : (values[field.key] ?? '').trim()))
                    const filled = vals.filter(v => v !== '').length
                    const status = filled === 0 ? 'Skipped' : filled === st.fields.length ? 'Completed' : 'Partially completed'
                    return (
                      <li key={st.id} className="flex items-center justify-between gap-3 py-2">
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-800">{st.title}</p>
                          <p className={cn('text-xs mt-0.5', filled === 0 ? 'text-slate-600' : 'text-cobalt-ink')}>{status}</p>
                        </div>
                        <button type="button" disabled={loading} aria-label={'Edit ' + st.title}
                          onClick={() => {
                            setReview(null)
                            if (i !== stepIdx) {
                              setReturnToReview(true)
                              p.setStepIdx(i)
                            }
                            window.scrollTo({ top: 0 })
                          }}
                          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center px-2 text-sm font-semibold text-cobalt underline underline-offset-4">Edit</button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}

            {/* Navigation */}
            <div className="sticky bottom-0 z-10 -mx-5 -mb-5 flex items-center justify-between gap-2 border-t border-slate-200 bg-white px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] shadow-[0_-4px_12px_rgba(15,23,42,0.06)] sm:px-5" data-testid="assessment-actions">
              <button
                type="button"
                disabled={loading}
                onClick={() => {
                  if (review) { setReview(null); return }
                  setUndoSkip(null)
                  if (stepIdx > 0) { p.setStepIdx(s => s - 1); window.scrollTo({ top: 0 }) } else if (p.onBackFirst) p.onBackFirst(); else p.setPhase('mood')
                }}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 text-sm text-slate-600 hover:text-cobalt px-3 py-2 rounded-card hover:bg-cobalt-light transition-colors"
              >
                <ChevronLeft size={15} /> Back
              </button>

              <div className="flex items-center gap-2">
                {!review && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={skip}
                  className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 text-sm text-slate-600 hover:text-cobalt-ink px-3 py-2 rounded-card hover:bg-surface transition-colors"
                >
                  <SkipForward size={13} /> Skip
                </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (!review) { advance(); return }
                    if (review.skipped) {
                      for (const field of step.fields) p.handleChange(field.key, '')
                      p.handleNext({ skipped: true })
                    } else p.handleNext()
                  }}
                  disabled={loading}
                  className="btn-primary min-h-[44px] min-w-[44px] flex items-center gap-2"
                >
                  {loading
                    ? <><Loader2 size={14} className="animate-spin" /> Submitting...</>
                    : review
                      ? <><CheckCircle2 size={14} /> Submit</>
                      : isLast
                        ? <>Review <ChevronRight size={14} /></>
                        : <>Next <ChevronRight size={14} /></>
                  }
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Step dots */}
        <div className="flex justify-center gap-1.5">
          {STEPS.map((_, i) => (
            <div key={i} className={cn(
              'rounded-full transition-all duration-300',
              i === stepIdx ? 'bg-cobalt w-5 h-2' : i < stepIdx ? 'bg-cobalt/40 w-2 h-2' : 'bg-gray-200 w-2 h-2'
            )} />
          ))}
        </div>
      </div>
    </Root>
  )
}
