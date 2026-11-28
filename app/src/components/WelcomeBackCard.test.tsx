// @vitest-environment jsdom
// Win-back changes 4 and 5: the welcome-back card (last results, next step) and the What stopped you? question.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const T = globalThis as unknown as { __tracked: { e: string; p: unknown }[]; __sb: string[] }
T.__tracked = []; T.__sb = []
vi.mock('../lib/track', () => ({ track: (e: string, p: unknown) => { (globalThis as unknown as { __tracked: { e: string; p: unknown }[] }).__tracked.push({ e, p }) } }))
vi.mock('../lib/supabase', () => ({
  supabase: new Proxy({}, { get(_t, prop) { (globalThis as unknown as { __sb: string[] }).__sb.push(String(prop)); return () => { throw new Error('no supabase calls expected') } } }),
}))

import { WelcomeBackCard } from './WelcomeBackCard'
import { WhatStoppedCard, submitForStore } from './WhatStoppedCard'
import { formatScoreBand } from '../lib/mobilityBands'
import { DAY_MS } from '../lib/winback'

const NOW = new Date('2026-11-28T12:00:00').getTime()
const daysAgo = (n: number) => new Date(NOW - n * DAY_MS).toISOString()
let host: HTMLDivElement; let root: Root
beforeEach(() => { T.__tracked = []; T.__sb = []; localStorage.clear(); sessionStorage.clear(); host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host) })
afterEach(() => { act(() => root.unmount()); host.remove() })
async function settle() { for (let i = 0; i < 4; i++) await act(async () => { await new Promise(r => setTimeout(r, 0)) }) }
async function render(el: React.ReactElement) { await act(async () => { root.render(<MemoryRouter>{el}</MemoryRouter>) }); await settle() }
const q = (id: string) => host.querySelector(`[data-testid="${id}"]`)
async function click(el: Element | null) { await act(async () => { (el as HTMLElement).click() }); await settle() }

describe('win-back change 4: welcome-back card', () => {
  it('after 10 days away: shows the last results and the next retest, CTA = today', async () => {
    await render(<WelcomeBackCard userId="u1" assessedAt={daysAgo(20)} prs={64} band={2} sessionDates={['2026-11-18']} nowMs={NOW} />)
    expect(q('welcome-back-card')).not.toBeNull()
    expect(q('welcome-back-title')!.textContent).toBe("Welcome back. Let's pick up where you left off.")
    expect(q('welcome-back-score')!.textContent).toBe(formatScoreBand(64, 2))
    expect(host.textContent).toContain('Mobility band')
    expect(q('welcome-back-retest')!.textContent).toMatch(/^Next retest: [A-Z][a-z]{2} \d{1,2}$/)
    expect(q('welcome-back-cta')!.getAttribute('data-step')).toBe('today')
    expect(q('welcome-back-cta')!.getAttribute('href')).toBe('/dashboard/my-protocol')
    expect(q('welcome-back-cta')!.textContent).toBe("Start Today's Session →")
  })
  it('no sessions logged: CTA = Start day 1', async () => {
    await render(<WelcomeBackCard userId="u1" assessedAt={daysAgo(15)} prs={50} band={2} sessionDates={[]} nowMs={NOW} />)
    expect(q('welcome-back-cta')!.textContent).toBe('Start day 1')
  })
  it('6 weeks or more since the assessment: retest first', async () => {
    await render(<WelcomeBackCard userId="u1" assessedAt={daysAgo(50)} prs={50} band={2} sessionDates={[]} nowMs={NOW} />)
    expect(q('welcome-back-retest')!.textContent).toBe('Retest available now')
    expect(q('welcome-back-cta')!.textContent).toBe('Retest now')
    expect(q('welcome-back-cta')!.getAttribute('href')).toBe('/onboarding/assessment')
  })
  it('active in the last week: no card', async () => {
    await render(<WelcomeBackCard userId="u1" assessedAt={daysAgo(30)} prs={50} band={2} sessionDates={['2026-11-26']} nowMs={NOW} />)
    expect(q('welcome-back-card')).toBeNull()
    expect(q('what-stopped-card')).toBeNull()
  })
  it('Not now hides it for this browser session', async () => {
    await render(<WelcomeBackCard userId="u1" assessedAt={daysAgo(20)} prs={50} band={2} sessionDates={[]} nowMs={NOW} />)
    const notNow = Array.from(q('welcome-back-card')!.querySelectorAll('button')).find(b => b.textContent === 'Not now')!
    await click(notNow)
    expect(q('welcome-back-card')).toBeNull()
    expect(sessionStorage.getItem('romrx_hq_winback_welcome_dismissed_u1')).toBe('1')
  })
  it('shows the What stopped you? question with it, and reads nothing from the server', async () => {
    await render(<WelcomeBackCard userId="u1" assessedAt={daysAgo(20)} prs={50} band={2} sessionDates={[]} nowMs={NOW} />)
    expect(q('what-stopped-card')!.textContent).toContain('What stopped you?')
    expect(T.__sb).toEqual([])
  })
})

describe('win-back change 5: What stopped you? submit', () => {
  it('one tap on a preset answer submits it and thanks the user', async () => {
    const submit = vi.fn(async () => ({ ok: true }))
    await render(<WhatStoppedCard userId="u1" submit={submit} />)
    await click(host.querySelector('[data-reason="opt2"]'))
    expect(submit).toHaveBeenCalledWith({ reason: 'opt2', otherText: null })
    expect(q('what-stopped-thanks')!.textContent).toBe('Thanks. Your answers help us decide what to work on.')
    expect(localStorage.getItem('romrx_hq_winback_what_stopped_done_u1')).toBe('1')
  })
  it('Other opens a text box; Send is off until there is text; sends the trimmed text', async () => {
    const submit = vi.fn(async () => ({ ok: true }))
    await render(<WhatStoppedCard userId="u1" submit={submit} />)
    await click(host.querySelector('[data-reason="other"]'))
    expect(submit).not.toHaveBeenCalled()
    const send = q('what-stopped-send') as HTMLButtonElement
    expect(send.disabled).toBe(true)
    const ta = q('what-stopped-other') as HTMLTextAreaElement
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      setter.call(ta, '  I was traveling  ')
      ta.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await settle()
    expect((q('what-stopped-send') as HTMLButtonElement).disabled).toBe(false)
    await click(q('what-stopped-send'))
    expect(submit).toHaveBeenCalledWith({ reason: 'other', otherText: 'I was traveling' })
    expect(q('what-stopped-thanks')).not.toBeNull()
  })
  it('a failed submit shows the existing error line and keeps the question', async () => {
    const submit = vi.fn(async () => ({ ok: false }))
    await render(<WhatStoppedCard userId="u1" submit={submit} />)
    await click(host.querySelector('[data-reason="opt1"]'))
    expect(host.textContent).toContain('Something went wrong. Please try again.')
    expect(q('what-stopped-card')).not.toBeNull()
  })
  it('Skip hides it for good on this device; an answered or skipped user never sees it again', async () => {
    await render(<WhatStoppedCard userId="u1" submit={vi.fn(async () => ({ ok: true }))} />)
    const skip = Array.from(q('what-stopped-card')!.querySelectorAll('button')).find(b => b.textContent === 'Skip')!
    await click(skip)
    expect(q('what-stopped-card')).toBeNull()
    act(() => root.unmount()); root = createRoot(host)
    await render(<WhatStoppedCard userId="u1" />)
    expect(q('what-stopped-card')).toBeNull()
  })
  it("default store 'none' writes nothing: no supabase call, no product event", async () => {
    await render(<WhatStoppedCard userId="u1" />)
    await click(host.querySelector('[data-reason="opt3"]'))
    expect(q('what-stopped-thanks')).not.toBeNull()
    expect(T.__sb).toEqual([])
    expect(T.__tracked.some(t => t.e === 'winback_what_stopped')).toBe(false)
  })
  it("store 'product_events' sends the reason code only, never the Other text", async () => {
    await submitForStore('product_events')({ reason: 'other', otherText: 'private words' })
    const ev = T.__tracked.find(t => t.e === 'winback_what_stopped')!
    expect(ev.p).toEqual({ reason: 'other', sport: 'base' })
    expect(JSON.stringify(T.__tracked)).not.toContain('private words')
  })
})
