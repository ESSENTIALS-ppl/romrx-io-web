import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { CARD_LINE_BODY, CARD_LINE_SHORT } from './cardLine'

const root = resolve(__dirname, '../../..')
const THEN = 'Then $60, billed annually starting March 1, 2027, until you cancel.'
const CANCEL = 'Cancel online anytime in Settings.'
const PAGES = ['index.html', 'about.html', 'beta.html', 'faq.html', 'universe.html']

describe('billed-annually wording on live site pages and the card line', () => {
  it('card line uses the new Then sentence and keeps the cancel line', () => {
    expect(CARD_LINE_SHORT).toContain(THEN)
    expect(CARD_LINE_SHORT).toContain(CANCEL)
    expect(CARD_LINE_BODY.endsWith(CARD_LINE_SHORT)).toBe(true)
    expect(CARD_LINE_SHORT).not.toContain('every year after')
    expect(CARD_LINE_BODY).not.toContain('every year after')
    expect(CARD_LINE_SHORT).not.toContain('Then $60 a year, charged to your card')
  })

  it('in-scope pages carry the new Then sentence at the live spots and no every year after', () => {
    for (const f of PAGES) {
      const s = readFileSync(resolve(root, f), 'utf8')
      expect(s, f).toContain(THEN)
      expect(s, f).toContain(CANCEL)
      expect(s.includes('every year after'), f).toBe(false)
    }
  })

  it('leaves dormant pack pages untouched', () => {
    for (const f of ['bjj.html', 'bodybuilding.html']) {
      const s = readFileSync(resolve(root, f), 'utf8')
      expect(s).toContain('Sport packs are $149/year each')
      expect(s).not.toContain(THEN)
    }
  })
})
