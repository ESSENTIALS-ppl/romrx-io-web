// P1-11 (Base engagement): "What changed" screen after every retest, active users included.
// Compares the latest full assessment with the one before it using the same Base formulas as My Body
// (jointDisplayRowsForAssessment, mobilityScoreForAssessment for the displayed Body score, bodyScoreChange for the change),
// after the hip flexion gate.
// Words: Stacy's STACY-P1-JULES-SLOTS-WORDS-20261115-2138.md, byte-exact (Jim yes pending). lowerNote comes from her
// addendum STACY-P1-JULES-SLOTS-WORDS-ADDENDUM-20261115-2157.md (byte-exact), shown under the Body score when it went down.
// Displayed Body score is the dial: mobilityScoreForAssessment(latest, latest joint_scores). The up/down/same amount is
// bodyScoreChange(previous, latest), the same unclamped /100 change as the My Body "vs <date>" chip and ROMBot v108, so a
// gain inside a band is not shown as "the same as last time." When the two capped dials do not move by that unclamped
// amount (cap collision), the line is "up|down N since last time" and drops "from X." Otherwise "from" is
// bodyScoreChange().before (the previous raw score), and true-zero stays "the same as last time."
// The page passes the same inputs (latest joint_scores gated with gateJointScores, as useProfile does), and joint % use the
// same rows as the bars.
import { jointDisplayRowsForAssessment, mobilityScoreForAssessment, bodyScoreChange, type JointScoreRow } from './mobilityBands'
import { baseLumbarRemoved, isLumbarKey } from './lumbarFlag'

export type WhatChangedCopy = {
  title: string
  overallLine: (before: number, now: number, delta?: number, previousDial?: number) => string
  improvedHeading: string
  sameHeading: string
  lowerHeading: string
  jointLine: (label: string, before: number, now: number) => string
  cta: string
}
export const WHAT_CHANGED_COPY: WhatChangedCopy | null = {
  title: 'What changed since your last assessment',
  overallLine: (before, now, delta, previousDial) => {
    const b = Math.round(before), n = Math.round(now)
    const d = delta != null ? Math.round(delta) : (n - b)
    if (d === 0) return `Body score: ${n}, the same as last time.`
    if (previousDial != null && isCapCollision(previousDial, n, d)) {
      return d > 0 ? `Body score: ${n}, up ${d} since last time.` : `Body score: ${n}, down ${-d} since last time.`
    }
    return d > 0 ? `Body score: ${n}, up ${d} from ${b}.` : `Body score: ${n}, down ${-d} from ${b}.`
  },
  improvedHeading: 'Up since last time',
  sameHeading: 'About the same',
  lowerHeading: 'Down since last time',
  jointLine: (label, before, now) => `${label}: ${Math.round(before)}% to ${Math.round(now)}% of your Base target`,
  cta: 'Go to today\'s session',
}
/** lowerNote slot (Stacy 2157 addendum): under the Body score line, only when the score went down. */
export const WHAT_CHANGED_ADDENDUM = { lowerNote: 'Readings can change from day to day.' } as const

/** Same rounding as Stacy's overallLine: the note shows only when that line says "down". */
export function showLowerNote(before: number, now: number, delta?: number): boolean {
  const d = delta != null ? Math.round(delta) : (Math.round(now) - Math.round(before))
  return d < 0
}

/** True when the unclamped bodyScoreChange delta is non-zero but the two capped dials do not move by that amount. */
export function isCapCollision(previousDial: number, nowDial: number, delta: number): boolean {
  const d = Math.round(delta)
  if (d === 0) return false
  return Math.round(nowDial) - Math.round(previousDial) !== d
}
export const WHAT_CHANGED_PATH = '/dashboard/what-changed'
/** sessionStorage flag set by Assessment when it hands off to the results page; read once and cleared there. */
export const JUST_ASSESSED_KEY = 'romrx.hq.just_assessed'

export function takeJustAssessed(): boolean {
  try {
    const v = sessionStorage.getItem(JUST_ASSESSED_KEY) === '1'
    sessionStorage.removeItem(JUST_ASSESSED_KEY)
    return v
  } catch {
    return false
  }
}

/** A change smaller than this many percentage points counts as the same (measurement noise). */
export const SAME_BAND_PCT = 2

export type JointChange = { key: string; label: string; before: number; now: number; delta: number }
export type Comparison = {
  overall: { before: number | null; now: number | null; delta: number | null; previousDial: number | null }
  improved: JointChange[]
  same: JointChange[]
  lower: JointChange[]
}

type Row = Record<string, unknown>

/** Full assessments only (quick checks from P1-06 carry check_kind 'quick'), newest first. */
export function fullAssessmentsNewestFirst<T extends Row>(rows: readonly T[]): T[] {
  return rows
    .filter(r => (r.check_kind ?? 'full') !== 'quick')
    .slice()
    .sort((a, b) => Date.parse(String(b.assessed_at)) - Date.parse(String(a.assessed_at)))
}

/** prevScores stays null to match My Body's previous joint rows; latestScores = the latest assessment's gated joint_scores rows.
 *  overall.now is the capped dial; overall.previousDial is the previous capped dial (for cap-collision wording);
 *  overall.before and overall.delta come from bodyScoreChange (unclamped). */
export function compareAssessments(previous: object, latest: object, prevScores?: JointScoreRow[] | null, latestScores?: JointScoreRow[] | null): Comparison {
  const before = new Map(jointDisplayRowsForAssessment(previous, prevScores).map(r => [r.key, r]))
  const change = bodyScoreChange(previous, latest)
  const out: Comparison = {
    overall: {
      before: change.before,
      now: mobilityScoreForAssessment(latest, latestScores),
      delta: change.delta,
      previousDial: mobilityScoreForAssessment(previous, prevScores),
    },
    improved: [], same: [], lower: [],
  }
  // Same joint list as My Body's Joint Breakdown: lumbar bars hidden while the low-back flag is on (MyBody.tsx hideLumbar).
  // The Body score above gets every joint_scores row, lumbar included, exactly as My Body passes them.
  const hideLumbar = baseLumbarRemoved()
  for (const r of jointDisplayRowsForAssessment(latest, latestScores)) {
    if (hideLumbar && isLumbarKey(r.key)) continue
    const b = before.get(r.key)
    if (r.pct == null || b?.pct == null) continue
    const c: JointChange = { key: r.key, label: r.label, before: b.pct, now: r.pct, delta: r.pct - b.pct }
    if (c.delta >= SAME_BAND_PCT) out.improved.push(c)
    else if (c.delta <= -SAME_BAND_PCT) out.lower.push(c)
    else out.same.push(c)
  }
  out.improved.sort((a, b) => b.delta - a.delta)
  out.lower.sort((a, b) => a.delta - b.delta)
  return out
}
