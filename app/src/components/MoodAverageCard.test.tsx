// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'
vi.mock('../lib/supabase', () => ({ supabase: null }))
import { createRoot } from 'react-dom/client'
import { act } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { MoodAverageCard, MoodScoreDivider, HalfDial } from './MoodAverageCard'
import type { ReadinessAveragesSummary } from '../lib/unifiedReadiness'

function render(node: React.ReactNode) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  return {
    host,
    mount: () => act(async () => { root.render(<MemoryRouter>{node}</MemoryRouter>) }),
    unmount: () => { act(() => root.unmount()); host.remove() },
  }
}

describe('MoodAverageCard (Base daily readiness average)', () => {
  beforeEach(() => {
    window.localStorage.clear()
  })

  it('renders plain check-in heading and empty state when count_7d < 3', async () => {
    const summary: ReadinessAveragesSummary = {
      avg_7d: 60, avg_30d: 60, avg_all: 60,
      count_7d: 2, count_30d: 2, count_all: 2, last_checkin_date: '2026-12-31',
      avg_body_7d: 3, avg_body_30d: 3, avg_body_all: 3,
      avg_energy_7d: 3, avg_energy_30d: 3, avg_energy_all: 3,
      avg_sleep_7d: 2, avg_sleep_30d: 2, avg_sleep_all: 2,
      avg_focus_7d: 3, avg_focus_30d: 3, avg_focus_all: 3,
    }
    const r = render(<MoodAverageCard userId="u1" loadAverages={async () => summary} />)
    await r.mount()
    expect(r.host.textContent).toContain("How you've been checking in")
    expect(r.host.querySelector('[data-testid="mood-average-empty"]')).not.toBeNull()
    expect(r.host.textContent).not.toContain('ROMood')
    r.unmount()
  })

  it('renders 4-level gauge and rotating suggestions when count_7d >= 3 without 0/100 score labels', async () => {
    const summary: ReadinessAveragesSummary = {
      avg_7d: 67, avg_30d: 67, avg_all: 67,
      count_7d: 5, count_30d: 5, count_all: 5, last_checkin_date: '2026-12-31',
      avg_body_7d: 3, avg_body_30d: 3, avg_body_all: 3,
      avg_energy_7d: 3, avg_energy_30d: 3, avg_energy_all: 3,
      avg_sleep_7d: 3, avg_sleep_30d: 3, avg_sleep_all: 3,
      avg_focus_7d: 3, avg_focus_30d: 3, avg_focus_all: 3,
    }
    const r = render(<MoodAverageCard userId="u1" loadAverages={async () => summary} />)
    await r.mount()
    expect(r.host.querySelector('[data-testid="mood-average-gauge"]')).not.toBeNull()
    expect(r.host.querySelector('[data-testid="mood-average-name"]')?.textContent).toBe('Good')
    expect(r.host.querySelector('[data-testid="readiness-suggestions"]')).not.toBeNull()
    expect(r.host.querySelector('[data-testid="mood-average-reflection"]')?.textContent?.trim()).toBe('For your own reflection. Not medical advice.')
    expect(r.host.textContent).not.toContain('67')
    r.unmount()
  })

  it('keeps HalfDial body gradient and divider intact', async () => {
    const r = render(<><HalfDial value={72} gradient="body" label="Body score" testid="body-dial" /><MoodScoreDivider /></>)
    await r.mount()
    expect(r.host.querySelector('[data-testid="body-dial"]')?.getAttribute('data-gradient')).toBe('body')
    expect(r.host.querySelector('[data-testid="mood-divider"]')).not.toBeNull()
    r.unmount()
  })
})
