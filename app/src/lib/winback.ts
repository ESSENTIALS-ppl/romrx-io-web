// Base win-back in-app logic (Grant, Nov 28 2026; Kai plan section 2). Pure helpers, unit tested in winback.test.ts.
// Base only. Retests stay every 6 weeks (42 days, same as My Body). Nothing here prompts for notifications.

// ── Change 1: one screen right after the assessment ──
export const SETUP_PATH = '/onboarding/next-steps'
export const SETUP_NEXT_ALLOWED = ['/dashboard/my-protocol', '/dashboard/what-changed'] as const
export const SETUP_DEFAULT_NEXT = '/dashboard/my-protocol'

/** Where Continue goes: only an allowed in-app path from ?next=, else today's session. */
export function setupNextTarget(search: string): string {
  const next = new URLSearchParams(search).get('next') ?? ''
  return (SETUP_NEXT_ALLOWED as readonly string[]).includes(next) ? next : SETUP_DEFAULT_NEXT
}

export function setupPathFor(next: string): string {
  return `${SETUP_PATH}?next=${encodeURIComponent(next)}`
}

/** Push toggle (r10 rule, same as Settings): ON only when the account saved push AND this browser holds a live subscription. */
export function pushToggleShowsOn(savedPushPref: boolean, liveSubscriptionOnThisDevice: boolean): boolean {
  return savedPushPref && liveSubscriptionOnThisDevice
}

// ── Change 2: Add to Home Screen card, iPhone Safari only ──
const NOT_SAFARI = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|FBAN|FBAV|FBIOS|Instagram|Line\/|Twitter|LinkedInApp|Snapchat|DuckDuckGo|YaBrowser/i

/** True for Safari on an iPhone or iPod touch. Not iPad, not Chrome/Firefox/Edge on iOS, not in-app browsers. */
export function isIphoneSafari(ua: string): boolean {
  if (!/iPhone|iPod/.test(ua)) return false
  if (NOT_SAFARI.test(ua)) return false
  return /Safari\//.test(ua) && /Version\//.test(ua)
}

export const IPHONE_A2HS_DISMISS_KEY = 'romrx_hq_winback_a2hs_iphone_dismissed'

/** Show only on iPhone Safari, when not opened from the Home Screen already, and not dismissed. */
export function shouldShowIphoneA2hsCard(ua: string, standalone: boolean, dismissed: boolean): boolean {
  return isIphoneSafari(ua) && !standalone && !dismissed
}

// ── Change 3: Start day 1 on the results screen ──
// The free assessment gives results only; the Protocol comes with Base. Only base_status 'active' opens the Protocol
// (same rule as ProtectedRoute). Everyone else goes into the existing Base checkout (the Unlock button's path).
export type StartDay1Target = 'today' | 'base_checkout'
export function startDay1Target(baseStatus: string | null | undefined): StartDay1Target {
  return baseStatus === 'active' ? 'today' : 'base_checkout'
}

// ── Change 4: welcome-back card at login ──
export const DAY_MS = 24 * 60 * 60 * 1000
export const RETEST_DAYS = 42 // every 6 weeks (My Body countdown, MyBody.tsx:188)
export const WELCOME_BACK_MIN_DAYS_AWAY = 7
export const welcomeBackDismissKey = (userId: string) => `romrx_hq_winback_welcome_dismissed_${userId}`

/** Last thing the client can see the user do: the latest of the assessment time and the protocol session days. */
export function lastActivityMs(assessedAt: string | null | undefined, sessionDates: readonly string[]): number | null {
  const times: number[] = []
  const a = assessedAt ? new Date(assessedAt).getTime() : NaN
  if (Number.isFinite(a)) times.push(a)
  for (const d of sessionDates) {
    // session dates are local YYYY-MM-DD days; count the end of that day
    const t = /^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T23:59:59`).getTime() : new Date(d).getTime()
    if (Number.isFinite(t)) times.push(t)
  }
  return times.length ? Math.max(...times) : null
}

export function shouldShowWelcomeBack(opts: { assessedAt: string | null | undefined; sessionDates: readonly string[]; nowMs: number; dismissed: boolean }): boolean {
  if (opts.dismissed) return false
  const last = lastActivityMs(opts.assessedAt, opts.sessionDates)
  if (last == null) return false
  return opts.nowMs - last >= WELCOME_BACK_MIN_DAYS_AWAY * DAY_MS
}

export function retestDueAt(assessedAt: string): number {
  return new Date(assessedAt).getTime() + RETEST_DAYS * DAY_MS
}

export type WelcomeNextStep =
  | { kind: 'retest'; path: '/onboarding/assessment' }
  | { kind: 'day1'; path: '/dashboard/my-protocol' }
  | { kind: 'today'; path: '/dashboard/my-protocol' }

/** Retest due (6 weeks) comes first; no session logged yet means day 1; otherwise today's session. */
export function welcomeNextStep(opts: { assessedAt: string; sessionCount: number; nowMs: number }): WelcomeNextStep {
  if (opts.nowMs >= retestDueAt(opts.assessedAt)) return { kind: 'retest', path: '/onboarding/assessment' }
  if (opts.sessionCount === 0) return { kind: 'day1', path: '/dashboard/my-protocol' }
  return { kind: 'today', path: '/dashboard/my-protocol' }
}

// ── Change 5: "What stopped you?" ──
export const WHAT_STOPPED_REASONS = ['opt1', 'opt2', 'opt3', 'opt4', 'other'] as const
export type WhatStoppedReason = typeof WHAT_STOPPED_REASONS[number]
export const WHAT_STOPPED_OTHER_MAX = 500
export const whatStoppedDoneKey = (userId: string) => `romrx_hq_winback_what_stopped_done_${userId}`

// Storage switch. No existing table fits (see the receipt): client_feedback is free text written only by the submit-feedback
// function, which also emails Jim on every row; assessment_feedback and session_feedback have fixed columns for other
// questions. So the default is 'none': the card works and thanks the user, and NOTHING is written.
// 'product_events' (needs Avery's OK) writes only the reason code through the existing track() call; the Other text is
// never sent there (track has a no free text rule).
export type WhatStoppedStore = 'none' | 'product_events'
export const WHAT_STOPPED_STORE: WhatStoppedStore = 'none'

export function normalizeOtherText(text: string): string {
  return text.normalize('NFC').trim().slice(0, WHAT_STOPPED_OTHER_MAX)
}

/** The product_events props for an answer: the reason code only. */
export function whatStoppedEventProps(reason: WhatStoppedReason): { reason: WhatStoppedReason; sport: 'base' } {
  return { reason, sport: 'base' }
}

/** Other needs some text before Send; a preset answer sends on the one tap. */
export function canSendWhatStopped(reason: WhatStoppedReason | null, otherText: string): boolean {
  if (!reason) return false
  if (reason !== 'other') return true
  return normalizeOtherText(otherText).length > 0
}

// ── Grant 4:23 PM ET (Kai plan v3 L35): on iPhone, Add to Home Screen comes first; push only once installed ──
/** Any iPhone or iPod touch, in any browser or in the installed web app (its UA has no "Safari/"). */
export function isIphone(ua: string): boolean {
  return /iPhone|iPod/.test(ua)
}

export type SetupMode = 'iphone_install' | 'iphone_installed' | 'default'
/** iPhone Safari, not installed: ask for Add to Home Screen first, no push ask (iPhone web push needs the installed app).
 *  iPhone opened from the Home Screen: push first, then time and calendar (Kai v3 L35). Android, desktop and other
 *  browsers: the current flow (time, push, calendar). Detected at runtime, never assumed. */
export function setupMode(ua: string, standalone: boolean): SetupMode {
  if (isIphone(ua) && standalone) return 'iphone_installed'
  if (isIphoneSafari(ua) && !standalone) return 'iphone_install'
  return 'default'
}

export const INSTALLED_PUSH_ASK_DISMISS_KEY = 'romrx_hq_winback_installed_push_ask_dismissed'
/** The push ask on the Home Screen app's start page (My Protocol): installed iPhone only, push not on yet, not dismissed.
 *  (iOS keeps the Home Screen app's storage apart from Safari's, so nothing can be carried over from the Safari step.) */
export function shouldShowInstalledPushAsk(mode: SetupMode, toggleOnAtLoad: boolean, dismissed: boolean): boolean {
  return mode === 'iphone_installed' && !toggleOnAtLoad && !dismissed
}
