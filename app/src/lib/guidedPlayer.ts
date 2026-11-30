// P1-20 (Base engagement): guided follow-along player for today's movements: timer, switch-sides cue, next up.
// Steps come from today's movements in Today card order (exercise, stretch, foam roll) and the dose string the card
// already builds ("3 sets x 30-60" or a bare reps value). The exercises table stores bare numbers, so the unit comes
// from the slot: stretch and foam roll are seconds (timed), the exercise is reps (tap when done).
// Sides (Nov 30 2026): a movement plays Side 1 and Side 2 (Switch sides cue between) when perSide === true or, with
// perSide undefined, when its dose or approved cue says "each side" (isEachSide). No DB column needed.
// A timed range and a sets range use the lower number (Grant 5:09 PM ET Nov 30 2026); no sets value means 1 set.
// A hold in the exercise slot (time, no "rep") is timed too (isTimedHold).
// Words: Stacy's STACY-P1-JULES-SLOTS-WORDS-20261115-2138.md, byte-exact (Jim yes pending). One `start` key, 'Start', for
// both the Today card open button and the timer button: confirmed final in her addendum
// STACY-P1-JULES-SLOTS-WORDS-ADDENDUM-20261115-2157.md ("Keep the single key. start: Start").
// The player screen shows the existing approved STOP_LINE (lib/stopLine.ts), not new words.
export type PlayerCopy = {
  start: string
  pause: string
  resume: string
  next: string
  back: string
  close: string
  setLine: (set: number, sets: number) => string
  side: (which: 'first' | 'second') => string
  switchSides: string
  repsLine: (reps: string) => string
  nextUp: (name: string) => string
  lastStep: string
  doneTitle: string
  markComplete: string
}
export const PLAYER_COPY: PlayerCopy | null = {
  start: 'Start',
  pause: 'Pause',
  resume: 'Resume',
  next: 'Next',
  back: 'Back',
  close: 'Close',
  setLine: (set, sets) => `Set ${set} of ${sets}`,
  side: (which) => (which === 'first' ? 'Side 1' : 'Side 2'),
  switchSides: 'Switch sides',
  repsLine: (reps) => {
    const r = reps.trim()
    return /\d$/.test(r) ? `${r.replace(/\s*-\s*/, ' to ')} reps` : r
  },
  nextUp: (name) => `Next up: ${name}`,
  lastStep: 'Last movement for today',
  doneTitle: 'That\'s all of today\'s movements.',
  markComplete: 'Mark today complete',
}

export type MovementSlot = 'exercise' | 'stretch' | 'foam'
export const TODAY_SLOTS: readonly MovementSlot[] = ['exercise', 'stretch', 'foam']

export type PlayerStep = {
  movementIndex: number
  name: string
  set: number
  sets: number
  side: 'first' | 'second' | null
  seconds: number | null
  reps: string | null
}

// Grant 5:09 PM ET Nov 30 2026: a sets range plays the LOWER number ("2-3 sets x 30 sec" = 2 sets, "3-5 sets" = 3).
export function parseDose(dose: string): { sets: number; reps: string | null } {
  const m = /^(\d+)(?:\s*-\s*\d+)? sets x (.+)$/.exec(dose.trim())
  if (m) return { sets: Math.max(1, Number(m[1])), reps: m[2].trim() || null }
  const reps = dose.trim()
  return { sets: 1, reps: reps || null }
}

/** Lower number of "30-60", "45", "30-". null when there is no number. */
export function lowerSeconds(reps: string | null): number | null {
  if (!reps) return null
  const m = /(\d+)/.exec(reps)
  if (!m) return null
  const n = Number(m[1])
  return n > 0 && n <= 600 ? n : null
}

// Nov 30 2026 (Jim iPhone 3:46 PM ET): the exercises table writes the unit and the side into the reps text
// ("30 sec each side", "3 x 30 sec per leg (90 sec total)", "60-90 sec (30-45 sec each side if unilateral) daily").
// The player reads seconds from the first "N sec" (lower end of a range) and plays Side 1 / Side 2 only when the
// text says each side, per side or per leg (isEachSide). "if unilateral" is a maybe, so it stays one block.
/**
 * Seconds for a timed movement: the first "N sec" / "N-M sec" (lower number), else the bare lower number.
 * Nov 30 2026 (Grant 5:09 PM ET): minutes count too ("2-3 min hold" = 120 sec, the lower number).
 */
export function timedSeconds(reps: string | null): number | null {
  if (!reps) return null
  const m = /(\d+)\s*(?:-\s*\d+\s*)?(min(?:ute)?s?\b|sec|second|s\b)/i.exec(reps)
  if (m) {
    const n = Number(m[1]) * (/^min/i.test(m[2]) ? 60 : 1)
    return n > 0 && n <= 600 ? n : null
  }
  return lowerSeconds(reps)
}

/**
 * A hold in the exercise slot (Kettlebell Arm Bar "20-30 sec each side", Prone Sphinx Hold "2-3 min hold") gets the
 * timer too (Grant 5:09 PM ET Nov 30 2026). Rule, not ids: the dose has a time (sec / min) and never says "rep".
 */
export function isTimedHold(reps: string | null): boolean {
  if (!reps || /\brep/i.test(reps)) return false
  return /\d\s*(?:-\s*\d+\s*)?(?:min(?:ute)?s?\b|secs?\b|seconds?\b|s\b)/i.test(reps)
}

/** Text that means "do it on both sides": "each side" (Jim 4:00 PM ET), plus "per side" / "per leg" (Grant 4:21 PM ET). */
export const EACH_SIDE_RE = /\b(?:each side|per side|per leg)\b/i
/** "if unilateral" is a maybe (Child's Pose Lat Stretch), never a mark (Grant 4:21 PM ET: do NOT mark it). */
export const MAYBE_SIDE_RE = /\bif unilateral\b/i

/**
 * Each-side flag. Rule, not ids: a movement is each-side when its existing protocol text (exercises.reps, the dose
 * text, or exercises.coaching_cue) says "each side", "per side" or "per leg", and that text does not say "if unilateral".
 * Nov 30 2026: 36 Base movements by "each side" (Jim 4:00 PM ET) + 5 by "per side" / "per leg" (Grant 4:21 PM ET) = 41.
 */
export function isEachSide(dose: string | null | undefined, cue?: string | null): boolean {
  const says = (t: string | null | undefined) => !!t && EACH_SIDE_RE.test(t) && !MAYBE_SIDE_RE.test(t)
  return says(dose) || says(cue)
}

/** Sets written as "3 x 30 sec ..." when the sets column is empty (the dose is then the bare reps text). */
function setsFromTimedText(reps: string | null): number | null {
  if (!reps) return null
  const m = /^(\d+)(?:\s*-\s*\d+)?\s*x\s*\d+\s*(?:sec|second)/i.exec(reps.trim())
  return m ? Math.max(1, Math.min(10, Number(m[1]))) : null
}

export type PlayerMovement = {
  /** exercises.id, used to check the movement off when it is finished. */
  id?: string
  name: string
  dose: string
  slot: MovementSlot
  /** Undefined: read from the dose and cue text (isEachSide). */
  perSide?: boolean
  /** exercises.coaching_cue, the same approved text the Today card shows under "How to do it". */
  cue?: string
  /** exercises.video_url, when there is a clip. */
  videoUrl?: string | null
}

export function buildSteps(movements: ReadonlyArray<PlayerMovement>): PlayerStep[] {
  const steps: PlayerStep[] = []
  movements.forEach((m, movementIndex) => {
    const parsed = parseDose(m.dose)
    const timed = m.slot !== 'exercise' || isTimedHold(parsed.reps)
    const seconds = timed ? timedSeconds(parsed.reps) : null
    const sets = timed && parsed.sets === 1 ? (setsFromTimedText(parsed.reps) ?? 1) : parsed.sets
    // Timed holds and reps movements alike: Side 1, Switch sides, Side 2, for every set.
    const perSide = (timed ? seconds != null : true) && (m.perSide ?? isEachSide(m.dose, m.cue))
    const sides: Array<'first' | 'second' | null> = perSide ? ['first', 'second'] : [null]
    for (let set = 1; set <= sets; set++) {
      for (const side of sides) {
        steps.push({ movementIndex, name: m.name, set, sets, side, seconds, reps: timed ? null : parsed.reps })
      }
    }
  })
  return steps
}

/** What happens when a step's timer reaches 0:00. Never restarts the same step. */
export type TimerEnd =
  | { kind: 'switch'; next: number } // side 1 done: show Switch sides, then side 2 runs
  | { kind: 'done'; next: number } // hold on Done, then move to the next set or movement (stopped, not running)
  | { kind: 'finished' } // last step of the session
export function onTimerEnd(steps: readonly PlayerStep[], i: number): TimerEnd {
  if (isSwitchSides(steps, i)) return { kind: 'switch', next: i + 1 }
  if (i + 1 >= steps.length) return { kind: 'finished' }
  return { kind: 'done', next: i + 1 }
}

/** Index of the last step of each movement id (the player checks a movement off once it passes that step). */
export function lastStepById(steps: readonly PlayerStep[], movements: ReadonlyArray<PlayerMovement>): Map<number, string> {
  const last = new Map<string, number>()
  steps.forEach((s, idx) => { const id = movements[s.movementIndex]?.id; if (id) last.set(id, idx) })
  const out = new Map<number, string>()
  for (const [id, idx] of last) out.set(idx, id)
  return out
}

/** Seconds left at which the 3-2-1 beep plays. */
export const COUNTDOWN_BEEPS: readonly number[] = [3, 2, 1]
/** How long Switch sides shows before side 2 starts, and how long Done shows before the next set or movement. */
export const SWITCH_PAUSE_MS = 3000
export const DONE_HOLD_MS = 2000

/**
 * Nov 30 2026 player additions. Labels only, no instructional text: the how-to is the movement's own approved
 * exercises.coaching_cue under the label the Today card already uses ("How to do it"), and the clip link uses the
 * Today card's "Watch demo". New words for Vera: done, soundOn, soundOff.
 */
export const PLAYER_EXTRA_COPY = {
  howTo: 'How to do it',
  watchDemo: 'Watch demo',
  done: 'Done',
  soundOn: 'Sound on',
  soundOff: 'Sound off',
} as const

/** Show the switch-sides cue when the next step is the same movement and set, second side. */
export function isSwitchSides(steps: readonly PlayerStep[], i: number): boolean {
  const a = steps[i], b = steps[i + 1]
  return !!a && !!b && a.movementIndex === b.movementIndex && a.set === b.set && a.side === 'first' && b.side === 'second'
}

/** Name for "next up": the next step that is a different movement, or null on the last movement. */
export function nextUpName(steps: readonly PlayerStep[], i: number): string | null {
  const cur = steps[i]
  if (!cur) return null
  for (let j = i + 1; j < steps.length; j++) if (steps[j].movementIndex !== cur.movementIndex) return steps[j].name
  return null
}

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
