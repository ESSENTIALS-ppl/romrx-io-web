// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, StrictMode, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

vi.mock('../lib/consentProfile', () => ({
  wireConsentAuth: () => {},
  syncConsentFromProfile: async () => null,
}))
vi.mock('../lib/metaAttribution', () => ({ revokeMetaMeasurement: () => {} }))
vi.mock('../lib/consentLog', () => ({ logConsentEvent: async () => {} }))

import { ConsentBanner } from './ConsentBanner'
import { OPT_OUT_CONFIRM, readConsent } from '../lib/consent'
import { otherPromptVisible } from '../lib/promptSession'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | null = null
let host: HTMLDivElement
let errors: unknown[] = []

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  sessionStorage.clear()
  window.location.hash = ''
  errors = []
  vi.spyOn(console, 'error').mockImplementation((...args: unknown[]) => { errors.push(args) })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host, { onUncaughtError: e => { errors.push(e) }, onCaughtError: e => { errors.push(e) }, onRecoverableError: e => { errors.push(e) } })
})

afterEach(() => {
  if (root) act(() => root!.unmount())
  root = null
  host.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('ConsentBanner hooks', () => {
  it.each([false, true])('Decline goes from banner to toast to hidden after 7000 ms (strict mode: %s)', async strict => {
    const banner = createElement(ConsentBanner)
    await act(async () => { root!.render(strict ? createElement(StrictMode, null, banner) : banner) })
    expect(host.querySelector('[role="dialog"]')).not.toBeNull()
    expect(otherPromptVisible('survey_b')).toBe(true)

    const decline = Array.from(host.querySelectorAll('button')).find(b => b.textContent === 'Decline')
    expect(decline).toBeTruthy()
    await act(async () => { decline!.click() })

    expect(host.querySelector('[role="dialog"]')).toBeNull()
    expect(host.querySelector('[role="status"]')?.textContent).toBe(OPT_OUT_CONFIRM)
    expect(readConsent()?.state).toBe('denied')
    expect(otherPromptVisible('survey_b')).toBe(false)

    await act(async () => { vi.advanceTimersByTime(6999) })
    expect(host.querySelector('[role="status"]')?.textContent).toBe(OPT_OUT_CONFIRM)
    await act(async () => { vi.advanceTimersByTime(1) })
    expect(host.innerHTML).toBe('')
    expect(otherPromptVisible('survey_b')).toBe(false)

    act(() => root!.unmount())
    root = null
    expect(host.innerHTML).toBe('')
    expect(errors).toEqual([])
  })

  it('footer opt-out from hidden shows the toast and hides it after 7000 ms', async () => {
    await act(async () => { root!.render(createElement(ConsentBanner)) })
    const accept = Array.from(host.querySelectorAll('button')).find(b => b.textContent === 'Accept')
    await act(async () => { accept!.click() })
    expect(host.innerHTML).toBe('')

    await act(async () => { window.dispatchEvent(new Event('romrx:dns-opt-out')) })
    expect(host.querySelector('[role="status"]')?.textContent).toBe(OPT_OUT_CONFIRM)
    await act(async () => { vi.advanceTimersByTime(7000) })
    expect(host.innerHTML).toBe('')
    expect(errors).toEqual([])
  })
})
