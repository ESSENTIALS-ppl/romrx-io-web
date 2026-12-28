// P1-09: weekly goal header, picker and weekly bar on the Today card (Stacy's words). If WEEKLY_GOAL_COPY is set back
// to null this renders nothing and the Today card shows its old session counter and cycle bar again.
import { useEffect, useState } from 'react'
import { Flame } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { cn } from '../lib/cn'
import { track } from '../lib/track'
import { WEEKLY_GOAL_COPY, GOAL_OPTIONS, daysThisWeek, weeklyStreak, readWeeklyGoal, weeklyGoalKey, weekStart, weekBarPct } from '../lib/weeklyGoal'

function localIso(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const GOAL_EVENT = 'romrx-weekly-goal-changed'

export function WeeklyFrequency({ userId }: { userId: string }) {
  const copy = WEEKLY_GOAL_COPY
  const [goal, setGoal] = useState<number | null>(() => readWeeklyGoal(userId))
  useEffect(() => {
    const sync = () => setGoal(readWeeklyGoal(userId))
    window.addEventListener(GOAL_EVENT, sync)
    return () => window.removeEventListener(GOAL_EVENT, sync)
  }, [userId])
  if (!copy) return null
  const choose = (n: number) => {
    try { localStorage.setItem(weeklyGoalKey(userId), String(n)) } catch { /* ignore */ }
    setGoal(n)
    window.dispatchEvent(new CustomEvent(GOAL_EVENT, { detail: { userId, goal: n } }))
    track('weekly_goal_set', { goal: n })
  }
  return (
    <div data-testid="weekly-goal-picker">
      <p className="text-sm font-semibold text-cobalt-ink mb-2">{copy.pickerTitle}</p>
      <div role="radiogroup" aria-label={copy.pickerTitle} className="grid grid-cols-5 gap-1.5">
        {GOAL_OPTIONS.map(n => (
          <button key={n} type="button" role="radio" aria-checked={goal === n} onClick={() => choose(n)}
            className={cn('min-h-[44px] min-w-[44px] rounded-md px-0.5 py-1.5 text-xs font-bold border', goal === n ? 'bg-cobalt text-white border-cobalt' : 'bg-white text-cobalt-ink border-slate-200')}>
            {copy.pickerOption(n)}
          </button>
        ))}
      </div>
    </div>
  )
}

export function WeeklyGoal({ userId, refreshKey, progressOnly = false }: { userId: string; refreshKey: number; progressOnly?: boolean }) {
  const copy = WEEKLY_GOAL_COPY
  const [goal, setGoal] = useState<number | null>(() => readWeeklyGoal(userId))
  const [picking, setPicking] = useState(false)
  const [dates, setDates] = useState<string[]>([])
  const todayIso = localIso()

  useEffect(() => {
    const sync = (e: Event) => {
      const detail = (e as CustomEvent<{ userId: string; goal: number }>).detail
      if (detail.userId === userId) { setGoal(detail.goal); setPicking(false) }
    }
    window.addEventListener(GOAL_EVENT, sync)
    return () => window.removeEventListener(GOAL_EVENT, sync)
  }, [userId])

  useEffect(() => {
    if (!copy || !userId) return
    let cancelled = false
    const since = weekStart(todayIso)
    const from = new Date(`${since}T00:00:00Z`); from.setUTCDate(from.getUTCDate() - 7 * 52)
    supabase.from('protocol_sessions').select('session_date').eq('user_id', userId).gte('session_date', from.toISOString().slice(0, 10))
      .then(({ data }) => { if (!cancelled && data) setDates(data.map(r => r.session_date as string)) })
    return () => { cancelled = true }
  }, [copy, userId, refreshKey, todayIso])

  if (!copy) return null

  const choose = (n: number) => {
    try { localStorage.setItem(weeklyGoalKey(userId), String(n)) } catch { /* ignore */ }
    setGoal(n); setPicking(false)
    track('weekly_goal_set', { goal: n })
  }

  if (progressOnly && goal === null) return null

  if (goal === null || picking) {
    return (
      <div className="rounded-lg bg-cobalt-light px-3 py-2 mt-2" data-testid="weekly-goal-picker">
        <p className="text-xs font-semibold text-cobalt-ink mb-1.5">{copy.pickerTitle}</p>
        <div role="radiogroup" aria-label={copy.pickerTitle} className="grid grid-cols-5 gap-1.5">
          {GOAL_OPTIONS.map(n => (
            <button key={n} type="button" role="radio" aria-checked={goal === n} onClick={() => choose(n)}
              className={cn('min-h-[44px] rounded-md py-1.5 text-xs font-bold border', goal === n ? 'bg-cobalt text-white border-cobalt' : 'bg-white text-cobalt-ink border-slate-200')}>
              {copy.pickerOption(n)}
            </button>
          ))}
        </div>
      </div>
    )
  }

  const done = daysThisWeek(dates, todayIso)
  const streak = weeklyStreak(dates, goal, todayIso)
  const shown = Math.min(done, goal)
  return (
    <div className="mt-2 rounded-lg bg-cobalt-light px-3 py-2" data-testid="weekly-goal">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-cobalt-ink">{copy.thisWeek(shown, goal)}</p>
          {streak > 0 && <p className="text-[11px] text-slate-600 flex items-center gap-1"><Flame size={11} className="text-orange-500" />{copy.streak(streak)}</p>}
        </div>
        {!progressOnly && <button type="button" className="min-h-[44px] min-w-[44px] text-xs font-semibold text-cobalt shrink-0" onClick={() => setPicking(true)}>{copy.change}</button>}
      </div>
      {/* P1-09: the only bar on the card while the goal is on: this week's days toward the weekly goal */}
      <div className="mt-2 w-full bg-white rounded-full h-2" aria-hidden="true" data-testid="weekly-goal-bar">
        <div className="bg-cobalt h-2 rounded-full transition-all duration-500" style={{ width: `${weekBarPct(shown, goal)}%` }} />
      </div>
    </div>
  )
}
