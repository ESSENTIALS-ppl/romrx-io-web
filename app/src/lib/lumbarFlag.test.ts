/**
 * Base low-back removal flag (VITE_BASE_LUMBAR_REMOVED). ON by default (Jim, Oct 5 10:59 PM, ledger L312);
 * "0" is the kill switch. ON: no lumbar step, nothing saved for it (never 0), the /100 and bands are over
 * the measured joints only, My Body shows "Low back: not measured" and drops unmeasured lumbar radar axes.
 * Stored lumbar values are kept and scored as before.
 */
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const SRC = resolve(__dirname, '..')
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules() })

const OTHER = {
  hip_er_l: 40, hip_er_r: 38, hip_ir_l: 35, hip_ir_r: 30, shoulder_er_l: 90, shoulder_er_r: 85,
  shoulder_flex_l: 170, shoulder_flex_r: 165, cervical_lat_l: 40, cervical_lat_r: 42,
  cervical_flex: 50, cervical_ext: 60, hip_abd_l: 40, hip_abd_r: 38, ankle_df_l: 10, ankle_df_r: 11,
}

describe('flag value', () => {
  it('ON when the env var is unset (default): lumbar step gone, 9 steps, no lumbar field anywhere', async () => {
    vi.stubEnv('VITE_BASE_LUMBAR_REMOVED', '')
    const { baseLumbarRemoved } = await import('./lumbarFlag')
    const { STEPS } = await import('../pages/assessmentSteps')
    expect(baseLumbarRemoved()).toBe(true)
    expect(STEPS.some(s => s.id === 'lumbar')).toBe(false)
    expect(STEPS.flatMap(s => s.fields.map(f => f.key)).filter(k => k.startsWith('lumbar'))).toEqual([])
    expect(STEPS.length).toBe(9)
  })
  it('ON for "1" too', async () => {
    vi.stubEnv('VITE_BASE_LUMBAR_REMOVED', '1')
    const { baseLumbarRemoved } = await import('./lumbarFlag')
    expect(baseLumbarRemoved()).toBe(true)
  })
  it('no kill switch (Jim Oct 21 2026 7:03 PM ET): "0" no longer brings the lumbar step back', async () => {
    vi.stubEnv('VITE_BASE_LUMBAR_REMOVED', '0')
    const { baseLumbarRemoved } = await import('./lumbarFlag')
    const { STEPS } = await import('../pages/assessmentSteps')
    const { STEPS_PART2 } = await import('../pages/assessmentSteps2')
    expect(baseLumbarRemoved()).toBe(true)
    expect(STEPS.some(s => s.id === 'lumbar')).toBe(false)
    expect(STEPS_PART2.some(s => s.id === 'lumbar')).toBe(false)
  })
  it('netlify.toml does not override it', () => {
    const toml = readFileSync(resolve(SRC, '..', '..', 'netlify.toml'), 'utf8')
    expect(toml).not.toMatch(/VITE_BASE_LUMBAR_REMOVED/)
  })
})


describe('scoring with no lumbar (null, never 0)', () => {
  it('the /100, overall band and problem areas equal an assessment that never had lumbar', async () => {
    const m = await import('./mobilityBands')
    const withNulls = { ...OTHER, lumbar_flex: null, lumbar_ext: null }
    expect(m.mobilityScoreForAssessment(withNulls)).toBe(m.mobilityScoreForAssessment(OTHER))
    expect(m.overallBandForAssessment(withNulls)).toBe(m.overallBandForAssessment(OTHER))
    expect(m.scoredJointKeysWorstFirst(withNulls)).toEqual(m.scoredJointKeysWorstFirst(OTHER))
    expect(m.scoredJointKeysWorstFirst(withNulls).some(k => k.startsWith('lumbar'))).toBe(false)
    // Lumbar is out of the /100 and overall band (Grant Oct 21 2026 7:20 PM): even a saved 0 does not change them
    expect(m.mobilityScoreForAssessment({ ...OTHER, lumbar_flex: 0, lumbar_ext: 0 })).toBe(m.mobilityScoreForAssessment(OTHER))
    expect(m.overallBandForAssessment({ ...OTHER, lumbar_flex: 0, lumbar_ext: 0 })).toBe(m.overallBandForAssessment(OTHER))
  })
  it('unmeasured lumbar rows carry pct null and no band (mobilityBands no longer fakes 0)', async () => {
    const m = await import('./mobilityBands')
    const rows = m.jointDisplayRowsForAssessment(OTHER)
    for (const k of ['lumbar_flex', 'lumbar_ext']) {
      const r = rows.find(x => x.key === k)!
      expect(r.pct).toBeNull(); expect(r.band).toBeNull(); expect(r.midline).toBeNull()
    }
    const radar = m.radarSideRowsForAssessment(OTHER).filter(r => r.key.startsWith('lumbar'))
    for (const r of radar) { expect(r.measured).toBe(false); expect(r.leftPct).toBeNull() }
  })
  it('old user with stored lumbar keeps it: same rows, % and score as before', async () => {
    const m = await import('./mobilityBands')
    const old = { ...OTHER, lumbar_flex: 65, lumbar_ext: 28 }
    const rows = m.jointDisplayRowsForAssessment(old)
    expect(rows.find(r => r.key === 'lumbar_flex')!.pct).toBe(100)
    expect(rows.find(r => r.key === 'lumbar_ext')!.pct).toBe(100)
    const { lumbarNotMeasured } = await import('./lumbarFlag')
    expect(lumbarNotMeasured(old)).toBe(false)
    expect(lumbarNotMeasured(OTHER)).toBe(true)
    expect(lumbarNotMeasured({ ...OTHER, lumbar_flex: 0 })).toBe(false)   // a real stored 0 is a value
  })
})

describe('My Body wiring', () => {
  const page = readFileSync(join(SRC, 'pages', 'MyBody.tsx'), 'utf8')
  it('bar never prints a fake 0 for null pct or a skipped joint', () => {
    expect(page).toMatch(/const pct = row\.pct\n/)
    expect(page).not.toMatch(/const pct = row\.pct \?\? 0/)
    expect(page).not.toMatch(/formatMeasure\((left|right) \?\? 0\)/)
    expect(page).toContain('{NOT_MEASURED}')
  })
  it('lumbar rows replaced by "Low back: not measured" for ALL users; lumbar radar axes dropped (Grant Oct 21 2026 7:10 PM)', async () => {
    expect(page).toMatch(/const hideLumbar = lumbarOff\n/)
    expect(page).toMatch(/!\(lumbarOff && isLumbarKey\(r\.key\)\)\)/)
    expect(page).toMatch(/\{LOW_BACK_NOT_MEASURED\}/)
    const { LOW_BACK_NOT_MEASURED } = await import('./lumbarFlag')
    expect(LOW_BACK_NOT_MEASURED).toBe('Low back: not measured')
  })
})

describe('after 20261021223000_lumbar_null_saved (Jim Oct 21 2026 7:24 PM): no lumbar data anywhere', () => {
  it('assessment with lumbar NULL and no lumbar joint_scores rows: score, band, ranking clean; My Body shows only the not-measured line', async () => {
    const m = await import('./mobilityBands')
    const a = { ...OTHER, lumbar_flex: null, lumbar_ext: null, worst_joints: ['lumbar_ext', 'ankle_df_l', 'shoulder_er_l'] }
    const rows = [...m.jointBandsForAssessment(OTHER)].filter(([k]) => !k.startsWith('lumbar')).map(([joint_key, score]) => ({ joint_key, score }))
    expect(m.mobilityScoreForAssessment(a, rows)).toBe(m.mobilityScoreForAssessment(OTHER))
    expect(m.overallBandForAssessment(a, rows)).toBe(m.overallBandForAssessment(OTHER))
    expect(m.overallBandFromJointScores(rows)).toBe(m.overallBandForAssessment(OTHER))
    expect(m.topProblemAreasForAssessment(a).some(k => k.startsWith('lumbar'))).toBe(false)
    expect(m.rankProblemJoints(a, [{ key: 'lumbar_ext' }, { key: 'ankle_df' }]).some(r => r.key.startsWith('lumbar'))).toBe(false)
    for (const r of m.jointDisplayRowsForAssessment(a, rows).filter(x => x.key.startsWith('lumbar'))) { expect(r.pct).toBeNull(); expect(r.band).toBeNull() }
    const { lumbarNotMeasured, baseLumbarRemoved } = await import('./lumbarFlag')
    expect(lumbarNotMeasured(a)).toBe(true)
    expect(baseLumbarRemoved()).toBe(true)
    const page = readFileSync(join(SRC, 'pages', 'MyBody.tsx'), 'utf8')
    expect(page).toMatch(/const hideLumbar = lumbarOff\n/)
    expect(page).toMatch(/\{hideLumbar && <p[^>]*data-low-back-not-measured>\{LOW_BACK_NOT_MEASURED\}<\/p>\}/)
  })
})
