// Base exercise directions (Grant 5:09 PM, Jim 5:11 PM, Grant 5:17 PM ET, Nov 30 2026).
// Where the Base app reads the exercise library from, and the preview-only overlay of the staged Base text.
//
// - Today (flags unset): reads public.exercises exactly as before. Nothing changes.
// - VITE_EXERCISES_SOURCE=exercises_base: reads the Base view the UNAPPLIED server migration
//   20261130230000_base_exercise_directions creates (romrxbjj-v2 branch feat/exercise-directions-20261130). Use only
//   after that migration is applied on Jim's yes.
// - VITE_DIRECTIONS_PREVIEW=staging-20261130-v5: DRAFT PREVIEW ONLY. Reads public.exercises as today and swaps in the
//   staged Base text in the browser (same rules as the exercises_base view). No database writes, ever.
// The BJJ app is a different app and never loads this file.
import staging from '../data/base-directions-staging-20261130-v5.json'

export type LibraryRow = {
  id: string
  joint_key: string
  exercise_type: string
  name: string
  sets: number | null
  reps: string | null
  coaching_cue: string | null
  video_url: string | null
  sports?: string[] | null
}

type StagedRow = {
  exercise_id: string
  text_override: boolean
  in_base_library: boolean
  coaching_cue: string | null
  sets: number | null
  reps: string | null
  /** Jim #3 (Nov 30 2026 5:13 PM CT): the 8 low back moves are not in Base at all (left out of every Base read). */
  removed_from_base?: boolean
}

export const PREVIEW_ID = 'staging-20261130-v5'
// Read import.meta.env.VITE_* directly so Vite inlines them; with the preview flag off the staged rows are dropped
// from the bundle (checked on the build: no staged-only text in a flag-off bundle).
export const DIRECTIONS_PREVIEW = import.meta.env.VITE_DIRECTIONS_PREVIEW === 'staging-20261130-v5'
// Decision 5 (Jim approved, Dec 27 2026): default Base library to exercises_base (135 rows, 0 low-back, 0 rehabbing).
export const EXERCISES_TABLE: 'exercises' | 'exercises_base' =
  !DIRECTIONS_PREVIEW && import.meta.env.VITE_EXERCISES_SOURCE !== 'exercises' ? 'exercises_base' : 'exercises'

const STAGED: ReadonlyMap<string, StagedRow> = new Map(
  import.meta.env.VITE_DIRECTIONS_PREVIEW === 'staging-20261130-v5' || import.meta.env.MODE === 'test'
    ? (staging as { rows: StagedRow[] }).rows.map(r => [r.exercise_id, r] as const)
    : [],
)

/** One row as the exercises_base view returns it: Base text where staged, shared text otherwise; retired rows lose 'general'. */
export function withBaseCopy<T extends LibraryRow>(row: T, staged: ReadonlyMap<string, StagedRow> = STAGED): T {
  const s = staged.get(row.id)
  if (!s) return row
  const out: T = { ...row }
  if (s.text_override) {
    out.sets = s.sets
    out.reps = s.reps
    out.coaching_cue = s.coaching_cue
  }
  if (!s.in_base_library && Array.isArray(row.sports)) out.sports = row.sports.filter(x => x !== 'general')
  return out
}

/**
 * Rows as the Base app should see them. libraryQuery = the read filtered to sports 'general' (a retired row drops
 * out, as it would from the view); false for the read by saved protocol ids (those keep every row, with Base text).
 * A row removed from Base (Jim #3: the low back moves) is left out of both reads, as the exercises_base view does.
 */
export function baseRows<T extends LibraryRow>(rows: readonly T[], libraryQuery: boolean, on: boolean = DIRECTIONS_PREVIEW): T[] {
  if (!on) return rows as T[]
  const mapped = rows.filter(r => !STAGED.get(r.id)?.removed_from_base).map(r => withBaseCopy(r))
  return libraryQuery ? mapped.filter(r => !Array.isArray(r.sports) || r.sports.includes('general')) : mapped
}
