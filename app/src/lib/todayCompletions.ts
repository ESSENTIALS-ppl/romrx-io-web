/**
 * One source of truth for today's movement checkmarks and "Completed today" (Nov 30 2026, Jim iPhone 3:46-3:51 PM ET:
 * Mark Today Complete showed "Completed today" while all six movement circles stayed empty).
 *
 * Stored in the existing tables, no schema change (live schema read Nov 30 2026):
 * - The day is done  <=> a protocol_sessions row for (user, local session_date). Unchanged from P1-05.
 * - A movement is done <=> a protocol_completions row for (user, exercise_id) whose completed_at falls on today's local
 *   day. Same row shape the P1-22 writer (41b947e7) already inserts (protocol_session_id null). RLS completions_own
 *   (FOR ALL, user_id = auth.uid()) lets the signed-in user read, insert and delete only their own rows.
 * - A circle shows checked when its row exists OR the day is done (so an older day-only mark still shows every
 *   movement checked).
 * Rules: Mark Today Complete writes a row for every unchecked movement, then the day. Finishing a movement in the player
 * or tapping its circle writes its row; when every movement is checked the day is written. Unchecking a movement
 * deletes its rows for today and, if the day was done, the day row too (the other movements keep their checks).
 * Both the Today card and the player read and write through these helpers, so a reload or another device shows the
 * same state.
 */
import { localDateIso } from './localDate'

/** [start, end) of a local calendar day as ISO timestamps, for a completed_at range query. */
export function localDayRange(iso: string): { start: string; end: string } {
  const [y, m, d] = iso.split('-').map(Number)
  const start = new Date(y, m - 1, d, 0, 0, 0, 0)
  const end = new Date(y, m - 1, d + 1, 0, 0, 0, 0)
  return { start: start.toISOString(), end: end.toISOString() }
}

/** Unique movement ids in Today card order (Full can repeat a movement for round 2). */
export function uniqueIds(ids: ReadonlyArray<string | null | undefined>): string[] {
  const out: string[] = []
  for (const id of ids) if (id && !out.includes(id)) out.push(id)
  return out
}

/** Which circles show checked. */
export function checkedIds(movementIds: readonly string[], doneIds: ReadonlySet<string>, dayDone: boolean): Set<string> {
  return new Set(movementIds.filter((id) => dayDone || doneIds.has(id)))
}

export function allChecked(movementIds: readonly string[], doneIds: ReadonlySet<string>, dayDone: boolean): boolean {
  const ids = uniqueIds(movementIds)
  return ids.length > 0 && ids.every((id) => dayDone || doneIds.has(id))
}

/** Rows to insert so that every movement in `ids` has a row today (skips ones that already do). */
export function missingIds(ids: readonly string[], doneIds: ReadonlySet<string>): string[] {
  return uniqueIds(ids).filter((id) => !doneIds.has(id))
}

export type CompletionRow = {
  user_id: string
  assessment_id: string | null
  exercise_id: string
  joint: string | null
  completed_at: string
}
export function completionRows(userId: string, assessmentId: string | null | undefined, joint: string | null, ids: readonly string[], now: Date = new Date()): CompletionRow[] {
  return ids.map((id) => ({ user_id: userId, assessment_id: assessmentId ?? null, exercise_id: id, joint, completed_at: now.toISOString() }))
}

/** Minimal surface of the supabase client these helpers use (so tests can pass a fake). */
type Res<T> = PromiseLike<{ data: T | null; error: { message: string; code?: string } | null }>
export interface CompletionsDb {
  from(table: string): any // eslint-disable-line @typescript-eslint/no-explicit-any
}

/** Exercise ids with a completion row on the local day `iso`. */
export async function fetchDoneIds(db: CompletionsDb, userId: string, iso: string = localDateIso()): Promise<Set<string> | null> {
  const { start, end } = localDayRange(iso)
  const { data, error } = await (db.from('protocol_completions')
    .select('exercise_id')
    .eq('user_id', userId)
    .gte('completed_at', start)
    .lt('completed_at', end)
    .not('exercise_id', 'is', null) as Res<Array<{ exercise_id: string | null }>>)
  if (error || !data) return null
  return new Set(data.map((r) => r.exercise_id).filter((x): x is string => !!x))
}

export async function insertDone(db: CompletionsDb, rows: CompletionRow[]): Promise<boolean> {
  if (rows.length === 0) return true
  const { error } = await (db.from('protocol_completions').insert(rows) as Res<unknown>)
  if (error) console.error('protocol_completions insert failed:', error.message)
  return !error
}

export async function deleteDone(db: CompletionsDb, userId: string, exerciseId: string, iso: string): Promise<boolean> {
  const { start, end } = localDayRange(iso)
  const { error } = await (db.from('protocol_completions').delete()
    .eq('user_id', userId)
    .eq('exercise_id', exerciseId)
    .gte('completed_at', start)
    .lt('completed_at', end) as Res<unknown>)
  if (error) console.error('protocol_completions delete failed:', error.message)
  return !error
}

export async function deleteDay(db: CompletionsDb, userId: string, iso: string): Promise<boolean> {
  const { error } = await (db.from('protocol_sessions').delete().eq('user_id', userId).eq('session_date', iso) as Res<unknown>)
  if (error) console.error('protocol_sessions delete failed:', error.message)
  return !error
}
