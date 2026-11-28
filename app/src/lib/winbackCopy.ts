// Base win-back in-app changes (Grant, Nov 28 2026). Source plan: /workspace/research/winback/kai-base-winback-plan-v1.md
// (sha256 6b164846eaaa9a6cc1e3e35ba8911a1fb31b2930434ec41b317b44c9be45f481), section 2. Kai marks all of his copy DRAFT
// (plan L19: Stacy clears, Jim OKs first).
// Rules: Kai's words byte-exact; otherwise an EXISTING app string, verbatim; otherwise a marked copy-gap placeholder
// ({{COPY-GAP-WB-..}}) until approved text arrives. No new customer-facing words are invented here.
import { OPT_IN_COPY } from './reminderCopy'
import { PUSH_COPY } from './pushCopy'
import { ADD_TO_CALENDAR_COPY } from './addToCalendar'
import { A2HS_TIP_COPY, bodyForPlatform } from './addToHomeScreen'

/** Copy-gap placeholders. Every one is listed in the receipt with its spot; dist counts them. */
export const WB_COPY_GAPS = {
  setupTitle: '{{COPY-GAP-WB-01}}', // change 1: heading of the after-assessment screen
  welcomeTitle: '{{COPY-GAP-WB-02}}', // change 4: heading of the welcome-back card
  stoppedOpt1: '{{COPY-GAP-WB-03}}', // change 5: answer 1
  stoppedOpt2: '{{COPY-GAP-WB-04}}', // change 5: answer 2
  stoppedOpt3: '{{COPY-GAP-WB-05}}', // change 5: answer 3
  stoppedOpt4: '{{COPY-GAP-WB-06}}', // change 5: answer 4
} as const

export const WINBACK_COPY = {
  // ── Kai's words (plan section 2), byte-exact ──
  a2hsTitle: 'Add to Home Screen', // Kai L30
  startDay1: 'Start day 1', // Kai L31
  stoppedQuestion: 'What stopped you?', // Kai L33
  stoppedOther: 'Other', // Kai L33 ("with an Other box"); also the existing 'Other' option in Signup.tsx:20

  // ── Existing app strings, verbatim (source in the comment) ──
  timeLabel: OPT_IN_COPY.timeLabel, // 'Remind me at' (reminderCopy.ts, Stacy P1-01)
  timeHelper: OPT_IN_COPY.timeHelper, // 'Your time zone: ...' (reminderCopy.ts)
  pushTitle: PUSH_COPY.toggleTitle, // pushCopy.ts (Stacy 666e6603)
  pushHelp: PUSH_COPY.toggleHelp,
  calendarButton: ADD_TO_CALENDAR_COPY.button, // addToCalendar.ts (Stacy e9809b24)
  calendarHelp: ADD_TO_CALENDAR_COPY.help,
  calendarError: ADD_TO_CALENDAR_COPY.error,
  continue: 'Continue', // AssessmentPhases.tsx:149, TermsReacceptGate.tsx:105
  a2hsBody: A2HS_TIP_COPY ? bodyForPlatform(A2HS_TIP_COPY.body, 'ios') : '', // addToHomeScreen.ts (Stacy P1-13), iPhone part
  a2hsSteps: A2HS_TIP_COPY ? A2HS_TIP_COPY.iosSteps : '', // addToHomeScreen.ts (Stacy P1-13)
  notNow: 'Not now', // addToHomeScreen.ts dismiss, reminderCopy.ts secondary
  mobilityBand: 'Mobility band', // MyBody.tsx:213, ResultsPreview.tsx:227
  assessedOn: (date: string) => `Assessed ${date}`, // MyBody.tsx:201 PageHeader subtitle
  retestNowLine: 'Retest available now', // MyBody.tsx:365
  nextRetestLine: (date: string) => `Next retest: ${date}`, // MyBody.tsx:365
  retestNow: 'Retest now', // MyBody.tsx:379
  todaySession: "Start Today's Session →", // MyBody.tsx:353
  send: 'Send feedback', // FeedbackWidget.tsx (sessionFeedback.ts:27)
  skip: 'Skip', // resultsSurvey.ts P1_18B_WORDS.skip (Stacy Card 1); equality tested in winback.test.ts
  thanks: 'Thanks. Your answers help us decide what to work on.', // resultsSurvey.ts P1_18B_WORDS.thanks (Stacy Card 1 After)
  error: 'Something went wrong. Please try again.', // resultsSurvey.ts P1_18B_WORDS.error (existing generic line)

  // ── Copy gaps (placeholders) ──
  ...WB_COPY_GAPS,
} as const
