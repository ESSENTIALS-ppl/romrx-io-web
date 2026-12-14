import { describe, it, expect } from 'vitest'
import { localDayRange, uniqueIds, checkedIds, allChecked, missingIds, completionRows, fetchDoneIds, insertDone, deleteDone, deleteDay } from './todayCompletions'
import { fakeSupabase, newStore } from '../test/fakeSupabase'

describe('today completions helpers (bug 4)', () => {
  it('local day range is [local midnight, next local midnight)', () => {
    const r = localDayRange('2026-11-30')
    expect(new Date(r.start).getDate()).toBe(30); expect(new Date(r.start).getHours()).toBe(0)
    expect(new Date(r.end).getTime() - new Date(r.start).getTime()).toBe(24 * 3600 * 1000)
  })
  it('checked = row exists OR the day is done; all checked; missing rows only', () => {
    const ids = ['a', 'b', 'c', 'a']
    expect(uniqueIds(ids)).toEqual(['a', 'b', 'c'])
    expect([...checkedIds(ids, new Set(['b']), false)]).toEqual(['b'])
    expect([...checkedIds(ids, new Set(), true)]).toEqual(['a', 'b', 'c'])
    expect(allChecked(ids, new Set(['a', 'b']), false)).toBe(false)
    expect(allChecked(ids, new Set(['a', 'b', 'c']), false)).toBe(true)
    expect(allChecked([], new Set(), false)).toBe(false)
    expect(missingIds(ids, new Set(['b']))).toEqual(['a', 'c'])
  })
  it('round trip through the store: insert, read today only, delete one, delete day', async () => {
    const s = newStore(); const db = fakeSupabase(s)
    const now = new Date(2026, 10, 30, 15, 46)
    await insertDone(db, completionRows('u1', 'as1', 'cervical_ext', ['a', 'b'], now))
    await insertDone(db, completionRows('u1', 'as1', 'cervical_ext', ['c'], new Date(2026, 10, 29, 12)))
    await insertDone(db, completionRows('u2', null, null, ['a'], now))
    expect([...(await fetchDoneIds(db, 'u1', '2026-11-30'))!].sort()).toEqual(['a', 'b'])
    await deleteDone(db, 'u1', 'a', '2026-11-30')
    expect([...(await fetchDoneIds(db, 'u1', '2026-11-30'))!]).toEqual(['b'])
    expect([...(await fetchDoneIds(db, 'u2', '2026-11-30'))!]).toEqual(['a'])
    s.protocol_sessions.push({ user_id: 'u1', session_date: '2026-11-30' })
    await deleteDay(db, 'u1', '2026-11-30')
    expect(s.protocol_sessions).toEqual([])
  })
})
