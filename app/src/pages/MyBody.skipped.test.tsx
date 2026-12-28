// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('../lib/supabase', () => ({ supabase: {} }))
vi.mock('../hooks/useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' } }) }))
const profile = vi.hoisted(() => ({ value: null as unknown }))
vi.mock('../hooks/useProfile', () => ({ useProfile: () => profile.value }))
const firstRow = vi.hoisted(() => ({ value: null as unknown }))
vi.mock('../lib/jointHistory', async (orig) => ({
  ...(await orig<typeof import('../lib/jointHistory')>()),
  useJointHistory: () => ({ history: null, startNow: null }),
  useFirstAssessment: () => ({ first: firstRow.value, hipScoredIds: new Set() }),
}))
vi.mock('../components/MoodAverageCard', async (orig) => ({
  ...(await orig<typeof import('../components/MoodAverageCard')>()),
  MoodAverageCard: () => null, MoodScoreDivider: () => null,
}))
vi.mock('../components/ProgressCalendar', () => ({ ProgressCalendar: () => null }))

import { MyBody } from './MyBody'
import { setHipFlexScoredAtMs } from '../lib/hipFlexCutoverState'
import { radarSideRowsForAssessment } from '../lib/mobilityBands'

// Survey card B is a separate feature. Keep it off here so this FG-08 test stays the same in a build that sets VITE_SURVEY_CARD_B=on.
vi.stubEnv('VITE_SURVEY_CARD_B', '')

function mk(id: string, assessed_at: string, created_at: string, f: number) {
  const v = (t: number) => Math.round(t * f * 10) / 10
  return {
    id, user_id: 'u1', assessed_at, created_at,
    hip_er_l: v(23), hip_er_r: v(23), hip_ir_l: v(24), hip_ir_r: v(24), hip_abd_l: v(40), hip_abd_r: v(40),
    hip_flex_l: v(70), hip_flex_r: v(70), shoulder_er_l: v(85), shoulder_er_r: v(85),
    shoulder_flex_l: v(141), shoulder_flex_r: v(141), ankle_df_l: v(6.1), ankle_df_r: v(6.1),
    lumbar_flex: null, lumbar_ext: null, cervical_rot_l: null, cervical_rot_r: null,
    cervical_lat_l: v(37), cervical_lat_r: v(37), cervical_flex: v(39), cervical_ext: v(48),
    thoracic_rot: null, thoracic_rot_l: null, thoracic_rot_r: null,
    rom_total: null, rom_percentile: null, worst_joints: null, red_flag_triggered: false, red_flag_reasons: null,
  }
}

let root: Root | null = null; let host: HTMLDivElement
afterEach(() => { act(() => root?.unmount()); root = null; host?.remove(); setHipFlexScoredAtMs(null) })
async function mount() {
  setHipFlexScoredAtMs(Date.parse('2026-10-01T00:00:00Z'))
  host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host)
  await act(async () => { root!.render(<MemoryRouter><MyBody /></MemoryRouter>) })
}


describe('My Body skipped joints and asymmetry', () => {
  const base = mk('now', '2026-11-17T15:00:00Z', '2026-11-17T15:00:00Z', 1)
  const row = (key: string) => host.querySelector('div[data-joint="' + key + '"]') as HTMLElement

  it('shows skipped joints and skipped sides as Not measured, never 0', async () => {
    const a = {
      ...base,
      ankle_df_l: null, ankle_df_r: null,
      cervical_flex: null,
      hip_flex_l: 72, hip_flex_r: null,
      shoulder_er_l: 0, shoulder_er_r: 0,
    }
    profile.value = {
      assessment: a, assessments: [a], sessionDates: [], loading: false,
      jointScores: [{ joint_key: 'ankle_df', score: 1 }],
    }
    firstRow.value = a
    await mount()

    for (const key of ['ankle_df', 'cervical_flex']) {
      expect(row(key).textContent).toContain('Not measured')
      expect(row(key).textContent).not.toMatch(/0|gap|Needs focus/)
      expect(row(key).getAttribute('data-pct')).toBe('')
      expect(row(key).getAttribute('data-band')).toBe('')
    }
    expect(row('hip_flex').textContent).toContain('L 72° / R Not measured')
    expect(row('hip_flex').textContent).not.toContain('gap')
    expect(row('shoulder_er').textContent).toContain('L 0° / R 0°')
    expect(row('shoulder_er').textContent).toContain('0%')

    const radar = radarSideRowsForAssessment(a, null)
    expect(radar.find(r => r.key === 'ankle_df')?.measured).toBe(false)
    const left = host.querySelector('polygon[data-series="left"]')!.getAttribute('points')!
    expect(left.trim().split(' ')).toHaveLength(radar.filter(r => r.measured).length)
  })

  it('shows meaningful gaps with units and true percentages only', async () => {
    const a = { ...base, ankle_df_l: 10, ankle_df_r: 6, hip_ir_l: 50, hip_ir_r: 52, hip_er_l: 20, hip_er_r: 40 }
    profile.value = { assessment: a, assessments: [a], jointScores: [], sessionDates: [], loading: false }
    firstRow.value = a
    await mount()
    expect(row('ankle_df').textContent).toContain('4 cm gap (40%)')
    expect(row('hip_ir').textContent).not.toContain('gap')
    expect(row('hip_er').textContent).toContain('20° gap (50%)')
  })

  it('shows Not measured for the overall score when nothing was measured', async () => {
    const a = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, typeof v === 'number' ? null : v]))
    profile.value = { assessment: a, assessments: [a], jointScores: [], sessionDates: [], loading: false }
    firstRow.value = a
    await mount()
    expect(host.querySelector('[data-testid="body-score-not-measured"]')?.textContent).toBe('Not measured')
    expect(host.querySelector('[data-testid="body-score-dial"]')).toBeNull()
  })
})
