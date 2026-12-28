// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const db = vi.hoisted(() => ({ assessment: {} as Record<string, unknown> }))
vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const q: Record<string, unknown> = {}
      for (const m of ['select', 'eq', 'or', 'order', 'limit', 'not', 'in']) q[m] = () => q
      q.maybeSingle = async () => ({
        data: table === 'users' ? { base_status: 'inactive' } : table === 'assessments' ? db.assessment : null,
        error: null,
      })
      return q
    },
  },
}))
const auth = vi.hoisted(() => ({ user: { id: 'local-test-user', user_metadata: {} }, session: null, loading: false }))
vi.mock('../hooks/useAuth', () => ({ useAuth: () => auth }))
vi.mock('../lib/track', () => ({ track: () => {} }))
vi.mock('../lib/hipFlexCutover', () => ({ useHipFlexCutover: () => null, loadHipScoredIds: async () => new Set(['a1']) }))
vi.mock('../components/ReminderOptIn', () => ({ ReminderOptIn: () => null }))
vi.mock('../components/ResultsSurvey', () => ({ ResultsSurvey: () => null }))

import { ResultsPreview } from './ResultsPreview'
import { compareSides, formatMeasured, measuredValue } from '../lib/asymmetry'
import { jointUnit } from '../lib/mobilityBands'

let root: Root | null = null
let host: HTMLDivElement
afterEach(() => { if (root) act(() => root!.unmount()); root = null; host?.remove() })

async function mount(a: Record<string, unknown>) {
  db.assessment = { id: 'a1', assessed_at: '2026-12-27T12:00:00Z', ...a }
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => { root!.render(createElement(MemoryRouter, null, createElement(ResultsPreview))) })
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
}

describe('asymmetry math', () => {
  it('Ankle DF stays in cm and uses the difference relative to the larger measurement', () => {
    expect(jointUnit('ankle_df')).toBe('cm')
    expect(compareSides('ankle_df', 48, 47)).toEqual({ left: 48, right: 47, gap: 1, pct: 2, significant: false })
    expect(compareSides('ankle_df', 47, 48)?.pct).toBe(2)
    expect(compareSides('ankle_df', 10, 6)).toEqual({ left: 10, right: 6, gap: 4, pct: 40, significant: true })
    expect(formatMeasured(48, jointUnit('ankle_df'))).toBe('48 cm')
    expect(formatMeasured(50, jointUnit('hip_ir'))).toBe('50°')
  })

  it('Hip IR: 2 to 4 degree differences are not flagged; meaningful differences are', () => {
    expect(compareSides('hip_ir', 50, 52)).toEqual({ left: 50, right: 52, gap: 2, pct: 4, significant: false })
    expect(compareSides('hip_ir', 20, 22)?.significant).toBe(false)
    expect(compareSides('hip_ir', 24, 28)?.significant).toBe(false)
    expect(compareSides('hip_ir', 20, 30)).toEqual({ left: 20, right: 30, gap: 10, pct: 33, significant: true })
    expect(compareSides('hip_ir', 20, 26)?.significant).toBe(true)
    expect(compareSides('shoulder_flex', 170, 180)?.significant).toBe(true)
  })

  it('rounds floating point gaps and handles zero and missing values', () => {
    expect(compareSides('ankle_df', 19, 17.9)?.gap).toBe(1.1)
    expect(compareSides('ankle_df', 0, 0)).toEqual({ left: 0, right: 0, gap: 0, pct: 0, significant: false })
    expect(compareSides('ankle_df', 0, 5)).toEqual({ left: 0, right: 5, gap: 5, pct: 100, significant: true })
    for (const missing of [null, undefined, '', ' ', Number.NaN]) {
      expect(measuredValue(missing)).toBeNull()
      expect(compareSides('hip_ir', missing, 40)).toBeNull()
      expect(compareSides('ankle_df', 8, missing)).toBeNull()
      expect(formatMeasured(missing, 'cm')).toBe('Not measured')
    }
    expect(formatMeasured(0, 'cm')).toBe('0 cm')
  })
})

describe('ResultsPreview asymmetry and skipped joints', () => {
  it('does not flag small Ankle DF or Hip IR differences', async () => {
    await mount({ ankle_df_l: 48, ankle_df_r: 47, hip_ir_l: 50, hip_ir_r: 52 })
    expect(host.textContent).toContain('Your Results Are In')
    expect(host.textContent).not.toContain('Top Asymmetry Flags')
  })

  it('shows meaningful gaps in the measured unit with the true percentage', async () => {
    await mount({ ankle_df_l: 10, ankle_df_r: 6, hip_ir_l: 20, hip_ir_r: 30 })
    expect(host.textContent).toContain('Top Asymmetry Flags')
    expect(host.textContent).toContain('L 10 cm / R 6 cm')
    expect(host.textContent).toContain('4 cm gap (40%)')
    expect(host.textContent).toContain('L 20° / R 30°')
    expect(host.textContent).toContain('10° gap (33%)')
  })

  it('never flags a skipped side as an asymmetry', async () => {
    await mount({ ankle_df_l: 10, ankle_df_r: null, hip_ir_l: '', hip_ir_r: 30, hip_er_l: 30, hip_er_r: 30 })
    expect(host.textContent).toContain('Your Results Are In')
    expect(host.textContent).not.toContain('Top Asymmetry Flags')
  })

  it('shows Not measured when every joint was skipped', async () => {
    await mount({ ankle_df_l: null, ankle_df_r: null, hip_ir_l: null, hip_ir_r: null })
    expect(host.textContent).toContain('Not measured')
    expect(host.textContent).not.toContain('/ 100')
  })
})
