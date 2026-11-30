// Base exercise directions (Grant 5:09 PM, Jim 5:11 PM, Grant 5:17 PM ET, Nov 30 2026): player fixes + the
// preview-only overlay of the staged Base text (lib/exerciseSource.ts). The fixture is the live 149-row library.
import { describe, it, expect, vi } from 'vitest'
vi.mock('../lib/supabase', () => ({ supabase: {} }))
import { parseDose, timedSeconds, isTimedHold, buildSteps, isEachSide } from './guidedPlayer'
import { baseRows, withBaseCopy, EXERCISES_TABLE, DIRECTIONS_PREVIEW } from './exerciseSource'
import { groupByJoint } from '../pages/MyProtocol'
import live from './__fixtures__/baseLibrary-cues-20261130.json'
import staging from '../data/base-directions-staging-20261130-v4.json'

type Row = { id: string; joint_key: string; exercise_type: string; name: string; sets: number | null; reps: string | null; coaching_cue: string | null; video_url: string | null; sports: string[] }
const rows: Row[] = (live as Omit<Row, 'sports'>[]).map(r => ({ ...r, sports: ['bjj', 'general'] })) // live: every row is bjj + general
type Rx = { id: string; name: string; dose: string; cue: string }
type P = Record<string, { exercises: Rx[]; stretches: Rx[]; foam: Rx[] }>
const shown = (lib: P) => Object.entries(lib).flatMap(([j, p]) => ([['exercise', p.exercises], ['stretch', p.stretches], ['foam', p.foam]] as const).flatMap(([slot, l]) => l.map(m => ({ j, slot, ...m }))))
const S = (staging as { rows: Array<{ exercise_id: string; text_override: boolean; in_base_library: boolean; coaching_cue: string | null; sets: number | null; reps: string | null }> }).rows
const byId = new Map(S.map(r => [r.exercise_id, r]))

describe('player: sets range plays the lower number (Grant 5:09 PM ET)', () => {
  it('2-3 sets plays 2, 3-5 plays 3, plain counts unchanged', () => {
    expect(parseDose('2-3 sets x 30 sec')).toEqual({ sets: 2, reps: '30 sec' })
    expect(parseDose('2-3 sets x 30-60 sec each side')).toEqual({ sets: 2, reps: '30-60 sec each side' })
    expect(parseDose('3-5 sets x 30 sec')).toEqual({ sets: 3, reps: '30 sec' })
    expect(parseDose('2-3 sets x 10-12 reps')).toEqual({ sets: 2, reps: '10-12 reps' })
    expect(parseDose('3 sets x 10 reps')).toEqual({ sets: 3, reps: '10 reps' })
    expect(parseDose('10 reps, can repeat every 2 hours if rehabbing')).toEqual({ sets: 1, reps: '10 reps, can repeat every 2 hours if rehabbing' })
  })
  it('a stretch with "2-3 sets x 30 sec each side" plays 2 sets x Side 1 / Side 2 of 30 s', () => {
    const steps = buildSteps([{ name: 'Supine Figure-4', dose: '2-3 sets x 30-60 sec each side', slot: 'stretch' }])
    expect(steps.map(s => [s.set, s.side, s.seconds])).toEqual([[1, 'first', 30], [1, 'second', 30], [2, 'first', 30], [2, 'second', 30]])
  })
})

describe('player: timed holds in the exercise slot get the timer (Grant 5:09 PM ET)', () => {
  it('rule: a time and no "rep"', () => {
    expect(isTimedHold('20-30 sec each side')).toBe(true)
    expect(isTimedHold('2-3 min hold')).toBe(true)
    expect(isTimedHold('2-3 minute holds daily')).toBe(true)
    expect(isTimedHold('up to 5 reps, hold up to 5 sec each')).toBe(false)
    expect(isTimedHold('10 reps, hold 5-10 sec each')).toBe(false)
    expect(isTimedHold('10 reps, can repeat every 2 hours if rehabbing')).toBe(false)
    expect(isTimedHold('10-15 reps')).toBe(false)
    expect(isTimedHold(null)).toBe(false)
  })
  it('minutes count: "2-3 min hold" = 120 s (lower number); seconds unchanged', () => {
    expect(timedSeconds('2-3 min hold')).toBe(120)
    expect(timedSeconds('30-60 sec each side')).toBe(30)
    expect(timedSeconds('60-90 sec (30-45 sec each side if unilateral) daily')).toBe(60)
  })
  it('Kettlebell Arm Bar: 3 sets x Side 1 / Side 2 timed 20 s; Prone Sphinx Hold: one 2:00 timer', () => {
    const kb = buildSteps([{ name: 'Kettlebell Arm Bar', dose: '3 sets x 20-30 sec each side', slot: 'exercise' }])
    expect(kb.map(s => [s.set, s.side, s.seconds, s.reps])).toEqual([[1, 'first', 20, null], [1, 'second', 20, null], [2, 'first', 20, null], [2, 'second', 20, null], [3, 'first', 20, null], [3, 'second', 20, null]])
    const sphinx = buildSteps([{ name: 'Prone Sphinx Hold', dose: '2-3 min hold', slot: 'exercise' }])
    expect(sphinx.map(s => [s.set, s.side, s.seconds, s.reps])).toEqual([[1, null, 120, null]])
  })
  it('rep movements in the exercise slot stay tap-when-done', () => {
    const neck = buildSteps([{ name: 'Isometric Neck Extension', dose: '3 sets x up to 5 reps, hold up to 5 sec each', slot: 'exercise' }])
    expect(neck.every(s => s.seconds === null && s.reps === 'up to 5 reps, hold up to 5 sec each')).toBe(true)
  })
})

describe('preview overlay of the staged Base text (no DB writes)', () => {
  const before = groupByJoint(rows as never) as unknown as P
  const after = groupByJoint(baseRows(rows, true, true) as never) as unknown as P
  it('flag follows the build: unset = rows untouched; the draft build sets it; both read public.exercises', () => {
    const on = import.meta.env.VITE_DIRECTIONS_PREVIEW === 'staging-20261130-v4'
    expect(DIRECTIONS_PREVIEW).toBe(on)
    expect(EXERCISES_TABLE).toBe(import.meta.env.VITE_EXERCISES_SOURCE === 'exercises_base' && !on ? 'exercises_base' : 'exercises')
    if (on) expect(baseRows(rows, true).length).toBe(104)
    else expect(baseRows(rows, true)).toBe(rows)
  })
  it('0 swaps: the same 76 shown ids, now with the Base text', () => {
    const b = shown(before), a = shown(after)
    expect(b.length).toBe(76)
    expect(a.map(x => x.id).sort()).toEqual(b.map(x => x.id).sort())
    for (const m of a) {
      const s = byId.get(m.id)!
      expect(s.text_override, m.name).toBe(true)
      expect(m.cue, m.name).toBe(s.coaching_cue ?? '')
      expect(m.dose, m.name).toBe(s.sets && s.reps ? `${s.sets} sets x ${s.reps}` : (s.reps ?? ''))
    }
  })
  it('the 45 retired twins drop out of the library read; no name is listed twice in any joint', () => {
    const lib = baseRows(rows, true, true)
    expect(lib.length).toBe(104)
    for (const p of Object.values(after)) for (const l of [p.exercises, p.stretches, p.foam]) expect(new Set(l.map(x => x.name)).size).toBe(l.length)
  })
  it('saved-protocol read keeps retired rows (4 are shown that way) with their Base text', () => {
    const retiredShown = S.filter(r => !r.in_base_library && r.text_override && rows.some(x => x.id === r.exercise_id))
    const saved = baseRows(rows.filter(r => retiredShown.some(s => s.exercise_id === r.id)), false, true)
    expect(saved.length).toBe(retiredShown.length)
    for (const r of saved) expect(r.coaching_cue).toBe(byId.get(r.id)!.coaching_cue)
  })
  it('Hip IR 044c7c8f (Grant 5:37 PM ET): live wording word for word plus "Switch sides." as the last line; 41 each-side', () => {
    const hip = shown(after).find(m => m.id.startsWith('044c7c8f'))!
    const live = rows.find(r => r.id.startsWith('044c7c8f'))!
    expect(hip.cue).toBe(`${live.coaching_cue}\nSwitch sides.`)
    expect(hip.dose).toBe('10 reps each side')
    expect(shown(after).filter(m => isEachSide(m.dose, m.cue)).length).toBe(41)
  })
  it('v4 (Jim 6:01 PM ET): McKenzie reads exactly "10 reps" and plays 1 set of 10 reps; Hip IR twin line matches the app (Base only)', () => {
    const mck = shown(after).find(m => m.id.startsWith('3619e4fa'))!
    expect(mck.dose).toBe('10 reps')
    const st = buildSteps([{ id: mck.id, name: mck.name, dose: mck.dose, slot: mck.slot, cue: mck.cue }])
    expect(st.length).toBe(1)
    expect(st[0].reps).toBe('10 reps')
    expect(byId.get(S.find(r => r.exercise_id.startsWith('6935f410'))!.exercise_id)!.reps).toBe('10 reps')
    const tw = S.find(r => r.exercise_id.startsWith('e084514e'))!
    expect(tw.in_base_library).toBe(false)
    expect(tw.coaching_cue).toBe('Band at ankle anchored to side. On hands and knees. Turn your foot out against the band so your hip turns in. Let band assist return.')
  })
  it('a row with no staged text keeps the shared text', () => {
    const plain = rows.find(r => !byId.has(r.id))!
    expect(withBaseCopy(plain)).toBe(plain)
  })
  it('every shown dose plays sensibly: timed moves have seconds, rep moves have a count, sides only when the text says so', () => {
    const report: string[] = []
    for (const m of shown(after)) {
      const steps = buildSteps([{ id: m.id, name: m.name, dose: m.dose, slot: m.slot, cue: m.cue }])
      const timed = steps[0].seconds != null
      if (m.slot !== 'exercise') expect(timed, `${m.name}: ${m.dose}`).toBe(true)
      if (!timed) expect(m.dose === '' || steps[0].reps != null, m.name).toBe(true)
      expect(steps.some(s => s.side !== null), m.name).toBe(isEachSide(m.dose, m.cue))
      report.push(`${m.name}|${m.dose}|sets ${steps[steps.length - 1].set}|${timed ? steps[0].seconds + 's' : 'reps'}|${steps.some(s => s.side) ? 'sides' : '-'}`)
    }
    expect(report.length).toBe(76)
    expect(shown(after).filter(m => m.dose === '').length).toBe(0) // Quinn b: Cat-Cow and Jefferson Curl now have a dose
  })
})
