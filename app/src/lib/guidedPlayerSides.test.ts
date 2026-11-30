// Bug 2 (Nov 30 2026, Jim iPhone 3:46 PM ET; Asana 1221035561856868): SCM Stretch counted to 0:30 and reset itself,
// and the Switch sides cue never fired (perSide was never set). Each-side rule (Jim 4:00 PM ET): ONLY when the existing
// protocol text (exercises.reps or exercises.coaching_cue) says "each side". Grant 4:21 PM ET: "per side" and "per leg"
// count too (5 more, 41 total); "if unilateral" (Child's Pose Lat Stretch) is still not marked.
import { describe, it, expect, vi } from 'vitest'
import { writeFileSync } from 'node:fs'
vi.mock('../lib/supabase', () => ({ supabase: {} }))
import { groupByJoint } from '../pages/MyProtocol'
import { buildSteps, isEachSide, EACH_SIDE_RE, timedSeconds, onTimerEnd, isSwitchSides, lastStepById, type PlayerMovement } from './guidedPlayer'
import rows from './__fixtures__/baseLibrary-cues-20261130.json'

type Row = { id: string; joint_key: string; exercise_type: string; name: string; sets: number | null; reps: string | null; coaching_cue: string | null; video_url: string | null }
type L = Array<{ id: string; name: string; dose: string; cue: string }>
const lib = groupByJoint(rows as never) as unknown as Record<string, { exercises: L; stretches: L; foam: L }>

describe('each-side flag', () => {
  it('"each side", "per side" or "per leg" in the dose or cue marks it; "if unilateral" does not', () => {
    expect(isEachSide('3 sets x 30 sec each side')).toBe(true)
    expect(isEachSide('3 sets x 10 reps', 'Hold, then do each side.')).toBe(true)
    expect(isEachSide('60-90 sec per side')).toBe(true)
    expect(isEachSide('30-60 sec per leg')).toBe(true)
    expect(isEachSide('3-5 reps each direction per side daily')).toBe(true)
    expect(isEachSide('3 x 30 sec per leg (90 sec total)')).toBe(true)
    expect(isEachSide('60 sec per sides')).toBe(false)
    expect(isEachSide('60-90 sec (30-45 sec each side if unilateral) daily')).toBe(false)
    expect(isEachSide('3 sets x 30 sec')).toBe(false)
    expect(isEachSide(null, null)).toBe(false)
  })
  it('SCM Stretch (live row) is each-side: 3 sets x Side 1 / Side 2 of 30 s, Switch sides between', () => {
    const scm = (rows as Row[]).find(r => r.name === 'SCM (Sternocleidomastoid) Stretch')!
    expect(scm.reps).toBe('30 sec each side')
    const rx = lib.cervical_ext.stretches.find(s => s.name === scm.name)!
    expect(rx.dose).toBe('3 sets x 30 sec each side')
    const steps = buildSteps([{ id: rx.id, name: rx.name, dose: rx.dose, slot: 'stretch', cue: rx.cue }])
    expect(steps.map(s => [s.set, s.side, s.seconds])).toEqual([
      [1, 'first', 30], [1, 'second', 30], [2, 'first', 30], [2, 'second', 30], [3, 'first', 30], [3, 'second', 30],
    ])
    expect(isSwitchSides(steps, 0)).toBe(true)
    expect(isSwitchSides(steps, 1)).toBe(false)
  })
  it('every Base movement the app can show: marked exactly when its text says "each side" (list written for evidence)', () => {
    const out: Array<{ joint: string; slot: string; id: string; name: string; dose: string; marked: boolean; match: string }> = []
    for (const [joint, p] of Object.entries(lib)) {
      for (const [slot, list] of [['exercise', p.exercises], ['stretch', p.stretches], ['foam', p.foam]] as const) {
        for (const m of list) {
          const steps = buildSteps([{ id: m.id, name: m.name, dose: m.dose, slot, cue: m.cue }])
          const marked = steps.some(s => s.side !== null)
          const hit = (t: string) => EACH_SIDE_RE.exec(t)?.[0].toLowerCase()
          const src = hit(m.dose) ? `exercises.reps: "${(rows as Row[]).find(r => r.id === m.id)!.reps}" (matches "${hit(m.dose)}")` : hit(m.cue) ? `exercises.coaching_cue contains "${hit(m.cue)}"` : ''
          expect(marked, `${joint} ${m.name} ${m.dose}`).toBe(isEachSide(m.dose, m.cue) && (slot === 'exercise' || steps[0].seconds != null))
          if (marked) expect(src, m.name).not.toBe('')
          out.push({ joint, slot, id: m.id, name: m.name, dose: m.dose, marked, match: src })
        }
      }
    }
    const marked = out.filter(o => o.marked)
    expect(marked.filter(o => /each side/i.test(o.match)).length).toBe(36) // Jim 4:00 PM ET list, unchanged
    const perSideOrLeg = marked.filter(o => !/each side/i.test(o.match)).map(o => o.name).sort()
    expect(perSideOrLeg).toEqual([ // Grant 4:21 PM ET: exactly these 5, no others pulled in
      'Adductor/Inner Thigh Foam Roll', 'Calf Foam Roll', 'Lat Foam Roll', 'Posterior Shoulder Release with Lacrosse Ball', 'Standing Hip CARs',
    ])
    expect(marked.length).toBe(41)
    const childs = out.filter(o => /Child's Pose Lat Stretch/.test(o.name))
    expect(childs.length).toBeGreaterThan(0)
    for (const c of childs) expect(c.marked, c.dose).toBe(false)
    if (process.env.EACH_SIDE_OUT) writeFileSync(process.env.EACH_SIDE_OUT, JSON.stringify(out, null, 1))
  })
})

describe('timer parsing for every timed dose shape', () => {
  it('seconds come from the first "N sec" (lower end of a range), never a set count', () => {
    expect(timedSeconds('30 sec each side')).toBe(30)
    expect(timedSeconds('3 x 30 sec per leg (90 sec total)')).toBe(30) // was 3 before
    expect(timedSeconds('60-90 sec (30-45 sec each side if unilateral) daily')).toBe(60)
    expect(timedSeconds('30-60')).toBe(30)
    expect(timedSeconds(null)).toBeNull()
  })
  it('"3 x 30 sec per leg" with no sets column plays 3 sets of 30 s per leg (not one 3 s hold)', () => {
    const steps = buildSteps([{ name: 'Calf Foam Roll', dose: '3 x 30 sec per leg (90 sec total)', slot: 'foam' }])
    expect(steps.map(s => [s.set, s.sets, s.side, s.seconds])).toEqual([
      [1, 3, 'first', 30], [1, 3, 'second', 30], [2, 3, 'first', 30], [2, 3, 'second', 30], [3, 3, 'first', 30], [3, 3, 'second', 30],
    ])
    expect(isSwitchSides(steps, 0)).toBe(true)
  })
  it('"60-90 sec per side" foam rolls and "per side" reps movements get Side 1 / Switch sides / Side 2', () => {
    const roll = buildSteps([{ name: 'Lat Foam Roll', dose: '60-90 sec per side', slot: 'foam' }])
    expect(roll.map(s => [s.side, s.seconds])).toEqual([['first', 60], ['second', 60]])
    expect(onTimerEnd(roll, 0)).toEqual({ kind: 'switch', next: 1 })
    const cars = buildSteps([{ name: 'Standing Hip CARs', dose: '3-5 reps each direction per side daily', slot: 'exercise' }])
    expect(cars.every(s => s.side !== null && s.seconds == null)).toBe(true)
    const childs = buildSteps([{ name: "Child's Pose Lat Stretch", dose: '60-90 sec (30-45 sec each side if unilateral) daily', slot: 'stretch' }])
    expect(childs.every(s => s.side === null)).toBe(true)
  })
  it('every timed Base movement gets a real timer (5 to 600 s)', () => {
    for (const p of Object.values(lib)) for (const [slot, list] of [['stretch', p.stretches], ['foam', p.foam]] as const) for (const m of list) {
      const s = buildSteps([{ name: m.name, dose: m.dose, slot }])
      expect(s.length, m.name).toBeGreaterThan(0)
      for (const st of s) { expect(st.seconds, `${m.name} ${m.dose}`).toBeGreaterThanOrEqual(5); expect(st.seconds!).toBeLessThanOrEqual(600) }
    }
  })
  it('reps movements with "each side" split into Side 1 / Side 2 per set (tap Next), no timer', () => {
    const steps = buildSteps([{ name: 'Banded Lateral Neck Flexion', dose: '3 sets x 10 reps each side', slot: 'exercise' }])
    expect(steps.map(s => [s.set, s.side, s.seconds])).toEqual([
      [1, 'first', null], [1, 'second', null], [2, 'first', null], [2, 'second', null], [3, 'first', null], [3, 'second', null],
    ])
  })
})

describe('what happens at 0:00', () => {
  const mv: PlayerMovement[] = [
    { id: 'a', name: 'SCM', dose: '2 sets x 30 sec each side', slot: 'stretch' },
    { id: 'b', name: 'Roll', dose: '60-90 sec', slot: 'foam' },
  ]
  const steps = buildSteps(mv)
  it('side 1 -> switch; side 2 -> done (next set); last step -> finished. Never the same step again', () => {
    expect(onTimerEnd(steps, 0)).toEqual({ kind: 'switch', next: 1 })
    expect(onTimerEnd(steps, 1)).toEqual({ kind: 'done', next: 2 })
    expect(onTimerEnd(steps, 3)).toEqual({ kind: 'done', next: 4 })
    expect(onTimerEnd(steps, 4)).toEqual({ kind: 'finished' })
    for (let k = 0; k < steps.length; k++) { const e = onTimerEnd(steps, k); if (e.kind !== 'finished') expect(e.next).toBe(k + 1) }
  })
  it('last step of each movement id', () => {
    expect([...lastStepById(steps, mv).entries()]).toEqual([[3, 'a'], [4, 'b']])
  })
})
