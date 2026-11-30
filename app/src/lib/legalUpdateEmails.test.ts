// Features update email (Jim, Nov 30 2026 2:52 PM ET, draft only): Privacy section 1 line naming Resend for occasional product update emails.
// Placement: its own <p><strong> paragraph directly after "Billing data:" and before "Investor and partner inquiries.", inside section 1.
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = resolve(__dirname, '..', '..', '..')
const legal = readFileSync(join(ROOT, 'legal.html'), 'utf8')
const LINE = '<p><strong>Product update emails:</strong> we use Resend to send you occasional emails about new ROMRx features. You can unsubscribe anytime from the link in any of those emails.</p>'

describe('Privacy: product update emails line', () => {
  it('appears exactly once', () => {
    expect(legal.split(LINE).length - 1).toBe(1)
  })
  it('sits directly after Billing data and before Investor and partner inquiries, inside section 1', () => {
    const lines = legal.split('\n')
    const i = lines.findIndex(l => l.includes(LINE))
    expect(lines[i - 1].trim().startsWith('<p><strong>Billing data:</strong>')).toBe(true)
    expect(lines[i + 1].trim().startsWith('<p><strong>Investor and partner inquiries.</strong>')).toBe(true)
    const s1 = legal.indexOf('1. What we collect</h3>'); const s2 = legal.indexOf('2. How we use it</h3>')
    expect(legal.indexOf(LINE)).toBeGreaterThan(s1)
    expect(legal.indexOf(LINE)).toBeLessThan(s2)
  })
  it('has no dashes and no coach wording', () => {
    expect(LINE).not.toMatch(/[\u2013\u2014]/)
    expect(LINE).not.toContain(' - ')
    expect(LINE.toLowerCase()).not.toContain('coach')
  })
})

describe('legal header date (Grant, Nov 30 2026 3:26 PM ET)', () => {
  it('Last updated November 30, 2026, once; the old date is gone; effective date unchanged', () => {
    const html = readFileSync(join(ROOT, 'legal.html'), 'utf8')
    expect(html.split('Last updated November 30, 2026. Effective December 31, 2026.').length - 1).toBe(1)
    expect(html).not.toContain('Last updated November 24, 2026')
  })
})
