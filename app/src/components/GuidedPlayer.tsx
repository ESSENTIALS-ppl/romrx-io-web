// P1-20: full-screen guided follow-along for today's movements. Only mounted when PLAYER_COPY has words.
// Nov 30 2026 (Jim iPhone 3:46 PM ET): how-to under the name (the movement's own approved cue, tap to expand, clip if
// any); the timer counts down to 0:00 and stops (never restarts itself); each-side holds show Switch sides and run
// side 2; start tone, 3-2-1 beeps, end tone and vibration where supported, with a saved mute toggle; finishing a
// movement checks it off on the Today card (same records, lib/todayCompletions.ts).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { X, Volume2, VolumeX, CheckCircle2 } from 'lucide-react'
import { track } from '../lib/track'
import { STOP_LINE } from '../lib/stopLine'
import {
  type PlayerCopy, type PlayerStep, type PlayerMovement, buildSteps, isSwitchSides, nextUpName, formatClock,
  onTimerEnd, lastStepById, COUNTDOWN_BEEPS, SWITCH_PAUSE_MS, DONE_HOLD_MS, PLAYER_EXTRA_COPY,
} from '../lib/guidedPlayer'
import { playerCue, readPlayerMuted, writePlayerMuted, unlockPlayerAudio, type PlayerCue } from '../lib/playerSound'
import { DisclosureChevron } from './DisclosureChevron'

type Phase = 'ready' | 'running' | 'paused' | 'switch' | 'done'

const isClipFile = (url: string) => /\.(mp4|mov|m4v|webm)(\?|#|$)/i.test(url)

export function GuidedPlayer({ copy, movements, completedToday, onMarkComplete, onMovementDone, onClose, extra = PLAYER_EXTRA_COPY }: {
  copy: PlayerCopy
  movements: PlayerMovement[]
  completedToday: boolean
  onMarkComplete: () => void
  /** Called with exercises.id once the player passes that movement's last step. */
  onMovementDone?: (id: string) => void
  onClose: () => void
  extra?: typeof PLAYER_EXTRA_COPY
}) {
  const steps = useMemo<PlayerStep[]>(() => buildSteps(movements), [movements])
  const lastStep = useMemo(() => lastStepById(steps, movements), [steps, movements])
  const [i, setI] = useState(0)
  const [left, setLeft] = useState<number | null>(steps[0]?.seconds ?? null)
  const [phase, setPhase] = useState<Phase>('ready')
  const [cue, setCue] = useState(false)
  const [howToOpen, setHowToOpen] = useState(false)
  const [muted, setMuted] = useState<boolean>(() => readPlayerMuted())
  const done = i >= steps.length
  const step = steps[i]
  const movement = step ? movements[step.movementIndex] : undefined

  const endAt = useRef<number | null>(null)
  const pending = useRef<number | null>(null)
  const lastBeep = useRef<number | null>(null)
  const mutedRef = useRef(muted)
  mutedRef.current = muted
  const sound = useCallback((k: PlayerCue) => { playerCue(k, mutedRef.current) }, [])

  useEffect(() => { track('player_opened', { steps: steps.length }) }, [steps.length])
  useEffect(() => () => { if (pending.current) window.clearTimeout(pending.current) }, [])

  const clearPending = () => { if (pending.current) { window.clearTimeout(pending.current); pending.current = null } }

  /** Leaving step `from` forward: check the movement off if that was its last step. */
  const passed = useCallback((from: number) => {
    const id = lastStep.get(from)
    if (id && onMovementDone) onMovementDone(id)
  }, [lastStep, onMovementDone])

  /** Move to step n, stopped (a timer only starts on Start, or on its own for side 2). */
  const moveTo = useCallback((n: number, from: number) => {
    const next = Math.max(0, Math.min(steps.length, n))
    if (next > from) for (let k = from; k < next; k++) passed(k)
    setI(next)
    setLeft(steps[next]?.seconds ?? null)
    setPhase('ready')
    endAt.current = null
    lastBeep.current = null
    setHowToOpen(false)
    if (next >= steps.length) track('player_finished', { steps: steps.length })
  }, [steps, passed])

  const go = (n: number) => {
    clearPending()
    // Next from Side 1 to Side 2 (reps movements, or a skipped hold): show Switch sides for a moment.
    const sw = isSwitchSides(steps, i) && n === i + 1
    setCue(sw)
    moveTo(n, i)
    if (sw) pending.current = window.setTimeout(() => { pending.current = null; setCue(false) }, SWITCH_PAUSE_MS)
  }

  const startTimer = useCallback((secs: number) => {
    endAt.current = Date.now() + secs * 1000
    lastBeep.current = null
    setLeft(secs)
    setPhase('running')
    sound('start')
  }, [sound])

  const onStartTap = () => {
    unlockPlayerAudio() // iOS: inside the tap, before anything async
    if (!step || step.seconds == null) return
    if (phase === 'running') {
      setPhase('paused')
      endAt.current = null
      return
    }
    clearPending()
    setCue(false)
    startTimer(left != null && left > 0 ? left : step.seconds)
  }

  // Tick: wall clock based (iOS throttles intervals), stops at 0:00.
  useEffect(() => {
    if (phase !== 'running') return
    const id = window.setInterval(() => {
      if (endAt.current == null) return
      const remaining = Math.max(0, Math.ceil((endAt.current - Date.now()) / 1000))
      setLeft(remaining)
      if (remaining > 0 && COUNTDOWN_BEEPS.includes(remaining) && lastBeep.current !== remaining) {
        lastBeep.current = remaining
        sound('tick')
      }
      if (remaining <= 0) {
        window.clearInterval(id)
        endAt.current = null
        sound('end')
        const end = onTimerEnd(steps, i)
        if (end.kind === 'switch') {
          // Side 1 done: Switch sides, then side 2 runs by itself after a short pause.
          setCue(true)
          setI(end.next)
          setLeft(steps[end.next].seconds)
          setPhase('switch')
          pending.current = window.setTimeout(() => {
            pending.current = null
            setCue(false)
            const s = steps[end.next].seconds
            if (s != null) startTimer(s)
          }, SWITCH_PAUSE_MS)
        } else {
          // Last side or a one-block hold: stop on Done, then move on (stopped). Never restarts this step.
          setPhase('done')
          const from = i
          const to = end.kind === 'done' ? end.next : steps.length
          pending.current = window.setTimeout(() => { pending.current = null; moveTo(to, from) }, DONE_HOLD_MS)
        }
      }
    }, 200)
    return () => window.clearInterval(id)
  }, [phase, i, steps, sound, startTimer, moveTo])

  const toggleMute = () => {
    unlockPlayerAudio()
    const m = !muted
    setMuted(m)
    writePlayerMuted(m)
  }

  const upNext = step ? nextUpName(steps, i) : null
  const mainLabel = phase === 'running' ? copy.pause : (left === step?.seconds || phase === 'switch') ? copy.start : copy.resume

  return (
    <div className="fixed inset-0 z-50 bg-cobalt-ink text-white flex flex-col overflow-y-auto" role="dialog" aria-modal="true" data-testid="guided-player">
      <div className="flex justify-between items-center p-4">
        <button type="button" onClick={toggleMute} aria-pressed={muted} data-testid="player-mute"
          className="flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-semibold hover:bg-white/10">
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
          <span>{muted ? extra.soundOff : extra.soundOn}</span>
        </button>
        <button type="button" onClick={onClose} aria-label={copy.close} className="p-2 rounded-full hover:bg-white/10"><X size={22} /></button>
      </div>
      <div className="flex-1 flex flex-col items-center justify-center px-6 text-center gap-4">
        {done ? (
          <>
            <h2 className="text-2xl font-bold">{copy.doneTitle}</h2>
            {!completedToday && (
              <button type="button" onClick={() => { onMarkComplete(); onClose() }} className="rounded-xl bg-white text-cobalt-ink font-bold px-6 py-3.5">{copy.markComplete}</button>
            )}
          </>
        ) : (
          <>
            {cue && <p className="text-lg font-bold text-amber-300" role="status" data-testid="switch-sides">{copy.switchSides}</p>}
            <p className="text-xs uppercase tracking-widest text-white/60">{copy.setLine(step.set, step.sets)}{step.side ? ` · ${copy.side(step.side)}` : ''}</p>
            <h2 className="text-2xl font-bold leading-tight">{step.name}</h2>
            {(movement?.cue || movement?.videoUrl) && (
              <div className="w-full max-w-sm" data-testid="player-howto">
                <button type="button" onClick={() => setHowToOpen(o => !o)} aria-expanded={howToOpen}
                  className="mx-auto flex items-center gap-1 text-sm font-semibold text-white/80 underline-offset-2 hover:underline">
                  {extra.howTo}
                  <DisclosureChevron open={howToOpen} />
                </button>
                {howToOpen && (
                  // Nov 30 2026 (Grant 5:09 PM ET, iPhone 14): a long how-to (the neck cards) scrolls inside its own box so the
                  // timer and Next stay on screen.
                  <div className="mt-2 space-y-2 text-left max-h-[30vh] overflow-y-auto overscroll-contain pr-1" data-testid="player-howto-body">
                    {movement.cue && <p className="text-sm text-white/85 leading-relaxed whitespace-pre-line" data-testid="player-cue">{movement.cue}</p>}
                    {movement.videoUrl && (isClipFile(movement.videoUrl)
                      ? <video src={movement.videoUrl} controls playsInline preload="none" aria-label={step.name} className="w-full aspect-square rounded-card bg-black object-cover" />
                      : <a href={movement.videoUrl} target="_blank" rel="noreferrer" className="text-sm font-semibold underline underline-offset-2">{extra.watchDemo}</a>)}
                  </div>
                )}
              </div>
            )}
            {step.seconds != null
              ? <p className="text-6xl font-bold tabular-nums" aria-live="polite" data-testid="player-clock">{formatClock(left ?? step.seconds)}</p>
              : step.reps && <p className="text-xl font-semibold">{copy.repsLine(step.reps)}</p>}
            {step.seconds != null && (phase === 'done'
              ? <p className="flex items-center gap-2 text-xl font-bold text-green-300" role="status" data-testid="player-done"><CheckCircle2 size={22} />{extra.done}</p>
              : (
                <button type="button" onClick={onStartTap} data-testid="player-start" className="rounded-xl bg-white text-cobalt-ink font-bold px-8 py-3">
                  {mainLabel}
                </button>
              ))}
            <p className="text-sm text-white/70 mt-2">{upNext ? copy.nextUp(upNext) : copy.lastStep}</p>
            {/* Approved safety line, same constant as every assessment step */}
            <p className="text-sm font-semibold text-amber-200 mt-3" data-stop-line>{STOP_LINE}</p>
          </>
        )}
      </div>
      {!done && (
        <div className="sticky bottom-0 flex gap-3 p-4 bg-cobalt-ink">
          <button type="button" onClick={() => go(i - 1)} disabled={i === 0} className="flex-1 rounded-xl border border-white/30 py-3 font-semibold disabled:opacity-40">{copy.back}</button>
          <button type="button" onClick={() => go(i + 1)} className="flex-1 rounded-xl bg-white text-cobalt-ink py-3 font-bold">{copy.next}</button>
        </div>
      )}
    </div>
  )
}

