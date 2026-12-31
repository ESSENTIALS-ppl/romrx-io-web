import { ReadinessPlanIcon, ReadinessArrow } from './ReadinessPlanIcon'
import { ReadinessTipText } from './ReadinessTipText'
import { buildBasePrep } from '../lib/basePrep'
import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import sportCopyData from '../data/readiness-sport-copy.json'
import {
  UNIFIED_QUESTIONS,
  mapConfiguredAnswers,
  GAUGE_SUGGESTIONS,
  createReadinessStorageAdapter,
  localDateKey,
  lookupMatrixResult,
  selectDailySuggestions,
  shouldShowDailyCheckin,
  type QuestionScore,
  type UnifiedCheckinRecord,
} from '../lib/unifiedReadiness'

const SPORT_COPY = sportCopyData as { rows: Record<string, { headline: string; caption: string; summary: string; actualTime: string; levelName: string; tips?: Record<string, string> }> }

type FlowStep = 'checkin' | 'result' | 'prep' | 'done'

export function BaseReadinessCheckin({ userId, protocolExercises = [] }: { userId?: string; protocolExercises?: string[] }) {
  const adapter = useMemo(() => createReadinessStorageAdapter('base', supabase), [])
  const today = useMemo(() => localDateKey(), [])
  const [loaded, setLoaded] = useState(false)
  const [todayRow, setTodayRow] = useState<UnifiedCheckinRecord | null>(null)
  const [skippedToday, setSkippedToday] = useState(false)
  const [step, setStep] = useState<FlowStep>('checkin')
  const [answers, setAnswers] = useState<Partial<Record<string, QuestionScore>>>({})
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!userId) {
      setLoaded(true)
      return
    }
    let active = true
    adapter.getToday(userId, today).then((row) => {
      if (!active) return
      setTodayRow(row)
      setLoaded(true)
    })
    return () => {
      active = false
    }
  }, [adapter, userId, today])

  if (!loaded || !userId) return null
  if (step === 'done') return null
  if (step === 'checkin' && !shouldShowDailyCheckin(userId, todayRow, skippedToday)) {
    return null
  }

  const mappedAnswers = mapConfiguredAnswers(answers)
  const allAnswered = mappedAnswers !== null

  const handleSelect = (key: string, score: QuestionScore) => {
    setAnswers((prev) => ({ ...prev, [key]: score }))
  }

  const handleSubmit = async () => {
    if (!mappedAnswers || saving) return
    setSaving(true)
    try {
      const rec = await adapter.saveToday(userId, mappedAnswers, {}, today)
      setTodayRow(rec)
      setStep('result')
    } finally {
      setSaving(false)
    }
  }

  const handleSkip = () => {
    // Skip writes NOTHING to localStorage or RPC and continues to Today's Protocol
    setSkippedToday(true)
    setStep('done')
  }


  if (step === 'checkin') {
    return (
      <section
        className="rounded-card border border-slate-200 bg-white p-3 sm:p-6 space-y-5"
        data-testid="base-readiness-checkin"
        aria-label="Daily check-in"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-cobalt">Before My Protocol</p>
            <h2 className="text-[26px] leading-tight font-bold text-slate-900 mt-1">Daily check-in</h2>
          </div>
        </div>

        <div className="space-y-4">
          {UNIFIED_QUESTIONS.map((q) => (
            <div key={q.id} className="space-y-2" role="radiogroup" aria-label={q.prompt}>
              <p className="text-sm font-semibold text-slate-800">{q.prompt}</p>
              <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
                {q.choices.map(({ label, icon, score }) => {
                  
                  const selected = answers[q.id] === score
                  return (
                    <button
                      key={label}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => handleSelect(q.id, score)}
                      data-testid={`base-q-${q.id}-${score}`}
                      className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border px-1 py-3 sm:p-3 min-w-0 text-center transition min-h-[76px] ${
                        selected
                          ? 'border-cobalt bg-cobalt text-white ring-1 ring-cobalt'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                      }`}
                    >
                      <span
                        className="w-[34px] h-[34px] shrink-0 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                        dangerouslySetInnerHTML={{ __html: icon }}
                      />
                      <span className="text-xs font-medium leading-tight">{label}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            disabled={!allAnswered || saving}
            onClick={handleSubmit}
            data-testid="base-readiness-submit"
            className="btn-primary w-full disabled:opacity-40 inline-flex items-center justify-center gap-2"
          >
            {saving ? 'Saving...' : 'See my results'}
          <ReadinessArrow />
          </button>
          <button
            type="button"
            onClick={handleSkip}
            data-testid="base-readiness-skip"
            className="text-xs text-cobalt hover:text-slate-700 underline underline-offset-2 text-center font-semibold"
          >
            Skip to My Protocol
          </button>
        </div>
      </section>
    )
  }

  if (!todayRow) return null
  const entry = lookupMatrixResult(todayRow.overall_level, todayRow.driver)
  const baseRow = SPORT_COPY.rows[entry.resultId]
  const sportSummary = baseRow.summary
  const baseHeadline = baseRow.headline
  const baseCaption = baseRow.caption
  const basePrep = buildBasePrep(todayRow, protocolExercises)
  const baseTime = basePrep.totalMinutes + ' min'
  const tips = selectDailySuggestions(
    GAUGE_SUGGESTIONS.entries,
    todayRow.overall_level,
    userId,
    today,
    3,
    todayRow.driver,
  )

  if (step === 'result') {
    return (
      <section
        className="rounded-card border border-slate-200 bg-white p-3 sm:p-6 space-y-5"
        data-testid="base-readiness-result"
        aria-label="Your results"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-[26px] leading-tight font-bold text-slate-900">Your results</p>
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-semibold text-cobalt">
            {baseRow.levelName}
          </span>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
          <h2 data-result-part="headline" className="text-[25px] leading-[1.15] font-bold text-cobalt [text-wrap:balance]">{baseHeadline}</h2>
          <p className="text-sm text-slate-600" data-result-part="caption">{baseCaption}</p>
        </div>

        <div className="rounded-xl border border-transparent bg-blue-50 p-4 space-y-3" data-result-part="prep">
          <div className="flex items-center gap-3" data-result-part="plan-row">
            <ReadinessPlanIcon name={todayRow.overall_level === 4 ? 'body-C-3' : 'body-C-2'} />
            <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-base font-bold text-slate-900">{basePrep.title}</h3>
            <span className="text-xs font-semibold text-slate-600">{baseTime}</span>
          </div>
          {basePrep.title === 'Standard warm-up' && (
            <p className="text-xs text-slate-600" data-result-part="prep-detail">30 sec of easy walking or marching in place, 2 min of Base exercises, 30 sec trying the first movement in My Protocol.</p>
          )}

          </div>
          </div>

          <div className="border-t border-slate-200 pt-3 space-y-1" data-result-part="training-row">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-500">Today's Protocol</span>
            <h3 className="text-base font-bold text-slate-900">{sportSummary.split('. ')[0]}</h3>
          </div>
          <p className="text-xs text-slate-600" data-result-part="training">{sportSummary.split('. ').slice(1).join('. ')}</p>
        </div>
        </div>

        {tips.length > 0 && (
          <div className="space-y-2">
            <h3 className="text-base font-bold text-slate-900">Tips for today</h3>
            <ul className="rounded-xl border border-slate-200 divide-y divide-slate-200 bg-white">
              {tips.map((tip) => {
                return (
                  <li key={tip.id} className="px-3.5 py-2.5">
                    <div className="text-sm text-slate-700"><ReadinessTipText entry={tip} /></div>
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => setStep('prep')}
            data-testid="base-readiness-to-prep"
            className="btn-primary w-full inline-flex items-center justify-center gap-2"
          >
            See your warm-up
          <ReadinessArrow />
          </button>
          <button
            type="button"
            onClick={() => setStep('done')}
            data-testid="base-readiness-skip-prep"
            className="text-xs text-cobalt hover:text-slate-700 underline underline-offset-2 text-center font-semibold"
          >
            Skip to My Protocol
          </button>
        </div>
      </section>
    )
  }

  return (
    <section
      className="rounded-card border border-slate-200 bg-white p-5 sm:p-6 space-y-4"
      data-testid="base-readiness-prep"
      aria-label="Get ready"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-cobalt">Get ready</p>
          <h2 className="text-lg font-bold text-slate-900 mt-0.5">{basePrep.title}</h2>
        </div>
        <span className="text-xs font-semibold text-slate-600">{baseTime}</span>
      </div>

      {basePrep.blocks.map((block) => (
        <div key={block.title} className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-bold text-slate-900">{block.title}</h3>
            <span className="shrink-0 text-xs font-semibold text-slate-600">{block.minutes} min</span>
          </div>
          <ol className="list-decimal pl-5 space-y-2 text-sm text-slate-700">
            {block.steps.map((stepText) => <li key={stepText}>{stepText}</li>)}
          </ol>
        </div>
      ))}

      <div className="pt-1">
        <button
          type="button"
          onClick={() => setStep('done')}
          data-testid="base-readiness-finish-prep"
          className="btn-primary w-full sm:w-auto"
        >
          Go to Today's Protocol
        </button>
      </div>
    </section>
  )
}
