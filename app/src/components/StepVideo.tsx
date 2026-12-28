import { useState } from 'react'
import { stepVideo } from '../lib/stepVideo'

/**
 * Demo video for one step. Hidden until the poster loads (so a step with no file shows nothing), and
 * hidden again if the video fails. preload="none": nothing downloads until the user taps play.
 * Posters must be tone-mapped sRGB JPEGs: the clips are iPhone HLG HDR, and an untouched ffmpeg frame grab looks
 * washed and off-colour next to the video (scripts/make-video-posters.sh).
 * Frame: full card width, 1:1 square (720x720 source, Grant Oct 21 2026).
 */
export function StepVideo({ stepId, title, compact = false }: { stepId: string; title: string; compact?: boolean }) {
  const v = stepVideo(stepId)
  const [ok, setOk] = useState(false)
  const [failed, setFailed] = useState(false)
  if (!v || failed) return null
  return (
    <div data-step-video={stepId} className={ok ? 'w-full' : 'hidden'}>
      {!ok && <img src={v.poster} alt="" className="hidden" onLoad={() => setOk(true)} onError={() => setFailed(true)} data-step-video-probe />}
      {ok && (
        <video src={v.src} poster={v.poster} controls playsInline preload="none" aria-label={title}
          onError={() => setFailed(true)} className={compact ? "mx-auto w-full max-w-[280px] aspect-square rounded-card bg-slate-100 object-cover" : "w-full aspect-square rounded-card bg-slate-100 object-cover"} />
      )}
    </div>
  )
}
