import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { CARD_LINE_SHORT } from './cardLine'

const src = readFileSync(resolve(__dirname, '../pages/MySport.tsx'), 'utf8')

// Grant 4:19 PM ET: the Start with ROMRx Base box matches the March 1, 2027 terms, using only the approved card line.
describe('My Sport: Base box uses the approved card line only', () => {
  it('drops the old Dec 31 free line and the extra price line', () => {
    expect(src).not.toContain('Free through Dec 31, 2026')
    expect(src).not.toContain('Then $60 a year unless you cancel. Cancel online anytime.')
    expect(src).not.toMatch(/Dec(ember)? 31, 2026|January 1, 2027/)
  })
  it('renders the card line right after the packs sentence, nothing else', () => {
    expect(src).toContain('ROMRx Base unlocks your Assessment history, ROMBot, and sport packs (Coming {PACK_LAUNCH_DATE}). {CARD_LINE_SHORT}\n')
    expect(CARD_LINE_SHORT).toContain('ROMRx Base is free until March 1, 2027, our beta launch trial period.')
    expect(CARD_LINE_SHORT).toContain('Then $60, billed annually starting March 1, 2027, until you cancel.')
    expect(CARD_LINE_SHORT).toContain('Cancel online anytime in Settings.')
    expect(CARD_LINE_SHORT).not.toContain('every year after')
  })
})
