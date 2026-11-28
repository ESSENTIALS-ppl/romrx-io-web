// Win-back change 1 (Kai L29): one screen right after the assessment for a Base user. Pick a reminder time, turn on web push
// with the EXISTING save-push flow (lib/pushSubscribe; same rules as the Settings toggle from r10), and add plan days and the
// retest date to the calendar with the EXISTING .ics download (lib/addToCalendar). iPhone Safari also gets the
// Add to Home Screen card (change 2). Opt-in only: nothing prompts or subscribes on load; Notification.requestPermission
// runs only inside enablePush, called only from a tap on the toggle.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Bell, Calendar, Loader2 } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { supabase } from '../lib/supabase'
import { track } from '../lib/track'
import { cn } from '../lib/cn'
import { enablePush, disablePush, makePushPost, hasLivePushSubscription } from '../lib/pushSubscribe'
import { pushMessageFor } from '../lib/pushCopy'
import { fetchCalendarIcs, saveIcsDownload } from '../lib/addToCalendar'
import { friendlyTimeZone } from '../lib/reminderCopy'
import { toWholeHour, saveReminderTime, isValidReminderTime, OPT_IN_DEFAULT_TIME } from '../lib/reminderOptIn'
import { pushToggleShowsOn, setupNextTarget } from '../lib/winback'
import { WINBACK_COPY as W } from '../lib/winbackCopy'
import { IphoneA2hsCard } from '../components/IphoneA2hsCard'

export function AfterAssessmentSetup() {
  const { user, session } = useAuth()
  const navigate = useNavigate()
  const { search } = useLocation()
  const next = setupNextTarget(search)
  const timezone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York', [])
  const [time, setTime] = useState(OPT_IN_DEFAULT_TIME)
  const savedTime = useRef<string | null>(null)
  const [pushOn, setPushOn] = useState(false) // a saved true alone renders OFF (r10)
  const [pushBusy, setPushBusy] = useState(false)
  const [pushMsg, setPushMsg] = useState<string | null>(null)
  const [calBusy, setCalBusy] = useState(false)
  const [calMsg, setCalMsg] = useState<string | null>(null)

  useEffect(() => { track('winback_setup_viewed', {}) }, [])

  useEffect(() => {
    if (!user?.id) return
    let cancelled = false
    supabase.from('notification_preferences').select('*').eq('user_id', user.id).maybeSingle()
      .then(({ data }) => {
        if (cancelled || !data) return
        const row = data as { reminder_time?: string | null; push_reminders?: boolean | null }
        const t = row.reminder_time?.slice(0, 5)
        if (t && isValidReminderTime(t)) { setTime(toWholeHour(t)); savedTime.current = toWholeHour(t) }
        const savedPush = !!row.push_reminders
        // Read-only check (getRegistration + getSubscription): no prompt, no subscribe.
        if (savedPush) void hasLivePushSubscription().then(live => { if (!cancelled) setPushOn(pushToggleShowsOn(savedPush, live)) })
      })
    return () => { cancelled = true }
  }, [user?.id])

  // Same write ReminderOptIn and Settings do (existing columns). It never opts anyone in by itself.
  const saveTimeIfChanged = async (): Promise<boolean> => {
    if (!user?.id || !isValidReminderTime(time)) return false
    if (savedTime.current === toWholeHour(time)) return true
    const { error } = await saveReminderTime(
      row => supabase.from('notification_preferences').upsert(row, { onConflict: 'user_id' }),
      user.id, time, timezone,
    )
    if (!error) savedTime.current = toWholeHour(time)
    return !error
  }

  const post = () => makePushPost({
    supabaseUrl: import.meta.env.VITE_SUPABASE_URL,
    anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
    getAccessToken: () => session?.access_token ?? null,
  })

  const handlePushToggle = async (on: boolean) => {
    if (pushBusy || !user?.id) return
    setPushMsg(null)
    if (!on) {
      // Turning off stays account-wide, as in Settings: unsubscribe here, drop the endpoint, save push_reminders = false.
      setPushOn(false)
      void disablePush({ post: post() })
      void supabase.from('notification_preferences')
        .upsert({ user_id: user.id, push_reminders: false, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
        .then(() => undefined)
      track('winback_push_off', {})
      return
    }
    setPushBusy(true)
    await saveTimeIfChanged()
    const res = await enablePush({ post: post(), vapidPublicKey: import.meta.env.VITE_VAPID_PUBLIC_KEY })
    setPushBusy(false)
    if (res.ok) { setPushOn(true); track('winback_push_on', {}) }
    else { setPushOn(false); setPushMsg(pushMessageFor(res.reason)); track('winback_push_failed', { reason: res.reason }) }
  }

  const handleCalendar = async () => {
    if (!session?.access_token) { setCalMsg(W.calendarError); return }
    setCalBusy(true); setCalMsg(null)
    await saveTimeIfChanged()
    const res = await fetchCalendarIcs({
      supabaseUrl: import.meta.env.VITE_SUPABASE_URL,
      anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
      accessToken: session.access_token,
    })
    if (res.ok) { saveIcsDownload(res.filename, res.ics); track('winback_calendar_downloaded', {}) }
    else setCalMsg(W.calendarError)
    setCalBusy(false)
  }

  const handleContinue = async () => {
    await saveTimeIfChanged()
    track('winback_setup_continue', { push_on: pushOn })
    navigate(next, { replace: true })
  }

  return (
    <div className="min-h-screen bg-surface py-8 px-4" data-testid="winback-setup">
      <div className="max-w-lg mx-auto space-y-5">
        <h1 className="font-display font-bold text-cobalt-ink text-2xl" data-testid="winback-setup-title">{W.setupTitle}</h1>

        <div className="rounded-card border border-cobalt/20 bg-white p-4 space-y-2">
          <div className="flex items-center gap-3">
            <label htmlFor="winback-time" className="text-xs font-semibold text-slate-500">{W.timeLabel}</label>
            <input
              id="winback-time"
              type="time"
              step={3600}
              value={time}
              onChange={e => setTime(toWholeHour(e.target.value))}
              className="input max-w-[8rem] text-cobalt-ink"
              data-testid="winback-time"
            />
          </div>
          <p className="text-xs text-slate-500">{W.timeHelper(friendlyTimeZone(timezone))}</p>
        </div>

        <IphoneA2hsCard placement="setup" />

        <div className="rounded-card border border-cobalt/20 bg-white p-4 space-y-2">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-start gap-2">
              <Bell size={14} className="text-slate-500 mt-0.5 shrink-0" />
              <div>
                <p className="text-sm font-medium text-cobalt-ink">{W.pushTitle}</p>
                <p className="text-xs text-slate-500 mt-0.5">{W.pushHelp}</p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={pushOn}
              aria-label={W.pushTitle}
              disabled={pushBusy}
              onClick={() => void handlePushToggle(!pushOn)}
              data-testid="winback-push-toggle"
              className={cn(
                'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-cobalt focus:ring-offset-2 disabled:opacity-60',
                pushOn ? 'bg-cobalt' : 'bg-slate-300',
              )}
            >
              <span className={cn('inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform', pushOn ? 'translate-x-6' : 'translate-x-1')} />
            </button>
          </div>
          {pushMsg && <p className="text-xs text-red-700 bg-red-50 rounded-card px-3 py-2" data-testid="winback-push-msg">{pushMsg}</p>}
        </div>

        <div className="rounded-card border border-cobalt/20 bg-white p-4 space-y-1">
          <button
            type="button"
            onClick={() => void handleCalendar()}
            disabled={calBusy || !session}
            className="w-full rounded-xl border border-cobalt/20 bg-white py-2.5 px-3 text-sm font-semibold text-cobalt-ink flex items-center justify-center gap-2 disabled:opacity-60"
            data-testid="winback-add-to-calendar"
          >
            {calBusy ? <Loader2 size={14} className="animate-spin" /> : <Calendar size={14} />}
            {W.calendarButton}
          </button>
          <p className="text-xs text-slate-500 pl-1">{W.calendarHelp}</p>
          {calMsg && <p className="text-xs text-red-700 bg-red-50 rounded-card px-3 py-2">{calMsg}</p>}
        </div>

        <button type="button" onClick={() => void handleContinue()} className="btn-primary w-full text-base py-3" data-testid="winback-setup-continue">
          {W.continue}
        </button>
      </div>
    </div>
  )
}
