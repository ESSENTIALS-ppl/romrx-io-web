// Win-back (Grant Nov 28 2026, Kai plan section 2): pure logic for the five in-app changes, plus copy rules.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  isIphoneSafari, shouldShowIphoneA2hsCard, pushToggleShowsOn, hasBaseAccess, shouldShowStartDay1, setupNextTarget, setupPathFor,
  shouldShowWelcomeBack, welcomeNextStep, lastActivityMs, retestDueAt, RETEST_DAYS, DAY_MS,
  setupMode, isIphone, shouldShowInstalledPushAsk,
  canSendWhatStopped, normalizeOtherText, whatStoppedEventProps, WHAT_STOPPED_STORE, WHAT_STOPPED_OTHER_MAX,
} from './winback'
import { WINBACK_COPY } from './winbackCopy'
import { P1_18B_WORDS } from './resultsSurvey'
import { A2HS_TIP_COPY } from './addToHomeScreen'

const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.6478.54 Mobile/15E148 Safari/604.1',
  iphoneFirefox: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/127.0 Mobile/15E148 Safari/605.1.15',
  iphoneEdge: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 EdgiOS/125.0 Mobile/15E148 Safari/605.1.15',
  iphoneFacebook: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/470.0]',
  iphoneInstagram: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0',
  iphoneGoogleApp: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/320.0 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
  ipadDesktopMode: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  desktopChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
}

describe('change 2: Add to Home Screen card is iPhone Safari only', () => {
  it('detects iPhone Safari and nothing else', () => {
    expect(isIphoneSafari(UA.iphoneSafari)).toBe(true)
    for (const k of ['iphoneChrome', 'iphoneFirefox', 'iphoneEdge', 'iphoneFacebook', 'iphoneInstagram', 'iphoneGoogleApp', 'ipad', 'ipadDesktopMode', 'android', 'desktopChrome'] as const) {
      expect(isIphoneSafari(UA[k]), k).toBe(false)
    }
  })
  it('hides when already installed (standalone) or dismissed', () => {
    expect(shouldShowIphoneA2hsCard(UA.iphoneSafari, false, false)).toBe(true)
    expect(shouldShowIphoneA2hsCard(UA.iphoneSafari, true, false)).toBe(false)
    expect(shouldShowIphoneA2hsCard(UA.iphoneSafari, false, true)).toBe(false)
    expect(shouldShowIphoneA2hsCard(UA.android, false, false)).toBe(false)
    expect(shouldShowIphoneA2hsCard(UA.desktopChrome, false, false)).toBe(false)
  })
})

describe('change 1/2 (Grant 4:23 PM, Kai v3 L35): iPhone asks for Add to Home Screen first, push only once installed', () => {
  const UA_IPHONE_INSTALLED = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148'
  it('iPhone Safari not installed -> iphone_install', () => {
    expect(setupMode(UA.iphoneSafari, false)).toBe('iphone_install')
  })
  it('iPhone opened from the Home Screen -> iphone_installed (its UA has no Safari/)', () => {
    expect(isIphone(UA_IPHONE_INSTALLED)).toBe(true)
    expect(isIphoneSafari(UA_IPHONE_INSTALLED)).toBe(false)
    expect(setupMode(UA_IPHONE_INSTALLED, true)).toBe('iphone_installed')
    expect(setupMode(UA.iphoneSafari, true)).toBe('iphone_installed')
  })
  it('Android, desktop, iPad and other iPhone browsers -> default (current flow)', () => {
    for (const k of ['android', 'desktopChrome', 'ipad', 'ipadDesktopMode', 'iphoneChrome', 'iphoneFacebook'] as const) expect(setupMode(UA[k], false), k).toBe('default')
    expect(setupMode(UA.android, true)).toBe('default')
    expect(setupMode(UA.desktopChrome, true)).toBe('default')
  })
  it('installed push ask: installed iPhone only, push not on, not dismissed', () => {
    expect(shouldShowInstalledPushAsk('iphone_installed', false, false)).toBe(true)
    expect(shouldShowInstalledPushAsk('iphone_installed', true, false)).toBe(false)
    expect(shouldShowInstalledPushAsk('iphone_installed', false, true)).toBe(false)
    expect(shouldShowInstalledPushAsk('iphone_install', false, false)).toBe(false)
    expect(shouldShowInstalledPushAsk('default', false, false)).toBe(false)
  })
})

describe('change 1: push toggle states and the screen target', () => {
  it('shows ON only with saved push AND a live subscription on this device', () => {
    expect(pushToggleShowsOn(false, false)).toBe(false)
    expect(pushToggleShowsOn(true, false)).toBe(false)
    expect(pushToggleShowsOn(false, true)).toBe(false)
    expect(pushToggleShowsOn(true, true)).toBe(true)
  })
  it('Continue goes only to an allowed in-app path', () => {
    expect(setupNextTarget('?next=%2Fdashboard%2Fwhat-changed')).toBe('/dashboard/what-changed')
    expect(setupNextTarget('?next=%2Fdashboard%2Fmy-protocol')).toBe('/dashboard/my-protocol')
    expect(setupNextTarget('?next=https%3A%2F%2Fevil.example')).toBe('/dashboard/my-protocol')
    expect(setupNextTarget('?next=%2Fdashboard%2Fsettings')).toBe('/dashboard/my-protocol')
    expect(setupNextTarget('')).toBe('/dashboard/my-protocol')
    expect(setupPathFor('/dashboard/what-changed')).toBe('/onboarding/next-steps?next=%2Fdashboard%2Fwhat-changed')
  })
})

describe('change 3: Start day 1 gating (Grant 4:34 PM ET)', () => {
  it('Start day 1 is only for users who already have Base (existing entitlement: base_status === active)', () => {
    expect(hasBaseAccess('active')).toBe(true)
    expect(shouldShowStartDay1('active')).toBe(true)
    for (const s of ['inactive', 'none', 'past_due', 'canceled', 'trialing', '', null, undefined]) {
      expect(hasBaseAccess(s as string | null | undefined)).toBe(false)
      expect(shouldShowStartDay1(s as string | null | undefined)).toBe(false)
    }
  })
})

describe('change 4: welcome-back card', () => {
  const now = new Date('2026-11-28T12:00:00').getTime()
  const daysAgo = (n: number) => new Date(now - n * DAY_MS).toISOString()
  it('retests stay every 6 weeks', () => {
    expect(RETEST_DAYS).toBe(42)
    expect(retestDueAt('2026-10-01T12:00:00.000Z') - new Date('2026-10-01T12:00:00.000Z').getTime()).toBe(42 * DAY_MS)
  })
  it('shows after 7+ days away, not before, never when dismissed or with no data', () => {
    expect(shouldShowWelcomeBack({ assessedAt: daysAgo(10), sessionDates: [], nowMs: now, dismissed: false })).toBe(true)
    expect(shouldShowWelcomeBack({ assessedAt: daysAgo(7), sessionDates: [], nowMs: now, dismissed: false })).toBe(true)
    expect(shouldShowWelcomeBack({ assessedAt: daysAgo(3), sessionDates: [], nowMs: now, dismissed: false })).toBe(false)
    expect(shouldShowWelcomeBack({ assessedAt: daysAgo(30), sessionDates: ['2026-11-26'], nowMs: now, dismissed: false })).toBe(false)
    expect(shouldShowWelcomeBack({ assessedAt: daysAgo(30), sessionDates: ['2026-11-01'], nowMs: now, dismissed: false })).toBe(true)
    expect(shouldShowWelcomeBack({ assessedAt: daysAgo(30), sessionDates: [], nowMs: now, dismissed: true })).toBe(false)
    expect(shouldShowWelcomeBack({ assessedAt: null, sessionDates: [], nowMs: now, dismissed: false })).toBe(false)
  })
  it('last activity is the latest of the assessment and session days', () => {
    expect(lastActivityMs(daysAgo(30), ['2026-11-20', '2026-11-10'])).toBe(new Date('2026-11-20T23:59:59').getTime())
    expect(lastActivityMs(null, [])).toBeNull()
  })
  it('next step: retest when due, else day 1 with no sessions, else today', () => {
    expect(welcomeNextStep({ assessedAt: daysAgo(43), sessionCount: 5, nowMs: now })).toEqual({ kind: 'retest', path: '/onboarding/assessment' })
    expect(welcomeNextStep({ assessedAt: daysAgo(42), sessionCount: 0, nowMs: now }).kind).toBe('retest')
    expect(welcomeNextStep({ assessedAt: daysAgo(20), sessionCount: 0, nowMs: now })).toEqual({ kind: 'day1', path: '/dashboard/my-protocol' })
    expect(welcomeNextStep({ assessedAt: daysAgo(20), sessionCount: 3, nowMs: now })).toEqual({ kind: 'today', path: '/dashboard/my-protocol' })
  })
})

describe('change 5: What stopped you?', () => {
  it('stores nothing by default (flag off in this build)', () => {
    expect(WHAT_STOPPED_STORE).toBe('none')
  })
  it('a preset answer sends on one tap; Other needs text', () => {
    expect(canSendWhatStopped('opt1', '')).toBe(true)
    expect(canSendWhatStopped('other', '   ')).toBe(false)
    expect(canSendWhatStopped('other', 'x')).toBe(true)
    expect(canSendWhatStopped(null, 'x')).toBe(false)
  })
  it('Other text is trimmed and capped; event props carry the reason code only', () => {
    expect(normalizeOtherText('  hi  ')).toBe('hi')
    expect(normalizeOtherText('a'.repeat(900)).length).toBe(WHAT_STOPPED_OTHER_MAX)
    expect(whatStoppedEventProps('other')).toEqual({ reason: 'other', sport: 'base' })
  })
})

describe('copy rules', () => {
  // Kai's plan v3 section 2 lines 35-38, byte-exact (v3 sha256 2384ac65...).
  const KAI_L30 = '1. After the assessment, one screen. On iPhone, lead with Add to Home Screen, then ask for push.'
  const KAI_L31 = '2. Results screen: one "Start day 1" button. Owner: Jules.'
  const KAI_L33 = '4. One tap "What stopped you?" question, with an Other box.'
  it("Kai's strings are byte-exact substrings of his plan lines", () => {
    expect(KAI_L30).toContain(`lead with ${WINBACK_COPY.a2hsTitle}, then`)
    expect(KAI_L31).toContain(`"${WINBACK_COPY.startDay1}"`)
    expect(KAI_L33).toContain(`"${WINBACK_COPY.stoppedQuestion}"`)
    expect(KAI_L33).toContain(`an ${WINBACK_COPY.stoppedOther} box`)
  })
  it('reused strings are the existing app strings, verbatim', () => {
    expect(WINBACK_COPY.skip).toBe(P1_18B_WORDS.skip)
    expect(WINBACK_COPY.thanks).toBe(P1_18B_WORDS.thanks)
    expect(WINBACK_COPY.error).toBe(P1_18B_WORDS.error)
    expect(WINBACK_COPY.notNow).toBe(A2HS_TIP_COPY!.dismiss)
    expect(WINBACK_COPY.a2hsBody).toBe("Tap the icon to open ROMRx right to today's session.")
    expect(WINBACK_COPY.a2hsSteps).toBe(A2HS_TIP_COPY!.iosSteps)
    const src = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8')
    expect(src('pages/MyBody.tsx')).toContain("Start Today's Session →")
    expect(src('pages/MyBody.tsx')).toContain("'Retest available now'")
    expect(src('pages/MyBody.tsx')).toContain('`Next retest: ${retestDateStr}`')
    expect(src('pages/MyBody.tsx')).toContain("'Retest now'")
    expect(src('pages/AssessmentPhases.tsx')).toContain('Continue <ChevronRight')
    expect(src('components/FeedbackWidget.tsx') + src('lib/sessionFeedback.ts')).toContain("'Send feedback'")
  })
  it('Grant 4:34 PM ET strings are byte-exact, and no copy-gap marker remains', () => {
    expect(WINBACK_COPY.setupTitle).toBe("Your results are in. Here's your next step.")
    expect(WINBACK_COPY.welcomeTitle).toBe("Welcome back. Let's pick up where you left off.")
    expect(WINBACK_COPY.stoppedOpt1).toBe('No time')
    expect(WINBACK_COPY.stoppedOpt2).toBe('Not sure what to do next')
    expect(WINBACK_COPY.stoppedOpt3).toBe('Forgot about it')
    expect(WINBACK_COPY.stoppedOpt4).toBe('Something else')
    expect(WINBACK_COPY.a2hsWhy).toBe('On iPhone, reminders only work after you add ROMRx to your Home Screen.')
    const files = ['lib/winbackCopy.ts', 'lib/winback.ts', 'lib/winback.test.ts', 'hooks/useWinbackPush.ts', 'components/WinbackPushToggle.tsx', 'components/InstalledPushAsk.tsx', 'components/IphoneA2hsCard.tsx', 'components/WelcomeBackCard.tsx', 'components/WelcomeBackCard.test.tsx', 'components/WhatStoppedCard.tsx', 'pages/AfterAssessmentSetup.tsx', 'pages/AfterAssessmentSetup.test.tsx', 'pages/ResultsPreview.tsx', 'pages/ResultsPreview.startDay1.test.tsx']
    for (const f of files) {
      const src = readFileSync(join(__dirname, '..', f), 'utf8')
      expect(src, f).not.toContain('COPY' + '-' + 'GAP')
      expect(src, f).not.toMatch(/\{\{P1/)
    }
  })
  it('no coach, no aging language, no sport packs, no rep or retest changes in the new files', () => {
    const files = ['lib/winbackCopy.ts', 'lib/winback.ts', 'hooks/useWinbackPush.ts', 'components/WinbackPushToggle.tsx', 'components/InstalledPushAsk.tsx', 'components/IphoneA2hsCard.tsx', 'components/WelcomeBackCard.tsx', 'components/WhatStoppedCard.tsx', 'pages/AfterAssessmentSetup.tsx']
    const words = JSON.stringify(Object.values(WINBACK_COPY).map(v => (typeof v === 'function' ? v('X') : v)))
    expect(words).not.toMatch(/coach|aging|ageing|older|elderly|anti-age|senior|BJJ|bodybuilding|sport pack|3x10|reps/i)
    for (const f of files) {
      const src = readFileSync(join(__dirname, '..', f), 'utf8')
      expect(src, f).not.toMatch(/coach|aging|ageing|elderly|bjj|bodybuilding/i)
      expect(src, f).not.toMatch(/Notification\.requestPermission\(/)
    }
  })
})
