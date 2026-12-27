import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { WHAT_CHANGED_COPY, WHAT_CHANGED_ADDENDUM, showLowerNote, isCapCollision, compareAssessments, fullAssessmentsNewestFirst, SAME_BAND_PCT } from './whatChanged'
import { mobilityScoreForAssessment, mobilityRawScoreForAssessment, bodyScoreChange, type JointScoreRow } from './mobilityBands'
import { baseLumbarRemoved } from './lumbarFlag'

const src = (f: string) => readFileSync(join(process.cwd(), 'src', f), 'utf8')

describe('P1-11 what changed', () => {
  it('keeps full assessments only, newest first', () => {
    const rows = [
      { id: 'a', assessed_at: '2026-10-01T10:00:00Z' },
      { id: 'q', assessed_at: '2026-11-10T10:00:00Z', check_kind: 'quick' },
      { id: 'b', assessed_at: '2026-11-01T10:00:00Z', check_kind: 'full' },
    ]
    expect(fullAssessmentsNewestFirst(rows).map(r => r.id)).toEqual(['b', 'a'])
  })
  it('sorts joints into improved, same and lower', () => {
    const prev = { assessed_at: '2026-10-01T10:00:00Z', hip_er_l: 12, hip_er_r: 12, ankle_df_l: 10, ankle_df_r: 10, shoulder_er_l: 80, shoulder_er_r: 80 }
    const now = { assessed_at: '2026-11-01T10:00:00Z', hip_er_l: 22, hip_er_r: 22, ankle_df_l: 10, ankle_df_r: 10, shoulder_er_l: 60, shoulder_er_r: 60 }
    const c = compareAssessments(prev, now)
    expect(c.improved.map(j => j.key)).toContain('hip_er')
    expect(c.same.map(j => j.key)).toContain('ankle_df')
    expect(c.lower.map(j => j.key)).toContain('shoulder_er')
    for (const j of c.same) expect(Math.abs(j.delta)).toBeLessThan(SAME_BAND_PCT)
    // unmeasured joints are left out, never shown as zero
    expect([...c.improved, ...c.same, ...c.lower].some(j => j.key === 'lumbar_flex')).toBe(false)
  })
  it('Body score matches My Body exactly (latest with its joint_scores rows incl. lumbar, previous with none)', () => {
    const prev = { assessed_at: '2026-10-01T10:00:00Z', hip_er_l: 15, hip_er_r: 16, ankle_df_l: 8, ankle_df_r: 9, shoulder_er_l: 70, shoulder_er_r: 72, lumbar_flex: 40 }
    const latest = { assessed_at: '2026-11-01T10:00:00Z', hip_er_l: 30, hip_er_r: 31, ankle_df_l: 8, ankle_df_r: 8, shoulder_er_l: 90, shoulder_er_r: 92, lumbar_flex: 50 }
    // persisted rows that put hip_er in a worse band than the raw ratio would, so passing them changes the score
    const scores: JointScoreRow[] = [
      { joint_key: 'hip_er', score: 1, left_value: 30, right_value: 31 },
      { joint_key: 'lumbar_flex', score: 1, left_value: 50, right_value: null },
    ]
    const c = compareAssessments(prev, latest, null, scores)
    // Displayed Body score is the dial (latest + its joint_scores). Change comes from bodyScoreChange.
    expect(c.overall.now).toBe(mobilityScoreForAssessment(latest, scores))
    expect(c.overall.before).toBe(bodyScoreChange(prev, latest).before)
    expect(c.overall.delta).toBe(bodyScoreChange(prev, latest).delta)
    expect(c.overall.now).not.toBe(mobilityScoreForAssessment(latest)) // the rows matter, so the page must pass them
    if (baseLumbarRemoved()) expect([...c.improved, ...c.same, ...c.lower].some(j => j.key.startsWith('lumbar'))).toBe(false)
  })
  it('page passes the latest joint_scores rows, gated as useProfile does', () => {
    const page = src('pages/WhatChanged.tsx')
    expect(page).toContain(".select('joint_key, score, left_value, right_value, asymmetry_pct, asymmetry_flag')")
    expect(page).toContain('gateJointScores(latest,')
    expect(page).toContain('compareAssessments(gateAssessment(previous, hip), gateAssessment(latest, hip), null, latestScores)')
  })
  it('Stacy words', () => {
    const c = WHAT_CHANGED_COPY!
    expect(c.overallLine(70, 75)).toBe('Body score: 75, up 5 from 70.')
    expect(c.overallLine(75, 70)).toBe('Body score: 70, down 5 from 75.')
    expect(c.overallLine(70, 70)).toBe('Body score: 70, the same as last time.')
    // Uncapped: dials move by the same amount as bodyScoreChange, so "from X" stays.
    expect(c.overallLine(70, 75, 5, 70)).toBe('Body score: 75, up 5 from 70.')
    expect(c.overallLine(75, 70, -5, 75)).toBe('Body score: 70, down 5 from 75.')
    expect(c.jointLine('Hip ER', 80.4, 91.6)).toBe('Hip ER: 80% to 92% of your Base target')
  })
  it('retest hand-off wiring', () => {
    expect(src('pages/ResultsPreview.tsx')).toContain('WHAT_CHANGED_COPY && justAssessed ? WHAT_CHANGED_PATH : TODAY_PATH')
    expect(src('pages/Assessment.tsx')).toContain("sessionStorage.setItem(JUST_ASSESSED_KEY, '1')")
  })
  it('lowerNote (2157 addendum) shows under the Body score only when it went down', () => {
    expect(WHAT_CHANGED_ADDENDUM.lowerNote).toBe('Readings can change from day to day.')
    expect(showLowerNote(75, 70)).toBe(true)
    expect(showLowerNote(70, 75)).toBe(false)
    expect(showLowerNote(70.2, 69.9)).toBe(false) // both round to 70: overallLine says "the same"
    const page = src('pages/WhatChanged.tsx')
    expect(page.indexOf('copy.overallLine(')).toBeLessThan(page.indexOf('WHAT_CHANGED_ADDENDUM.lowerNote'))
    expect(page).toContain('copy.overallLine(cmp.overall.before, cmp.overall.now, cmp.overall.delta, cmp.overall.previousDial)')
    expect(page).toContain('showLowerNote(cmp.overall.before, cmp.overall.now, cmp.overall.delta)')
  })
  it('ebfe4f3d-like cap collision: dial stays 89, line shows up 4, not "the same as last time"', () => {
    // Mirror of MyBody.fg08.test.tsx (SCORE-DIAG / score-cap check): Nov 10 raw 89 / dial 89, Nov 17 raw 93 / dial 89.
    function mk(id: string, assessed_at: string, created_at: string, f: number) {
      const v = (t: number) => Math.round(t * f * 10) / 10
      return {
        id, user_id: 'u1', assessed_at, created_at,
        hip_er_l: v(23), hip_er_r: v(23), hip_ir_l: v(24), hip_ir_r: v(24), hip_abd_l: v(40), hip_abd_r: v(40),
        hip_flex_l: v(120), hip_flex_r: v(120), shoulder_er_l: v(85), shoulder_er_r: v(85),
        shoulder_flex_l: v(141), shoulder_flex_r: v(141), ankle_df_l: v(6.1), ankle_df_r: v(6.1),
        lumbar_flex: null, lumbar_ext: null, cervical_rot_l: null, cervical_rot_r: null,
        cervical_lat_l: v(37), cervical_lat_r: v(37), cervical_flex: v(39), cervical_ext: v(48),
        thoracic_rot: null, thoracic_rot_l: null, thoracic_rot_r: null,
        rom_total: null, rom_percentile: null, worst_joints: null, red_flag_triggered: false, red_flag_reasons: null,
      }
    }
    function ebfe(id: string, at: string, ankle: number) {
      return { ...mk(id, at, '2026-11-24T21:12:24.540Z', 1), hip_flex_l: 60, hip_flex_r: 60, shoulder_er_l: 70, shoulder_er_r: 70, ankle_df_l: ankle, ankle_df_r: ankle }
    }
    const e10 = ebfe('b0d68db1', '2026-11-10T15:00:00Z', 3.8)
    const e17 = ebfe('a9b06108', '2026-11-17T15:00:00Z', 6.1)
    expect(mobilityRawScoreForAssessment(e10)).toBe(89)
    expect(mobilityRawScoreForAssessment(e17)).toBe(93)
    expect(mobilityScoreForAssessment(e10)).toBe(89)
    expect(mobilityScoreForAssessment(e17, null)).toBe(89)
    const change = bodyScoreChange(e10, e17)
    expect(change).toEqual({ before: 89, now: 93, delta: 4 })
    const c = compareAssessments(e10, e17)
    expect(c.overall).toEqual({ before: 89, now: 89, delta: 4, previousDial: 89 })
    expect(isCapCollision(c.overall.previousDial!, c.overall.now!, c.overall.delta!)).toBe(true)
    const copy = WHAT_CHANGED_COPY!
    const line = copy.overallLine(c.overall.before!, c.overall.now!, c.overall.delta!, c.overall.previousDial!)
    expect(line).toBe('Body score: 89, up 4 since last time.')
    expect(line).not.toContain('the same as last time')
    expect(line).not.toContain('from ')
    expect(showLowerNote(c.overall.before!, c.overall.now!, c.overall.delta!)).toBe(false)
    // True-zero: same raw scores still use the existing "same" sentence. No new first-assessment copy (the page still redirects when there are fewer than two full assessments).
    const zero = compareAssessments(e10, e10)
    expect(zero.overall.delta).toBe(0)
    expect(isCapCollision(zero.overall.previousDial!, zero.overall.now!, zero.overall.delta!)).toBe(false)
    expect(copy.overallLine(zero.overall.before!, zero.overall.now!, zero.overall.delta!, zero.overall.previousDial!)).toBe('Body score: 89, the same as last time.')
    expect(showLowerNote(zero.overall.before!, zero.overall.now!, zero.overall.delta!)).toBe(false)
    // Down inside the same cap: drop "from X", use "since last time"; lowerNote on.
    const down = compareAssessments(e17, e10)
    expect(down.overall).toEqual({ before: 93, now: 89, delta: -4, previousDial: 89 })
    expect(isCapCollision(down.overall.previousDial!, down.overall.now!, down.overall.delta!)).toBe(true)
    expect(copy.overallLine(down.overall.before!, down.overall.now!, down.overall.delta!, down.overall.previousDial!)).toBe('Body score: 89, down 4 since last time.')
    expect(showLowerNote(down.overall.before!, down.overall.now!, down.overall.delta!)).toBe(true)
  })
  it('compareAssessments uses bodyScoreChange, not a second scoring formula', () => {
    const lib = src('lib/whatChanged.ts')
    expect(lib).toContain('bodyScoreChange')
    expect(lib).toContain("from './mobilityBands'")
    expect(lib).not.toContain("from './jointHistory'")
    expect(lib).toContain('const change = bodyScoreChange(previous, latest)')
    expect(lib).toContain('now: mobilityScoreForAssessment(latest, latestScores)')
    expect(lib).toContain('delta: change.delta')
    expect(lib).toContain('previousDial: mobilityScoreForAssessment(previous, prevScores)')
    expect(lib).toContain('export function isCapCollision')
    expect(lib).not.toContain('mobilityRawScoreForAssessment')
  })
  it('keeps unmeasured assessments null instead of showing a score or a change', () => {
    const measured = { assessed_at: '2026-11-01T10:00:00Z', hip_er_l: 15, hip_er_r: 16 }
    const empty = { assessed_at: '2026-11-10T10:00:00Z' }
    expect(compareAssessments(empty, measured).overall).toEqual({
      before: null, now: mobilityScoreForAssessment(measured), delta: null, previousDial: null,
    })
    expect(compareAssessments(measured, empty).overall).toEqual({
      before: mobilityRawScoreForAssessment(measured), now: null, delta: null, previousDial: mobilityScoreForAssessment(measured),
    })
    expect(compareAssessments(empty, empty).overall).toEqual({ before: null, now: null, delta: null, previousDial: null })
    expect(bodyScoreChange(empty, measured)).toEqual({ before: null, now: mobilityRawScoreForAssessment(measured), delta: null })
    const page = src('pages/WhatChanged.tsx')
    expect(page.split('cmp.overall.before != null && cmp.overall.now != null && cmp.overall.delta != null && cmp.overall.previousDial != null').length - 1).toBe(2)
  })
})
