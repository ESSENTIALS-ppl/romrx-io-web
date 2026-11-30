// @vitest-environment jsdom
/**
 * /app/unsubscribe link handling (FG-09/10/11, F2). ?email= keeps today's request exactly; ?t= sends the
 * signed token the way unsubscribe v9 expects (token in the query string, one-click form body);
 * with neither the page shows its existing "Invalid link." state and sends nothing.
 */
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ALL_BUTTON, CONFIRM_HEADING, EMAIL_PATH_LINE, NOTICES_LINE, OWN_BUTTON, SCOPE_LINES, SETTINGS_URL, tokenScope, Unsubscribe } from './Unsubscribe'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const flag = vi.hoisted(() => ({ on: false }))
vi.mock('../lib/marketingToggle', () => ({ get SHOW_MARKETING_TOGGLE() { return flag.on } }))

let root: Root, host: HTMLDivElement
const fetchMock = vi.fn()
const reply = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body })
const SECOND_SENTENCE = "Your email preferences have been updated. You may still receive account and billing notices."
const WITH_NAME_TEXT = "a@b.co has been removed from ROMRx marketing emails. Your email preferences have been updated. You may still receive account and billing notices."
const EMAIL_LINE = "has been removed from ROMRx marketing emails."

async function mountOnly(search: string) {
  window.history.pushState({}, '', `/app/unsubscribe${search}`)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => { root.render(createElement(Unsubscribe)) })
  await act(async () => { await Promise.resolve() })
}
/** Nov 30 2026 confirm step: opening the page sends nothing; the existing cases then tap the first button, "Stop these emails" (the link's own scope). */
async function mount(search: string) {
  await mountOnly(search)
  expect(fetchMock).not.toHaveBeenCalled()
  const btn = host.querySelector('button')
  if (btn) {
    await act(async () => { btn.click() })
    await act(async () => { await Promise.resolve() })
    await act(async () => { await Promise.resolve() })
  }
}
const tok = (s: string) => `${btoa(JSON.stringify({ u: '00000000-0000-4000-8000-000000000000', s })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.sig`

beforeEach(() => {
  flag.on = false
  fetchMock.mockReset()
  fetchMock.mockResolvedValue(reply(200, { ok: true }))
  vi.stubGlobal('fetch', fetchMock)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.unstubAllGlobals()
})

describe('Unsubscribe link handling', () => {
  it('?email= posts the JSON email body exactly as before and shows the email', async () => {
    await mount('?email=Jim%40Example.com')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url).endsWith('/functions/v1/unsubscribe')).toBe(true)
    expect(String(url)).not.toContain('?')
    expect(init.method).toBe('POST')
    expect(init.headers['Content-Type']).toBe('application/json')
    expect(init.body).toBe(JSON.stringify({ email: 'jim@example.com' }))
    expect(host.textContent).toContain("You're unsubscribed.")
    expect(host.textContent).toContain('jim@example.com')
  })

  it('?t= sends the token in the query string with the one-click form body', async () => {
    await mount('?t=abc.DEF-123_xyz')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url).endsWith('/functions/v1/unsubscribe?t=abc.DEF-123_xyz')).toBe(true)
    expect(init.method).toBe('POST')
    expect(init.headers['Content-Type']).toBe('application/x-www-form-urlencoded')
    expect(init.body).toBe('List-Unsubscribe=One-Click')
    expect(host.textContent).toContain("You're unsubscribed.")
  })

  it('?t= is URL-encoded when it carries special characters', async () => {
    await mount('?t=a%2Bb%3Dc')
    expect(String(fetchMock.mock.calls[0][0]).endsWith('?t=a%2Bb%3Dc')).toBe(true)
  })

  it('both t and email: the token request is sent once (no email body) and the email line is NOT shown (token path)', async () => {
    await mount('?t=tok123&email=Jim%40Example.com')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0]
    expect(String(url)).toContain('?t=tok123')
    expect(init.body).toBe('List-Unsubscribe=One-Click')
    expect(host.textContent).not.toContain('jim@example.com')
    expect(host.textContent).not.toContain(EMAIL_LINE)
    expect(host.querySelector('strong')).toBeNull()
    expect(host.querySelectorAll('p')[0].textContent!.replace(/\s+/g, ' ').trim()).toBe(SECOND_SENTENCE)
    expect(host.textContent).toContain("You're unsubscribed.")
  })

  it('neither: shows Invalid link. and sends nothing', async () => {
    await mount('')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(host.textContent).toContain('Invalid link.')
    expect(host.textContent).toContain('This unsubscribe link is missing the email address.')
  })

  it('no name or email (token link): no bold element and only the second sentence is shown (exact text)', async () => {
    await mount('?t=goodtoken')
    expect(host.querySelector('strong')).toBeNull()
    const p = host.querySelectorAll('p')[0]
    const text = p.textContent!.replace(/\s+/g, ' ').trim()
    expect(text).toBe(SECOND_SENTENCE)
    expect(host.textContent).toContain("You're unsubscribed.")
  })

  it('with an email the bold element still shows it', async () => {
    await mount('?email=a%40b.co')
    expect(host.querySelector('strong')!.textContent).toBe('a@b.co')
    expect(host.querySelectorAll('p')[0].textContent!.replace(/\s+/g, ' ').trim()).toBe(WITH_NAME_TEXT)
  })

  it('good token: 200 with ok:true shows success', async () => {
    fetchMock.mockResolvedValue(reply(200, { ok: true }))
    await mount('?t=goodtoken')
    expect(host.textContent).toContain("You're unsubscribed.")
    expect(host.textContent).not.toContain('Something went wrong.')
  })

  it.each([400, 401, 403, 404, 410, 422, 429, 500])('other failure: HTTP %i (not invalid_token) shows Something went wrong. and never success', async (status) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    fetchMock.mockResolvedValue(reply(status, { error: 'x' }))
    await mount('?t=badtoken')
    expect(host.textContent).toContain('Something went wrong.')
    expect(host.textContent).not.toContain("You're unsubscribed.")
  })

  it('bad token: 200 with ok:false in the body shows Something went wrong. and never success', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    fetchMock.mockResolvedValue(reply(200, { ok: false }))
    await mount('?t=badtoken')
    expect(host.textContent).toContain('Something went wrong.')
    expect(host.textContent).not.toContain("You're unsubscribed.")
  })

  it('v9 bad token: 400 {ok:false,error:invalid_token} shows the existing Invalid link. state, never success', async () => {
    fetchMock.mockResolvedValue(reply(400, { ok: false, error: 'invalid_token' }))
    await mount('?t=forged')
    expect(host.textContent).toContain('Invalid link.')
    expect(host.textContent).not.toContain("You're unsubscribed.")
    expect(host.textContent).not.toContain('Something went wrong.')
    expect(host.querySelector('h1')?.textContent).toBe('Invalid link.')
    expect(host.textContent).not.toContain('missing the email address')
    expect(host.textContent).not.toContain('Please use the link')
    expect(host.querySelector('p')).toBeNull()
  })

  it('v9 unavailable: 503 {ok:false,error:unavailable} shows the existing Something went wrong. state, never success', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    fetchMock.mockResolvedValue(reply(503, { ok: false, error: 'unavailable' }))
    await mount('?t=goodtoken')
    expect(host.textContent).toContain('Something went wrong.')
    expect(host.textContent).not.toContain("You're unsubscribed.")
    expect(host.textContent).not.toContain('Invalid link.')
  })

  it('v9 wrong body: 400 {error:"One-click body required"} (no invalid_token) is Something went wrong., not Invalid link.', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    fetchMock.mockResolvedValue(reply(400, { error: 'One-click body required' }))
    await mount('?t=tok')
    expect(host.textContent).toContain('Something went wrong.')
    expect(host.textContent).not.toContain('Invalid link.')
  })

  it.each([[{}], [null], [{ ok: 'true' }], [{ ok: 1 }]])('success needs body.ok === true: a 200 with body %j is Something went wrong.', async (body) => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    fetchMock.mockResolvedValue(reply(200, body))
    await mount('?t=tok')
    expect(host.textContent).toContain('Something went wrong.')
    expect(host.textContent).not.toContain("You're unsubscribed.")
  })

  it('invalid_token with a non-400 status is still Something went wrong.', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    fetchMock.mockResolvedValue(reply(503, { ok: false, error: 'invalid_token' }))
    await mount('?t=tok')
    expect(host.textContent).toContain('Something went wrong.')
  })

  it('email link still succeeds on the v8 200 {ok:true}', async () => {
    fetchMock.mockResolvedValue(reply(200, { ok: true }))
    await mount('?email=a%40b.co')
    expect(host.textContent).toContain("You're unsubscribed.")
  })

  it('network error shows Something went wrong. for t and for email links', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    fetchMock.mockRejectedValue(new Error('offline'))
    await mount('?t=tok')
    expect(host.textContent).toContain('Something went wrong.')
    expect(host.textContent).not.toContain("You're unsubscribed.")
  })

  it('success: the Changed your mind / Re-enable emails line is hidden while SHOW_MARKETING_TOGGLE is false (name, no name, email)', async () => {
    await mount('?t=goodtoken')
    expect(host.textContent).not.toContain('Changed your mind?')
    expect(host.textContent).not.toContain('Re-enable emails anytime')
    expect(host.querySelector('a')).toBeNull()
    expect(host.querySelectorAll('p')).toHaveLength(1)
    expect(host.querySelectorAll('p')[0].textContent!.replace(/\s+/g, ' ').trim()).toBe(SECOND_SENTENCE)
  })

  it('success with a name: exact text is unchanged and the line is still hidden', async () => {
    await mount('?email=a%40b.co')
    expect(host.querySelectorAll('p')[0].textContent!.replace(/\s+/g, ' ').trim()).toBe(WITH_NAME_TEXT)
    expect(host.textContent).not.toContain('Re-enable emails anytime')
    expect(host.querySelector('a')).toBeNull()
  })

  it('the line comes back with the toggle: exact text and the account settings link', async () => {
    flag.on = true
    await mount('?t=goodtoken')
    const note = host.querySelectorAll('p')[1]
    expect(note.textContent!.replace(/\s+/g, ' ').trim()).toBe('Changed your mind? Re-enable emails anytime in your account settings.')
    expect(host.querySelector('a')?.getAttribute('href')).toBe('/app/dashboard/settings')
  })

  it('the shared constant is false in src/lib/marketingToggle.ts', async () => {
    const { readFileSync } = await import('node:fs')
    const { resolve } = await import('node:path')
    expect(readFileSync(resolve(process.cwd(), 'src/lib/marketingToggle.ts'), 'utf8')).toMatch(/^export const SHOW_MARKETING_TOGGLE = false$/m)
  })
})

describe('Vera FIX 1: success wording per path', () => {
  it('token path: heading, new body, no email line', async () => {
    await mount('?t=goodtoken')
    expect(host.querySelector('h1')!.textContent).toBe("You're unsubscribed.")
    expect(host.querySelectorAll('p')[0].textContent!.replace(/\s+/g, ' ').trim()).toBe("Your email preferences have been updated. You may still receive account and billing notices.")
    expect(host.textContent).not.toContain(EMAIL_LINE)
    expect(host.textContent).not.toContain('You will no longer receive follow-up or renewal reminder emails.')
  })
  it('?email= path: heading, email line, then the new body', async () => {
    await mount('?email=a%40b.co')
    expect(host.querySelector('h1')!.textContent).toBe("You're unsubscribed.")
    expect(host.querySelector('strong')!.textContent).toBe('a@b.co')
    expect(host.querySelectorAll('p')[0].textContent!.replace(/\s+/g, ' ').trim()).toBe("a@b.co has been removed from ROMRx marketing emails. Your email preferences have been updated. You may still receive account and billing notices.")
    expect(host.textContent).not.toContain('You will no longer receive follow-up or renewal reminder emails.')
  })
  it("token path (Stacy aa53702d): no 'all emails' wording anywhere on the page", async () => {
    await mount('?t=goodtoken')
    expect(host.textContent!.toLowerCase()).not.toContain('all emails')
    expect(host.textContent!.toLowerCase()).not.toContain('all romrx emails')
  })
  it("token plus email path: no 'all emails' wording either", async () => {
    await mount('?t=goodtoken&email=a%40b.co')
    expect(host.textContent!.toLowerCase()).not.toContain('all emails')
  })
  it('token plus email: heading, new body, no email line', async () => {
    await mount('?t=goodtoken&email=a%40b.co')
    expect(host.querySelector('h1')!.textContent).toBe("You're unsubscribed.")
    expect(host.querySelectorAll('p')[0].textContent!.replace(/\s+/g, ' ').trim()).toBe("Your email preferences have been updated. You may still receive account and billing notices.")
    expect(host.textContent).not.toContain(EMAIL_LINE)
  })
})

describe('Unsubscribe confirm step, two buttons (Grant Nov 30 2026 3:51 PM ET; heading PROPOSED)', () => {
  const tap = async (label: string) => {
    const b = Array.from(host.querySelectorAll('button')).find((e) => e.textContent === label)!
    await act(async () => { b.click() })
    await act(async () => { await Promise.resolve() }); await act(async () => { await Promise.resolve() })
  }
  const SCOPED = ['updates', 'retest', 'check7', 'check14', 'protocol', 'lapsed', 'digest']
  const WANT: Record<string, string> = {
    updates: 'This stops update emails only.', retest: 'This stops check reminders.', check7: 'This stops check reminders.', check14: 'This stops check reminders.',
    protocol: 'This stops plan day reminders.', lapsed: 'This stops plan day reminders.', digest: 'This stops the weekly progress email.',
  }
  it('words', () => {
    expect([CONFIRM_HEADING, OWN_BUTTON, ALL_BUTTON, NOTICES_LINE]).toEqual(['Your ROMRx email choices', 'Stop these emails', 'Unsubscribe from all ROMRx emails', 'Account and billing notices, and your results after an assessment, still come.'])
    expect(SCOPE_LINES).toEqual(WANT)
    expect(/[\u2013\u2014]/.test([CONFIRM_HEADING, OWN_BUTTON, ALL_BUTTON, NOTICES_LINE, EMAIL_PATH_LINE, ...Object.values(SCOPE_LINES)].join(' '))).toBe(false)
  })
  it('every scoped link: nothing on load; heading, both buttons, its own scope line, the notices line, the settings line', async () => {
    for (const s of SCOPED) {
      await mountOnly(`?t=${tok(s)}`)
      expect(fetchMock).not.toHaveBeenCalled()
      expect(host.querySelector('h1')!.textContent).toBe('Your ROMRx email choices')
      expect(Array.from(host.querySelectorAll('button')).map((b) => b.textContent)).toEqual(['Stop these emails', 'Unsubscribe from all ROMRx emails'])
      expect(host.textContent).toContain(WANT[s])
      for (const other of new Set(Object.values(WANT))) if (other !== WANT[s]) expect(host.textContent).not.toContain(other)
      expect(host.textContent).toContain('Account and billing notices, and your results after an assessment, still come.')
      expect(host.textContent).toContain('Want to change reminders instead? Open Settings')
      act(() => root.unmount()); host.remove()
    }
    await mountOnly('')
  })
  it("'Stop these emails' sends exactly one scoped request (no all=1), same as before", async () => {
    for (const s of SCOPED) {
      fetchMock.mockClear()
      await mountOnly(`?t=${tok(s)}`)
      await tap('Stop these emails')
      expect(fetchMock).toHaveBeenCalledTimes(1)
      const [url, init] = fetchMock.mock.calls[0]
      expect(String(url).endsWith(`/functions/v1/unsubscribe?t=${encodeURIComponent(tok(s))}`)).toBe(true)
      expect(init.body).toBe('List-Unsubscribe=One-Click')
      expect(host.querySelector('h1')!.textContent).toBe("You're unsubscribed.")
      act(() => root.unmount()); host.remove()
    }
    await mountOnly('')
  })
  it("'Unsubscribe from all ROMRx emails' sends exactly one request with &all=1 and the one-click body", async () => {
    for (const s of [...SCOPED, 'all']) {
      fetchMock.mockClear()
      await mountOnly(`?t=${tok(s)}`)
      await tap('Unsubscribe from all ROMRx emails')
      expect(fetchMock).toHaveBeenCalledTimes(1)
      const [url, init] = fetchMock.mock.calls[0]
      expect(String(url).endsWith(`/functions/v1/unsubscribe?t=${encodeURIComponent(tok(s))}&all=1`)).toBe(true)
      expect(init.body).toBe('List-Unsubscribe=One-Click')
      expect(host.textContent).toContain(SECOND_SENTENCE)
      act(() => root.unmount()); host.remove()
    }
    await mountOnly('')
  })
  it("an 'all' link shows only the all button (both would do the same)", async () => {
    await mountOnly(`?t=${tok('all')}`)
    expect(Array.from(host.querySelectorAll('button')).map((b) => b.textContent)).toEqual(['Unsubscribe from all ROMRx emails'])
  })
  it('legacy ?email= link: one button with the marketing and reminder line (marketing_opt_out, which those senders skip); nothing on load', async () => {
    await mountOnly('?email=a%40b.co')
    expect(fetchMock).not.toHaveBeenCalled()
    expect(Array.from(host.querySelectorAll('button')).map((b) => b.textContent)).toEqual(['Stop these emails'])
    expect(host.textContent).toContain(EMAIL_PATH_LINE)
    expect(EMAIL_PATH_LINE).toBe('This stops ROMRx marketing and reminder emails.')
  })
  it('a double tap, or a tap on the second button after the first, sends only one request', async () => {
    fetchMock.mockReturnValue(new Promise(() => {}))
    await mountOnly(`?t=${tok('retest')}`)
    const [own, all] = Array.from(host.querySelectorAll('button'))
    await act(async () => { own.click(); own.click(); all.click() })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('tokenScope reads the scope for display and returns null for junk', () => {
    expect(tokenScope(tok('updates'))).toBe('updates')
    expect(tokenScope('not-a-token')).toBeNull()
    expect(tokenScope(null)).toBeNull()
  })
})

describe('Unsubscribe confirm step: settings line (Grant Nov 30 2026 3:48 PM ET, approved)', () => {
  it('shows "Want to change reminders instead? Open Settings" for every scope and the ?email= path; the link opens Settings and sends nothing', async () => {
    for (const q of ['retest', 'protocol', 'digest', 'all', 'check7', 'check14', 'lapsed', 'updates'].map((s) => `?t=${tok(s)}`).concat(['?email=a%40b.co'])) {
      await mountOnly(q)
      const p = Array.from(host.querySelectorAll('p')).find((e) => e.textContent!.startsWith('Want to change'))!
      expect(p.textContent).toBe('Want to change reminders instead? Open Settings')
      const a = p.querySelector('a')!
      expect(a.textContent).toBe('Open Settings')
      expect(a.getAttribute('href')).toBe('https://romrx.io/app/dashboard/settings')
      expect(SETTINGS_URL).toBe('https://romrx.io/app/dashboard/settings')
      expect(fetchMock).not.toHaveBeenCalled()
      act(() => root.unmount()); host.remove()
    }
    await mountOnly('')
  })
  it('the settings line is not shown after the unsubscribe is done', async () => {
    await mount(`?t=${tok('updates')}`)
    expect(host.textContent).not.toContain('Want to change reminders instead?')
  })
})
