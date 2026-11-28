// Win-back: the push toggle logic shared by the after-assessment screen and the installed-iPhone push ask. Same rules as the
// Settings toggle (r10): ON only with saved push_reminders = true AND a live subscription on this browser; load is read-only
// (getRegistration + getSubscription, no prompt); enablePush (the only place Notification.requestPermission runs) is called
// only from a tap; OFF is account-wide (unsubscribe here, drop the endpoint, save push_reminders = false).
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { track } from '../lib/track'
import { enablePush, disablePush, makePushPost, hasLivePushSubscription } from '../lib/pushSubscribe'
import { pushMessageFor } from '../lib/pushCopy'
import { pushToggleShowsOn } from '../lib/winback'

export type PrefsRow = { reminder_time?: string | null; push_reminders?: boolean | null } | null

export function useWinbackPush(opts: {
  userId: string | undefined
  accessToken: string | undefined
  onPrefs?: (row: PrefsRow) => void
  beforeEnable?: () => Promise<unknown>
  source: string
}) {
  const { userId, accessToken, onPrefs, beforeEnable, source } = opts
  const [pushOn, setPushOn] = useState(false) // a saved true alone renders OFF
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  useEffect(() => {
    if (!userId) return
    let cancelled = false
    supabase.from('notification_preferences').select('*').eq('user_id', userId).maybeSingle()
      .then(async ({ data }) => {
        if (cancelled) return
        const row = (data ?? null) as PrefsRow
        onPrefs?.(row)
        const savedPush = !!row?.push_reminders
        const live = savedPush ? await hasLivePushSubscription() : false
        if (cancelled) return
        setPushOn(pushToggleShowsOn(savedPush, live))
        setLoaded(true)
      })
    return () => { cancelled = true }
  }, [userId]) // eslint-disable-line react-hooks/exhaustive-deps

  const post = () => makePushPost({
    supabaseUrl: import.meta.env.VITE_SUPABASE_URL,
    anonKey: import.meta.env.VITE_SUPABASE_ANON_KEY,
    getAccessToken: () => accessToken ?? null,
  })

  const toggle = async (on: boolean) => {
    if (busy || !userId) return
    setMsg(null)
    if (!on) {
      setPushOn(false)
      void disablePush({ post: post() })
      void supabase.from('notification_preferences')
        .upsert({ user_id: userId, push_reminders: false, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
        .then(() => undefined)
      track('winback_push_off', { source })
      return
    }
    setBusy(true)
    if (beforeEnable) await beforeEnable()
    const res = await enablePush({ post: post(), vapidPublicKey: import.meta.env.VITE_VAPID_PUBLIC_KEY })
    setBusy(false)
    if (res.ok) { setPushOn(true); track('winback_push_on', { source }) }
    else { setPushOn(false); setMsg(pushMessageFor(res.reason)); track('winback_push_failed', { reason: res.reason, source }) }
  }

  return { pushOn, loaded, busy, msg, toggle }
}
