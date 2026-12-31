import { ReadinessTipText } from './ReadinessTipText'
import { ReadinessTipIcon } from './ReadinessTipIcon'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import {
  GAUGE_SUGGESTIONS,
  createReadinessStorageAdapter,
  gaugeStateFromSummary,
  localDateKey,
  selectGaugeSuggestions,
  type UnifiedCheckinRecord,
  type ReadinessAveragesSummary,
  type GaugeLevel,
} from '../lib/unifiedReadiness'

/** Half-dial geometry shared by check-in and body gauges: value 0-100 maps left to right over the top. */
export function halfDialPoint(v: number, r = 80, cx = 100, cy = 100) {
  const a = Math.PI * (1 - Math.max(0, Math.min(100, v)) / 100)
  return { x: cx + r * Math.cos(a), y: cy - r * Math.sin(a) }
}

// Body dial runs red to yellow to blue; check-in dial uses calm slate to cyan (no red, no 0/100 end labels).
export const DIAL_GRADIENTS = {
  body: [[0, '#DC2626'], [0.5, '#EAB308'], [1, '#1D4ED8']],
  mood: [[0, '#94A3B8'], [1, '#38E8FF']],
} as const
const DIAL_TICKS = Array.from({ length: 11 }, (_, i) => i * 10)

const LEVEL_NAMES: Record<GaugeLevel, string> = {
  1: "Rough",
  2: "Fair",
  3: "Good",
  4: "Great",
}
const GAUGE_CAPTIONS: Partial<Record<GaugeLevel, string>> = {
  4: "Every answer was high. Do your usual plan, and add a little extra if it feels right.",
}

export function HalfDial({ value, gradient, label, testid }: { value: number; gradient: keyof typeof DIAL_GRADIENTS; label: string; testid: string }) {
  const end = halfDialPoint(value, 80); const tip = halfDialPoint(value, 66)
  const gid = `${testid}-grad`
  return (
    <svg viewBox="0 0 200 112" className="w-full max-w-[240px] mx-auto" role="img" aria-label={label} data-testid={testid} data-value={value} data-gradient={gradient}>
      <defs>
        <linearGradient id={gid} x1="0" x2="1">
          {DIAL_GRADIENTS[gradient].map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}
        </linearGradient>
      </defs>
      <path d="M20 100 A80 80 0 0 1 180 100" fill="none" stroke="#E2E8F0" strokeWidth="14" strokeLinecap="round" />
      {value > 0 && <path d={`M20 100 A80 80 0 0 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`} fill="none" stroke={`url(#${gid})`} strokeWidth="14" strokeLinecap="round" data-dial-fill />}
      {DIAL_TICKS.map(t => {
        const o = halfDialPoint(t, 70); const i = halfDialPoint(t, 63)
        return <line key={t} x1={o.x.toFixed(1)} y1={o.y.toFixed(1)} x2={i.x.toFixed(1)} y2={i.y.toFixed(1)} stroke="#CBD5E1" strokeWidth="1.5" data-dial-tick />
      })}
      <line x1="100" y1="100" x2={tip.x.toFixed(2)} y2={tip.y.toFixed(2)} stroke="#0F172A" strokeWidth="3" strokeLinecap="round" />
      <circle cx="100" cy="100" r="6" fill="#0F172A" />
    </svg>
  )
}

export function MoodEmpty() {
  return (
    <div className="rounded-xl border border-dashed border-cyan-300 bg-cyan-50 p-4 text-center" data-testid="mood-average-empty">
      <p className="text-sm font-semibold text-slate-800">Check in 3 days to see your 7-day average</p>
      <Link to="/dashboard/my-protocol" className="btn-primary text-sm inline-block mt-2">Go to My Protocol</Link>
    </div>
  )
}

export function MoodAverageCard({
  userId,
  loadAverages,
}: {
  userId?: string
  loadAverages?: (uid: string, today: string) => Promise<ReadinessAveragesSummary>
}) {
  const adapter = useMemo(() => createReadinessStorageAdapter('base', supabase), [])
  const today = useMemo(() => localDateKey(), [])
  const [summary, setSummary] = useState<ReadinessAveragesSummary | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [todayRow, setTodayRow] = useState<UnifiedCheckinRecord | null>(null)
  const [tipsKey, setTipsKey] = useState<string | null>(null)
  const requestKey = JSON.stringify([userId, today])

  useEffect(() => {
    if (!userId) return
    let active = true
    const fetcher = loadAverages ?? ((uid: string, t: string) => adapter.getAverages(uid, t))
    const averages = fetcher(userId, today)
    Promise.all([averages, adapter.getToday(userId, today).then(
      (row) => ({ ok: true as const, row }),
      () => ({ ok: false as const, row: null }),
    )]).then(([res, current]) => {
      if (!active) return
      setSummary(res)
      setTodayRow(current.row)
      setTipsKey(current.ok ? requestKey : null)
      setLoaded(true)
    })
    return () => { active = false }
  }, [userId, loadAverages, adapter, today, requestKey])

  if (!userId) return null
  const state = loaded ? gaugeStateFromSummary(summary, '7d') : { empty: true as const }
  const tips = !state.empty && tipsKey === requestKey
    ? selectGaugeSuggestions(GAUGE_SUGGESTIONS.entries, state.level, userId, today, todayRow, 3, state.driver)
    : []

  return (
    <section
      className="rounded-card border border-slate-200 bg-white p-4 sm:p-5 text-center space-y-3"
      data-testid="mood-average"
      aria-label={"How you've been checking in"}
    >
      <div className="flex flex-col items-center gap-1 text-center">
        <h2 className="text-2xl font-bold text-slate-900">{"How you've been checking in"}</h2>
        <p className="text-sm text-slate-500">{"Based on your recent check-ins."}</p>
      </div>

      {!state.empty ? (
        <div data-testid="mood-average-gauge" className="space-y-3">
          <HalfDial
            value={state.dialScore}
            gradient="mood"
            testid="mood-average-dial"
            label={`7-day check-in level: ${LEVEL_NAMES[state.level]}`}
          />
            <div className="mx-auto flex w-full max-w-[240px] justify-between px-2 text-xs text-slate-500" data-testid="readiness-gauge-endpoints"><span>Rough</span><span>Great</span></div>
          <div>
            <p className="text-2xl font-bold text-cobalt" data-testid="mood-average-name">
              {LEVEL_NAMES[state.level]}
            </p>
            {GAUGE_CAPTIONS[state.level] && <p className="text-sm text-slate-500">{GAUGE_CAPTIONS[state.level]}</p>}
          </div>

          {tips.length > 0 && (
            <div className="border-t border-slate-100 pt-3 text-left space-y-2" data-testid="readiness-suggestions">
              <h3 className="text-base font-bold">{"Tips for today"}</h3>
              <ul className="rounded-xl border border-slate-200 divide-y divide-slate-200 bg-white">
                {tips.map((tip) => {
                  return (
                    <li key={tip.id} className="px-3 py-2.5">
                      <div className="flex items-start gap-2.5 text-sm text-slate-700">
<ReadinessTipIcon entry={tip} />
<span className="min-w-0"><ReadinessTipText entry={tip} /></span>
</div>
                    </li>
                  )
                })}
              </ul>
            </div>
          )}
        </div>
      ) : (
        <div className="mt-2">
          <MoodEmpty />
        </div>
      )}

      <p className="text-[10px] text-slate-500" data-testid="mood-average-reflection">
        For your own reflection. Not medical advice.
      </p>
    </section>
  )
}

export function MoodScoreDivider() {
  return (
    <p
      className="text-center text-[11px] text-slate-500"
      role="separator"
      aria-label="Separate from your body score"
      data-testid="mood-divider"
    >
      Separate from your body score
    </p>
  )
}
