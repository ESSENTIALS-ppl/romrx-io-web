import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Lock, Crosshair, X } from 'lucide-react'
import { cn } from '../lib/cn'
import { averageQuats, tiltDeltaDeg, type Quat } from '../lib/orientation'
import { gateReading, type DirectionSpec } from '../lib/meterDirection'
import { initialFallback, stepFallback, type FallbackState } from '../lib/meterFallback'
import { initialLock, meterValueToUse, nextPeak, stepLock, type LockState } from '../lib/meterLock'
import { getSensorSnapshot, latestQuat, latestRaw, recentQuats, startSensor, subscribeSensor } from '../lib/meterSensor'
import { countdownPlan, playLockDing, playMeterTone, unlockMeterAudio } from '../lib/meterAudio'
import { METER_COPY as C, isInAppBrowser } from '../lib/meterCopy'

const TICK_MS = 50
/** How long the big GO stays up after zero is set before the live number shows. */
const GO_SHOW_MS = 800
const showDebug = () => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('debug') === '1'

interface View { angle: number | null; peak: number | null; locked: boolean; lockVal: number | null; holdFrac: number | null; wrong?: boolean; offer?: number | null }

/**
 * Inline phone meter for one angle field. Same math as the sandbox Jim tested (lib/orientation.ts
 * tiltDeltaDeg: gravity angle since Zero, smooth past 90, no heading drift) and the same lock rule
 * (lib/meterLock.ts). Shows only: side, grip line, Locked badge, big number, hold bar, status, ONE big
 * button (Start until it locks, then Use this number), and small Start / Reset only when useful.
 * The movement name is the screen-reader label only (the step header shows it). Peak and the debug
 * readout show only with ?debug=1 (layout review, Oct 6).
 */
export function PhoneMeter({ movement, sideLabel, grip, notice, onUse, onClose, headerLabel, gripNote, lockedLine, direction }: {
  movement: string
  sideLabel: string
  grip: string
  notice?: string | null
  /** Omitted (standalone ROMeter) = no Use this number button; the locked number just stays on screen. */
  onUse?: (deg: number) => void
  /** Omitted (standalone ROMeter) = no close X. */
  onClose?: () => void
  /** Standalone ROMeter: replaces "Measuring: <side>". */
  headerLabel?: string
  /** Standalone ROMeter: one line under the grip, always visible. */
  gripNote?: string
  /** Standalone ROMeter: replaces the locked status line (which mentions Use this number). */
  lockedLine?: string
  /** Expected movement direction (lib/meterDirection). Wrong way past the margin: no lock, wrong-way message. */
  direction?: DirectionSpec | null
}) {
  const sensor = useSyncExternalStore(subscribeSensor, getSensorSnapshot, getSensorSnapshot)
  const q0 = useRef<Quat | null>(null)
  const lock = useRef<LockState>(initialLock())
  const fb = useRef<FallbackState>(initialFallback())
  const offer = useRef<number | null>(null)
  const peak = useRef<number | null>(null)
  const live = useRef<number | null>(null)
  const [view, setView] = useState<View>({ angle: null, peak: null, locked: false, lockVal: null, holdFrac: null })
  const [countdown, setCountdown] = useState<number | 'GO' | null>(null)
  const [inApp] = useState(() => isInAppBrowser())
  const [zeroed, setZeroed] = useState(false)
  const [debug] = useState(showDebug)
  const [dbg, setDbg] = useState('')

  // One loop: read the latest orientation, update lock + peak, publish what the screen shows.
  useEffect(() => {
    const id = window.setInterval(() => {
      const q = latestQuat()
      if (!q0.current || !q) return
      const v = tiltDeltaDeg(q0.current, q)
      live.current = v
      const { wrong, lockInput, fallbackInput } = gateReading(q0.current, q, v, direction)
      const st = stepLock(lock.current, lockInput, performance.now())
      lock.current = st.state
      const f = stepFallback(fb.current, fallbackInput, performance.now(), st.state.locked)
      fb.current = f.state
      offer.current = f.offer
      if (!wrong) peak.current = nextPeak(peak.current, v, st.state.locked)
      if (st.justLocked) playLockDing()
      const next: View = {
        angle: Math.round(v),
        peak: peak.current == null ? null : Math.round(peak.current),
        locked: st.state.locked,
        lockVal: st.state.lockVal,
        holdFrac: st.holdFrac == null ? null : Math.round(st.holdFrac * 50) / 50,
        wrong: wrong && !st.state.locked,
        offer: f.offer,
      }
      setView(prev => (prev.angle === next.angle && prev.peak === next.peak && prev.locked === next.locked &&
        prev.lockVal === next.lockVal && prev.holdFrac === next.holdFrac && prev.wrong === next.wrong && prev.offer === next.offer) ? prev : next)
      if (debug) {
        const r = latestRaw()
        setDbg(`tilt ${v.toFixed(1)}° · β/γ/α ${r ? `${Math.round(r.b)}/${Math.round(r.g)}/${Math.round(r.a ?? 0)}` : '--'} · samples ${getSensorSnapshot().samples} · hold ${st.holdFrac == null ? '-' : st.holdFrac.toFixed(2)}`)
      }
    }, TICK_MS)
    return () => window.clearInterval(id)
  }, [debug, direction?.axis, direction?.sign])  // eslint-disable-line react-hooks/exhaustive-deps

  const captureZero = () => {
    const qs = recentQuats()
    if (!qs.length) return
    q0.current = averageQuats(qs)
    lock.current = initialLock(); fb.current = initialFallback(); offer.current = null
    peak.current = 0
    live.current = 0
    setZeroed(true)
    setView({ angle: 0, peak: 0, locked: false, lockVal: null, holdFrac: null })
  }

  const timers = useRef<number[]>([])
  const run = useRef(0)                  // bumps on every Start / cancel, so a late tone from an old run never plays
  const clearTimers = () => { timers.current.forEach(t => window.clearTimeout(t)); timers.current = [] }
  useEffect(() => () => { clearTimers(); run.current++ }, [])
  const cancelCountdown = () => { clearTimers(); run.current++; setCountdown(null) }
  // Start = counts down from 5: 5, 4, 3, 2, 1 shown big with a tick each (one second apart), then GO
  // (higher, louder) at 5 s when it zeroes at the start position. Each tone fires from the same timer
  // that changes the number, after re-checking the audio state (lib/meterAudio playMeterTone).
  // While counting there is no zero (q0 null), so nothing can lock.
  const onZero = () => {
    unlockMeterAudio()                   // synchronous, inside the tap: resume + silent buffer + playback session
    cancelCountdown()
    const id = ++run.current
    const wanted = () => run.current === id
    q0.current = null; setZeroed(false)
    lock.current = initialLock(); fb.current = initialFallback(); offer.current = null; peak.current = null; live.current = null
    setView({ angle: null, peak: null, locked: false, lockVal: null, holdFrac: null })
    for (const e of countdownPlan()) {
      const fire = () => {
        if (!wanted()) return
        if (e.show === 'GO') {
          captureZero(); setCountdown('GO')
          timers.current.push(window.setTimeout(() => setCountdown(c => (c === 'GO' ? null : c)), GO_SHOW_MS))
        } else setCountdown(e.show)
        void playMeterTone(e.sound, wanted)
      }
      if (e.at === 0) fire()
      else timers.current.push(window.setTimeout(fire, e.at * 1000))
    }
  }
  const onReset = () => {
    unlockMeterAudio()
    if (typeof countdown === 'number') { cancelCountdown(); return }   // Reset during the countdown cancels it
    if (countdown === 'GO') setCountdown(null)
    lock.current = initialLock(); fb.current = initialFallback(); offer.current = null
    peak.current = live.current
    setView(v => ({ ...v, locked: false, lockVal: null, holdFrac: null, offer: null, wrong: false, peak: live.current == null ? null : Math.round(live.current), angle: live.current == null ? v.angle : Math.round(live.current) }))
  }
  // Use this number only fills a LOCKED reading (Reid, Oct 5: tapping it at GO saved 0°). Not shown from
  // the Start tap, through the countdown, until a lock; Reset unlocks and hides it again. The guard
  // below stays as a second line of defense.
  const onUseClick = () => {
    unlockMeterAudio()
    if (!lock.current.locked && offer.current == null) return
    const v = lock.current.locked ? meterValueToUse(lock.current, null) : offer.current
    if (v != null) onUse?.(v)
  }

  const live_ = sensor.status === 'live'
  const fallback = sensor.status === 'denied' ? (inApp ? C.inApp : C.denied) : sensor.status === 'error' ? C.error
    : (sensor.status === 'nodata' || sensor.status === 'unsupported') ? (inApp ? C.inApp : C.noData) : null
  const counting = typeof countdown === 'number'
  const offered = !view.locked && view.offer != null
  const showUse = !!onUse && (view.locked || offered) && !counting   // standalone ROMeter (no onUse): never shown
  const showReset = zeroed || counting
  const shown = view.locked ? view.lockVal : offered ? view.offer! : view.angle
  const status = counting ? C.zeroCountdown
    : !zeroed ? C.needZero
    : view.locked ? (lockedLine ?? C.locked) : view.wrong ? C.wrongWay : offered ? C.maxReached : (view.holdFrac ?? 0) >= 0.15 ? C.holding : C.live

  return (
    <div data-phone-meter role="group" aria-label={movement} className={cn('rounded-card border bg-white p-4 space-y-3 transition-colors', view.locked ? 'border-2 border-meter-text shadow-md' : 'border-meter-text/20')}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {/* Layout item 6: no movement name here; the step header above already shows it. */}
          <p className="text-[11px] font-bold uppercase tracking-wide text-meter-text">{headerLabel ?? `${C.measuringPrefix}: ${sideLabel}`}</p>
        </div>
        {onClose && <button type="button" onClick={() => { cancelCountdown(); onClose() }} aria-label={C.closeButton}
          className="-mr-2 -my-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-slate-400 hover:text-cobalt-ink hover:bg-surface">
          <X size={18} />
        </button>}
      </div>
      {/* Layout item 8: plain grip line with a small phone icon, no box. Same words. */}
      <p className="flex gap-2 text-sm text-slate-600 leading-snug" data-meter-grip><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-meter-text shrink-0" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2" fill="currentColor" fillOpacity="0.12" /><path d="M10 5h4M11 18h2" /></svg>{grip}</p>
      {gripNote && <p className="pl-6 text-xs text-slate-500 leading-snug" data-grip-note>{gripNote}</p>}
      {notice && <p className="text-xs font-semibold text-meter-text" role="status">{notice}</p>}

      {fallback ? (
        <div className="space-y-2" role="alert">
          <p className="text-sm text-slate-700 bg-surface border border-slate-200 rounded-card px-3 py-2">{fallback}</p>
          {sensor.status !== 'denied' && (
            <button type="button" onClick={() => { void startSensor() }} className="btn-ghost w-full min-h-[44px]">{C.startButton}</button>
          )}
        </div>
      ) : !live_ ? (
        <div className="space-y-2">
          <button type="button" onClick={() => { void startSensor() }} disabled={sensor.status === 'starting'}
            className="btn-meter w-full min-h-[44px] py-2 gap-2">
            <Crosshair size={18} /> {sensor.status === 'starting' ? C.starting : C.startButton}
          </button>
          <p className="text-xs text-slate-500 text-center">{C.startNote}</p>
          <p className="text-xs text-slate-500 text-center" data-sound-line>{C.soundLine}</p>
          {inApp && <p className="text-xs text-slate-700 bg-surface border border-slate-200 rounded-card px-3 py-2" data-inapp-note>{C.inApp}</p>}
        </div>
      ) : (
        <>
          <div className="text-center" aria-live="polite">
            <div className={cn('mx-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-bold transition-opacity',
              view.locked ? 'bg-meter text-meter-ink opacity-100' : 'opacity-0 pointer-events-none')} data-locked-badge aria-hidden={!view.locked}>
              {/* Layout item 1: the badge says just "Locked"; the big number below shows the value. */}
              {view.locked ? <><Lock size={14} /> {C.lockedPrefix}</> : <span className="inline-block h-[14px]">{'\u00a0'}</span>}
            </div>
            <div className={cn('font-display font-extrabold tabular-nums leading-none tracking-tight mt-1',
              view.locked ? 'text-meter-text' : 'text-cobalt-ink')} style={{ fontSize: 'clamp(72px, 24vw, 104px)' }} data-meter-number>
              {countdown != null
                ? <span className="text-meter-text" data-countdown>{countdown === 'GO' ? C.go : countdown}</span>
                : shown == null ? <span className="text-slate-300">--</span>
                : <>{shown}<span className="text-meter-text align-top" style={{ fontSize: '0.5em' }}>°</span></>}
            </div>
            <div className="h-1.5 bg-meter-tint rounded-full overflow-hidden mt-3" aria-hidden>
              <div className="h-full bg-meter-text rounded-full" style={{ width: `${Math.round((view.locked ? 1 : view.holdFrac ?? 0) * 100)}%`, transition: 'width 50ms linear' }} />
            </div>
            <p className="text-xs text-slate-500 mt-2 min-h-[16px]" data-meter-status>{status}</p>
          </div>
          {/* Layout items 3, 4, 5: ONE big button. Start until the reading locks; then Use this number
              (not shown at all before a lock). Start again and Reset are small text buttons underneath,
              and Reset shows only when there is something to reset (a countdown or a zeroed reading). */}
          <div className="space-y-1">
            {showUse
              ? <button type="button" onClick={onUseClick} data-use-btn data-meter-primary className="btn-meter w-full min-h-[44px] py-2">{C.useButton}</button>
              : <button type="button" onClick={onZero} data-zero-btn data-meter-primary className="btn-meter w-full min-h-[44px] py-2">{C.zeroButton}</button>}
            {(showUse || showReset) && (
              <div className="flex justify-center gap-2" data-meter-small>
                {showUse && <button type="button" onClick={onZero} data-zero-btn className="min-h-[44px] px-4 text-sm font-semibold text-slate-600 hover:text-cobalt-ink">{C.zeroButton}</button>}
                {showReset && <button type="button" onClick={onReset} data-reset-btn className="min-h-[44px] px-4 text-sm font-semibold text-slate-600 hover:text-cobalt-ink">{C.resetButton}</button>}
              </div>
            )}
          </div>
          {/* Layout item 2: Peak hidden (the locked number is the one that is saved); ?debug=1 still shows it. */}
          {debug && (
            <div className="flex items-center justify-between border-t border-meter-text/10 pt-2">
              <span className="text-sm text-slate-500">{C.peakLabel}</span>
              <span className="font-display font-bold text-xl text-cobalt-ink tabular-nums" data-meter-peak>{view.peak == null ? '--' : `${view.peak}°`}</span>
            </div>
          )}
          {debug && <p className="font-mono text-[11px] text-slate-400" data-meter-debug>{dbg}</p>}
        </>
      )}
    </div>
  )
}
