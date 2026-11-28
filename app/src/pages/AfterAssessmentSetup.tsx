// Win-back change 1 (+2): one screen right after the assessment for a Base user (Kai v3 L35, Grant 4:23 PM ET).
// iPhone Safari, not installed: Add to Home Screen FIRST (plain steps), then reminder time and calendar; NO push ask here,
//   because iPhone web push works only in the installed app. The push ask comes once ROMRx is opened from the Home Screen.
// iPhone opened from the Home Screen: push first, then reminder time and calendar.
// Android, desktop and other browsers: the current flow, reminder time, push, calendar.
// Push uses the EXISTING save-push flow via useWinbackPush (Settings r10 rules); calendar uses the EXISTING .ics download.
// Opt-in only: nothing prompts or subscribes on load; Notification.requestPermission runs only inside enablePush, from a tap.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Calendar, Loader2 } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { useWinbackPush, type PrefsRow } from '../hooks/useWinbackPush'
import { supabase } from '../lib/supabase'
import { track } from '../lib/track'
import { fetchCalendarIcs, saveIcsDownload } from '../lib/addToCalendar'
import { friendlyTimeZone } from '../lib/reminderCopy'
import { toWholeHour, saveReminderTime, isValidReminderTime, OPT_IN_DEFAULT_TIME } from '../lib/reminderOptIn'
import { isStandalone } from '../lib/addToHomeScreen'
import { setupMode, setupNextTarget } from '../lib/winback'
import { WINBACK_COPY as W } from '../lib/winbackCopy'
import { IphoneA2hsCard } from '../components/IphoneA2hsCard'
import { WinbackPushToggle } from '../components/WinbackPushToggle'

export function AfterAssessmentSetup() {
  const { user, session } = useAuth()
  const navigate = useNavigate()
  const { search } = useLocation()
  const next = setupNextTarget(search)
  const mode = useMemo(() => setupMode(
    typeof navigator === 'undefined' ? '' : navigator.userAgent,
    typeof window === 'undefined' ? false : isStandalone(window as never),
  ), [])
  const timezone = useMemo(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York', [])
  const [time, setTime] = useState(OPT_IN_DEFAULT_TIME)
  const timeRef = useRef(time); timeRef.current = time
  const savedTime = useRef<string | null>(null)
  const [calBusy, setCalBusy] = useState(false)
  const [calMsg, setCalMsg] = useState<string | null>(null)

  useEffect(() => { track('winback_setup_viewed', { mode }) }, [mode])

  // Same write ReminderOptIn and Settings do (existing columns). It never opts anyone in by itself.
  const saveTimeIfChanged = async (): Promise<boolean> => {
    const t = timeRef.current
    if (!user?.id || !isValidReminderTime(t)) return false
    if (savedTime.current === toWholeHour(t)) return true
    const { error } = await saveReminderTime(
      row => supabase.from('notification_preferences').upsert(row, { onConflict: 'user_id' }),
      user.id, t, timezone,
    )
    if (!error) savedTime.current = toWholeHour(t)
    return !error
  }

  const onPrefs = (row: PrefsRow) => {
    const t = row?.reminder_time?.slice(0, 5)
    if (t && isValidReminderTime(t)) { setTime(toWholeHour(t)); savedTime.current = toWholeHour(t) }
  }
  const push = useWinbackPush({ userId: user?.id, accessToken: session?.access_token, onPrefs, beforeEnable: saveTimeIfChanged, source: 'setup' })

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
    track('winback_setup_continue', { push_on: push.pushOn, mode })
    navigate(next, { replace: true })
  }

  const timeCard = (
    <div key="time" className="rounded-card border border-cobalt/20 bg-white p-4 space-y-2" data-section="time">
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
  )
  const pushCard = (
    <div key="push" className="rounded-card border border-cobalt/20 bg-white p-4" data-section="push">
      <WinbackPushToggle on={push.pushOn} busy={push.busy} msg={push.msg} onToggle={v => void push.toggle(v)} />
    </div>
  )
  const a2hsCard = <div key="a2hs" data-section="a2hs"><IphoneA2hsCard placement="setup" /></div>
  const calendarCard = (
    <div key="calendar" className="rounded-card border border-cobalt/20 bg-white p-4 space-y-1" data-section="calendar">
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
  )

  const sections = mode === 'iphone_install' ? [a2hsCard, timeCard, calendarCard]
    : mode === 'iphone_installed' ? [pushCard, timeCard, calendarCard]
    : [timeCard, pushCard, calendarCard]

  return (
    <div className="min-h-screen bg-surface py-8 px-4" data-testid="winback-setup" data-mode={mode}>
      <div className="max-w-lg mx-auto space-y-5">
        <h1 className="font-display font-bold text-cobalt-ink text-2xl" data-testid="winback-setup-title">{W.setupTitle}</h1>
        {sections}
        <button type="button" onClick={() => void handleContinue()} className="btn-primary w-full text-base py-3" data-testid="winback-setup-continue">
          {W.continue}
        </button>
      </div>
    </div>
  )
}
