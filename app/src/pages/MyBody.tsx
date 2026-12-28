import { LOW_BACK_NOT_MEASURED, baseLumbarRemoved, isLumbarKey } from '../lib/lumbarFlag'
import { Link } from 'react-router-dom'
import { ROMOOD_QUICK_COPY } from '../lib/romoodCopy'
import { useAuth } from '../hooks/useAuth'
import { useProfile, type Assessment } from '../hooks/useProfile'
import { PageHeader } from '../components/PageHeader'
import { SectionCard } from '../components/SectionCard'
import { EmptyState } from '../components/EmptyState'
import { Spinner } from '../components/Spinner'
import { BaseRadar, type EarlierShape } from '../components/BaseRadar'
import { SurveyCardB } from '../components/SurveyCardB'
import { cn } from '../lib/cn'
import { compareSides, formatMeasured, NOT_MEASURED } from '../lib/asymmetry'
import { MoodAverageCard, MoodScoreDivider, HalfDial } from '../components/MoodAverageCard'
import {
  bandChip,
  jointBandsForAssessment,
  jointKeyBase,
  jointDisplayRowsForAssessment,
  radarSideRowsForAssessment,
  formatMeasure,
  formatScoreBand,
  mobilityScoreForAssessment,
  overallBandForAssessment,
  topProblemAreasForAssessment,
  BAND_TONE,
  BAND_LEGEND,
  type BandScore,
  type JointDisplayRow,
} from '../lib/mobilityBands'
import { buildJointTrends, buildLocalTrends, buildStartVsNowTrends, buildStartedVsNow, bodyScoreChange, useFirstAssessment, useJointHistory, type TrendSeries } from '../lib/jointHistory'
import { assessedAtMs as assessedAtOf, sortByAssessedAtNewestFirst } from '../lib/assessmentReads'
import { gateAssessment } from '../lib/hipFlexGate'
import { JointTrend, StartedVsNowTable, assessmentDate } from '../components/MyBodyProgress'
import { AlertTriangle, Activity, TrendingUp, Flame, CheckCircle2, Clock, Calendar } from 'lucide-react'
import { computeStreak } from '../lib/localDate'
import { ProgressCalendar } from '../components/ProgressCalendar'
import { fullJointName } from '../lib/fullJointNames'
import { JOINT_SCORE_TARGETS } from '../lib/mobilityBands'

// Local helper: BJJ's lib/utils.ts had formatJoint(); HQ's lib/ is locked, so
// we keep a small local copy here instead of touching app/src/lib/.
// Preserves L/R side as a suffix so bilateral joints don't render as duplicates.
// Also uppercases common acronyms (ER/IR/DF/Flex/Ext/Abd/Lat).
const JOINT_ACRONYMS: Record<string, string> = {
  er: 'ER', ir: 'IR', df: 'DF', abd: 'Abd', ext: 'Ext', flex: 'Flex', lat: 'Lat', rot: 'Rot',
}
function formatJoint(key: string): string {
  const sideMatch = key.match(/_(l|r)$/)
  const side = sideMatch ? sideMatch[1].toUpperCase() : null
  const base = key.replace(/_(l|r)$/, '')
  const label = base
    .split('_')
    .map(w => JOINT_ACRONYMS[w] ?? (w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ')
  return side ? `${label} (${side})` : label
}

// P1-05: computeStreak moved to lib/localDate.ts (local calendar days, same rule: ends today or yesterday).

// Base radar + Joint Breakdown use the SAME rows (lib/mobilityBands):
// bars = jointDisplayRowsForAssessment, radar = radarSideRowsForAssessment
// (Left/Right outlines; worse side === bar %, same joints, same order, same band).
// No elite sport-pack targets on Base (Fix A, Jim LOCK 2026-09-24).

function JointBar({ row }: { row: JointDisplayRow }) {
  const { label, left, right, midline, band: jointBand, unit } = row
  const pct = row.pct
  const comparison = compareSides(row.key, left, right)
  const asym = comparison?.gap ?? 0

  // Single source of truth: band from joint_scores / compute_joint_scores formula.
  // Name, bar, % and chip colours all derive from this band (no separate threshold).
  const tone = jointBand != null ? BAND_TONE[jointBand] : null
  const unmeasured = left == null && right == null && midline == null

  if (unmeasured) {
    return (
      <div className="flex items-center justify-between gap-3 py-3" data-joint={row.key} data-pct="" data-band="">
        <p className="text-sm font-medium text-slate-500">{fullJointName(row.key, label)}</p>
        <span className="text-xs text-slate-500">{NOT_MEASURED}</span>
      </div>
    )
  }

  if (midline == null && (left == null || right == null)) {
    return (
      <div className="py-3" data-joint={row.key} data-pct={pct ?? ''} data-band={jointBand ?? ''}>
        <div className="flex items-center justify-between gap-3">
          <p className={cn('text-sm font-medium', tone ? tone.label : 'text-slate-500')}>{fullJointName(row.key, label)}</p>
          {jointBand != null && tone && (
            <span className={cn('text-[11px] font-bold px-1.5 py-0.5 rounded-full border whitespace-nowrap', tone.chip)}>
              {bandChip(jointBand)}
            </span>
          )}
        </div>
        <div className="mt-1.5 flex items-center gap-3">
          <div className="min-w-0 h-2 flex-1 bg-gray-100 rounded-full overflow-hidden">
            <div
              className={cn('h-full rounded-full transition-all duration-500', tone ? tone.bar : 'bg-slate-300')}
              style={{ width: String(pct ?? 0) + '%' }}
            />
          </div>
          <span className={cn('w-8 text-right text-xs font-bold', tone ? tone.color : 'text-slate-500')}>
            {pct != null ? String(pct) + '%' : '-'}
          </span>
        </div>
        <p className="mt-1 text-xs text-slate-500">
          L {formatMeasured(left, unit)} / R {formatMeasured(right, unit)}
        </p>
      </div>
    )
  }

  // Layout: phones (< sm) use a 2-row grid so the row never needs more width than the card:
  // [label ......... chip] then [bar | value | %], with fixed value/% columns so every bar
  // lines up. sm and up keep the original single row (label w-32 | bar | value w-20 | % w-8 | chip w-20).
  return (
    <div
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-4 sm:flex sm:gap-3"
      data-joint={row.key} data-pct={pct ?? ''} data-band={jointBand ?? ''}
    >
      <div className="col-start-1 row-start-1 min-w-0 sm:w-44 sm:shrink-0">
        <p className={cn('text-sm font-medium', tone ? tone.label : 'text-slate-500')}>{fullJointName(row.key, label)}</p>
        {comparison?.significant && (
          <p className="text-xs text-yellow-800 flex items-center gap-0.5 mt-0.5">
            <AlertTriangle size={9} /> {formatMeasure(asym)}{unit === 'cm' ? ' cm' : unit} gap ({comparison.pct}%)
          </p>
        )}
      </div>
      <div className="col-start-1 row-start-2 min-w-0 h-2 bg-gray-100 rounded-full overflow-hidden sm:flex-1">
        <div
          className={cn('h-full rounded-full transition-all duration-500', tone ? tone.bar : 'bg-slate-300')}
          style={{ width: `${pct}%` }}
        />
      </div>
      <div className="col-span-2 row-start-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-left text-xs text-slate-600 sm:w-44 sm:shrink-0 sm:justify-end sm:gap-x-1 sm:text-right">
        {midline != null
          ? formatMeasured(midline, unit)
          : <>
              <span className="whitespace-nowrap">L {formatMeasured(left, unit)}</span>
              <span className="hidden sm:inline"> / </span>
              <span className="whitespace-nowrap">R {formatMeasured(right, unit)}</span>
            </>}
        {JOINT_SCORE_TARGETS[row.key] != null && !row.unscored && (
          <span className="whitespace-nowrap text-xs text-slate-600 sm:basis-full">Target {formatMeasured(JOINT_SCORE_TARGETS[row.key], unit)}</span>
        )}
      </div>
      <div className="col-start-2 row-start-2 justify-self-end w-10 text-right sm:w-8 sm:shrink-0">
        <span className={cn('text-xs font-bold', tone ? tone.color : 'text-slate-500')}>
          {pct != null ? String(pct) + '%' : '-'}
        </span>
      </div>
      <div className="col-start-2 row-start-1 justify-self-end flex justify-end sm:w-24 sm:shrink-0">
        {jointBand != null && tone && (
          <span className={cn(
            'text-[11px] font-bold px-1.5 py-0.5 rounded-full border whitespace-nowrap',
            tone.chip,
          )}>
            {bandChip(jointBand)}
          </span>
        )}
      </div>
    </div>
  )
}

export function MyBody() {
  const { user } = useAuth()
  const { assessment, assessments: loadedAssessments, jointScores, sessionDates, loading } = useProfile(user?.id)
  const { history: rpcHistory, startNow: rpcStartNow } = useJointHistory() // FG-08: my_joint_history / my_joint_start_vs_now
  const { first: firstLoaded, hipScoredIds: firstHipScoredIds } = useFirstAssessment<Assessment>(user?.id) // FG-08: first full assessment by assessed_at (Where you started)

  if (loading) return <Spinner />

  if (!assessment) return (
    <EmptyState
      icon={Activity}
      title="No assessment on file"
      description="Complete your ROM self-assessment to see your body map, joint breakdown, and mobility bands."
      action={<Link to="/onboarding/assessment" className="btn-primary text-sm">Get started</Link>}
    />
  )

  // Low-back flag ON (lib/lumbarFlag.ts): an unmeasured lumbar axis is left out (never drawn at 0).
  const lumbarOff = baseLumbarRemoved()
  const radarRows = radarSideRowsForAssessment(assessment, jointScores).filter(r => r.key !== 'hip_flex' || r.measured) // FG-36: hip flexion only where it was measured and counts (not on older assessments)
    .filter(r => !(lumbarOff && isLumbarKey(r.key))) // Grant Oct 21 2026 7:10 PM: no lumbar axis for anyone
  // FG-08: all history is ordered by assessed_at here (newest first), never by created_at or by the server's array order.
  const assessments = sortByAssessedAtNewestFirst(loadedAssessments)
  const latestMs = assessedAtOf(assessment)
  const earlier = assessments.filter(a => a.id !== assessment.id && (latestMs == null || (assessedAtOf(a) ?? -Infinity) <= latestMs))
  // FG-07: up to 3 earlier assessments on the radar (newest first by assessed_at; legend is dates only).
  const radarDate = assessmentDate
  const earlierShapes: EarlierShape[] = earlier.slice(0, 3).map(a => ({
    label: radarDate(a.assessed_at),
    rows: radarSideRowsForAssessment(a, null),
  }))
  const prs = mobilityScoreForAssessment(assessment, jointScores)
  const scoreMap = jointBandsForAssessment(assessment, jointScores)
  const allJointRows = jointDisplayRowsForAssessment(assessment, jointScores)
  // Grant Oct 21 2026 7:10 PM: 'Low back: not measured' for ALL users; old saved lumbar values stay in the data, bars hidden.
  const hideLumbar = lumbarOff
  const jointRows = (hideLumbar ? allJointRows.filter(r => !isLumbarKey(r.key)) : allJointRows)
    .filter(r => r.key !== 'hip_flex' || r.left != null || r.right != null) // FG-36: the Hip Flexion bar is hidden on assessments before the cutover
  // FG-08: worse-side % per joint for every loaded assessment, oldest first by assessed_at. Only joints with 2+ measured points get a chart.
  const trendAssessments = [assessment, ...earlier]
  const localTrends: TrendSeries[] = buildLocalTrends(trendAssessments, assessment.id, jointScores, jointRows.map(r => r.key))
  // Source order: the signed-in history rpc, then first-vs-latest, then the assessments already on this page (silent fallback).
  const rpcTrends: TrendSeries[] | null = rpcHistory && rpcHistory.length > 0 ? buildJointTrends(rpcHistory)
    : rpcStartNow && rpcStartNow.length > 0 ? buildStartVsNowTrends(rpcStartNow) : null
  const trendSource = rpcTrends ?? localTrends
  const trendRows = jointRows
    .map(jr => ({ key: jr.key, label: jr.label, series: trendSource.find(t => t.key === jr.key) }))
    .filter((t): t is { key: string; label: string; series: TrendSeries } => !!t.series && t.series.points.length >= 2)
  // Nothing measured: no band (never the Steady fallback) and no /100 score.
  const overallBand: BandScore | null = overallBandForAssessment(assessment, jointScores)
  const bandJoints = overallBand == null ? [] : [...scoreMap.entries()]
    .filter(([key, band]) => !isLumbarKey(key) && band === overallBand)
    .map(([key]) => fullJointName(key, allJointRows.find(r => r.key === key)?.label ?? formatJoint(key)))
  const problemAreas = topProblemAreasForAssessment(assessment)

  // FG-08: "Where you started" = the first full assessment by assessed_at (falls back to the oldest one loaded), vs the latest.
  // Hidden with one assessment on file (the "one assessment on file" card shows instead).
  const firstAssessment = (firstLoaded && earlier.find(a => a.id === firstLoaded.id)) ?? gateAssessment(firstLoaded, firstHipScoredIds) ?? earlier[earlier.length - 1] ?? null
  const startedVsNow = buildStartedVsNow(firstAssessment, assessment, jointScores, jointRows.map(r => r.key))

  // Delta vs previous assessment: the newest earlier assessment by assessed_at.
  // Score-fix: the chip compares the unclamped averages, so a gain inside a band shows (the dial keeps the clamped /100).
  // FG-08: bodyScoreChange is the ONE function for the chip and the Where you started / Where you are now totals.
  const previousAssessment = earlier[0] ?? null
  const prsDelta = previousAssessment ? bodyScoreChange(previousAssessment, assessment).delta : null
  const previousDateStr = previousAssessment
    ? new Date(previousAssessment.assessed_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : null

  // Streak + session totals
  const streak = computeStreak(sessionDates)
  const totalSessions = sessionDates.length

  // Retest countdown: 42 days after most recent assessment
  const assessedAtMs = new Date(assessment.assessed_at).getTime()
  const retestDate = new Date(assessedAtMs + 42 * 24 * 60 * 60 * 1000)
  const daysUntilRetest = Math.ceil((retestDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
  const retestDateStr = retestDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  const retestDue = daysUntilRetest <= 0

  // Estimated protocol duration: base 6 min + 1 min per priority joint (cap 15)
  const priorityCount = problemAreas.length
  const estMinutes = Math.min(15, 6 + priorityCount)

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Body"
        subtitle={`Assessed ${new Date(assessment.assessed_at).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`}
      />

      {/* ROMood average: visually separate, never feeds the body score (Stacy conditions). */}
      <Link to="/dashboard/mood" className="btn-secondary text-sm inline-flex items-center min-h-[44px]" data-testid="mybody-quick-mood">{ROMOOD_QUICK_COPY.myBodyButton}</Link>
      <MoodAverageCard userId={user?.id} />
      <MoodScoreDivider />

      {/* Mobility band: approved Oct 26 concept mockup (white card, red to yellow to blue dial, dark text).
          The band tone lives only in the chips below, never as a card tint or solid dial color. */}
      <div className="rounded-card border border-slate-200 bg-white p-5 sm:p-6 text-center" data-testid="body-score-card">
        <div className="flex justify-between items-center text-left">
          <span className="text-xs font-bold tracking-wider uppercase text-cobalt">Mobility band</span>
        </div>
        <div className="relative" data-testid="body-score-gauge">
          {prs != null && overallBand != null && (
            <>
              <HalfDial value={prs} gradient="body" testid="body-score-dial" label={`Body score ${prs} out of 100`} />
              <p className="mt-3 text-2xl font-bold leading-tight text-slate-900" data-testid="body-score-band">{formatScoreBand(prs, overallBand)}</p>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-slate-600" data-testid="body-band-explanation">
                Your score is based on the average of your measured joints. Your band reflects the joint that needs the most work
                {overallBand !== 3 && bandJoints.length > 0 && (
                  <>: {bandJoints.slice(0, 3).join(', ')}{bandJoints.length > 3 ? ' and ' + String(bandJoints.length - 3) + ' more' : ''}</>
                )}.
                {overallBand !== 3 && ' The displayed score is also limited by that band.'}
              </p>
            </>
          )}
          {(prs == null || overallBand == null) && (
            <p className="py-6 text-sm text-slate-500" data-testid="body-score-not-measured">{NOT_MEASURED}</p>
          )}
        </div>
        <div className="mt-1">
          {prsDelta != null && previousDateStr && (
            <span className={cn(
              'inline-block mb-1 text-[11px] font-semibold px-1.5 py-0.5 rounded-full',
              prsDelta > 0 ? 'bg-green-50 text-green-700' : prsDelta < 0 ? 'bg-red-50 text-red-700' : 'bg-slate-100 text-slate-500'
            )}>
              {prsDelta > 0 ? '▲' : prsDelta < 0 ? '▼' : '-'} {prsDelta > 0 ? '+' : ''}{prsDelta} vs {previousDateStr}
            </span>
          )}
          <p className="text-xs text-slate-500">Retest every 6 weeks to track progress</p>
        </div>
        {/* Band legend: always show Needs focus · Building · Steady */}
        <details className="mt-3 border-t border-slate-100 pt-1">
        <summary className="mx-auto flex min-h-[44px] w-fit min-w-[44px] cursor-pointer items-center justify-center px-3 text-sm font-medium text-cobalt">What these mean</summary>
        <div className="flex flex-wrap justify-center gap-2 mt-1 pb-1">
          {BAND_LEGEND.map(entry => (
            <span
              key={entry.score}
              className={cn(
                'text-[11px] font-semibold px-2.5 py-1 rounded-full border',
                BAND_TONE[entry.score].chip,
                overallBand === entry.score ? 'ring-1 ring-offset-1 ring-current' : 'opacity-90',
              )}
            >
              {entry.full}
            </span>
          ))}
        </div>
        <p className="pb-1 text-sm text-slate-600 leading-relaxed">Each joint is compared with its Base target. Steady means at or above target, Building means at least 90% of target, and Needs focus means below 90%.</p>
        </details>
      </div>


      {/* Data-first: second assessment enables improvements-over-time research */}
      {/* Survey card B (flag VITE_SURVEY_CARD_B, default OFF): after the profile, only right after an assessment. */}
      {user && (
        <SurveyCardB
          userId={user.id}
          email={user.email ?? null}
          assessments={assessments}
          overallBand={overallBand}
          bandMix={{
            needs_focus: [...scoreMap.values()].filter(b => b === 1).length,
            building: [...scoreMap.values()].filter(b => b === 2).length,
            steady: [...scoreMap.values()].filter(b => b === 3).length,
          }}
          top3={problemAreas.slice(0, 3)}
        />
      )}

      {assessments.length === 1 && (
        <div className="flex items-start gap-3 rounded-card border border-cobalt/20 bg-cobalt-light p-4">
          <TrendingUp size={18} className="text-cobalt mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-cobalt-ink">Want to see how your ROM is changing?</p>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              You have one assessment on file. A second snapshot unlocks progress tracking on this page.
            </p>
            <Link
              to="/onboarding/assessment"
              className="inline-flex items-center min-h-[44px] mt-1 text-sm font-semibold text-cobalt hover:underline"
            >
              Reassess when ready
            </Link>
          </div>
        </div>
      )}

      {assessment.red_flag_triggered && (
        <div className="flex items-start gap-3 bg-red-50 border border-red-200 rounded-card p-4">
          <AlertTriangle size={18} className="text-red-700 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-semibold text-red-700">Movement red flags detected</p>
            <p className="text-xs text-red-700/80 mt-0.5 leading-relaxed">
              {assessment.red_flag_reasons?.join(' - ')}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <SectionCard title="ROM Profile">
          <BaseRadar rows={radarRows} earlier={earlierShapes} latestLabel={radarDate(assessment.assessed_at)} />
          <p className="text-xs leading-relaxed text-slate-600 mt-3 text-center">
            Each line is one side of your body, as a % of your Base target. The dashed circle is <span className={cn('font-semibold', BAND_TONE[3].color)}>Steady</span>. Dents and gaps between the lines show where to focus.
          </p>
        </SectionCard>

        <SectionCard title="Your stiffest, most uneven joints, the ones that need the most work">
          <div className="space-y-4 mt-2">
            {problemAreas.length > 0 && (
              <div>
                <ul className="divide-y divide-slate-100">
                  {problemAreas.map(j => {
                    const jb = scoreMap.get(jointKeyBase(j)) ?? 1
                    const tone = BAND_TONE[jb]
                    return (
                      <li key={j} className="flex items-center justify-between gap-3 py-3 text-sm">
                        <span className="min-w-0 font-medium text-slate-800">{fullJointName(j, formatJoint(j))}</span>
                        <span className={cn('shrink-0 text-xs px-2.5 py-1 rounded-full font-semibold border', tone.chip)}>{bandChip(jb)}</span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}

            {assessment.rom_percentile != null && (
              <div className="flex justify-between items-center py-2.5 border-t border-cobalt/10">
                <span className="text-sm text-slate-500">Percentile</span>
                <span className="text-sm font-bold text-cobalt-ink">{assessment.rom_percentile}th</span>
              </div>
            )}

            {/* Consistency block */}
            <div className="grid grid-cols-3 gap-2 pt-3 border-t border-cobalt/10">
              <div className="rounded-lg bg-orange-50 border border-orange-100 px-2.5 py-2 text-center">
                <div className="flex items-center justify-center gap-1 text-orange-700">
                  <Flame size={12} />
                  <span className="text-xs font-bold uppercase tracking-wide">Streak</span>
                </div>
                <p className="text-lg font-bold text-orange-700 leading-tight mt-0.5">{streak}</p>
                <p className="text-xs text-orange-700">day{streak === 1 ? '' : 's'}</p>
              </div>
              <div className="rounded-lg bg-cobalt/5 border border-cobalt/10 px-2.5 py-2 text-center">
                <div className="flex items-center justify-center gap-1 text-cobalt">
                  <CheckCircle2 size={12} />
                  <span className="text-xs font-bold uppercase tracking-wide">Logged</span>
                </div>
                <p className="text-lg font-bold text-cobalt-ink leading-tight mt-0.5">{totalSessions}</p>
                <p className="text-xs text-slate-600">total</p>
              </div>
              <div className="rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-2 text-center">
                <div className="flex items-center justify-center gap-1 text-slate-600">
                  <Clock size={12} />
                  <span className="text-xs font-bold uppercase tracking-wide">Today</span>
                </div>
                <p className="text-lg font-bold text-slate-700 leading-tight mt-0.5">~{estMinutes}</p>
                <p className="text-xs text-slate-600">min</p>
              </div>
            </div>

            <Link
              to="/dashboard/my-protocol"
              className="btn-primary text-sm w-full text-center min-h-[44px]"
            >
              Start Today's Session →
            </Link>

            {/* Retest countdown */}
            <div className={cn(
              'flex items-center justify-between gap-2 rounded-lg border px-3 py-2',
              retestDue ? 'bg-cobalt/5 border-cobalt/30' : 'bg-slate-50 border-slate-200'
            )}>
              <div className="flex items-center gap-2 min-w-0">
                <Calendar size={14} className={retestDue ? 'text-cobalt' : 'text-slate-500'} />
                <div className="min-w-0">
                  <p className={cn('text-xs font-semibold', retestDue ? 'text-cobalt-ink' : 'text-slate-600')}>
                    {retestDue ? 'Retest available now' : `Next retest: ${retestDateStr}`}
                  </p>
                  {!retestDue && (
                    <p className="text-xs text-slate-600">{daysUntilRetest} day{daysUntilRetest === 1 ? '' : 's'} to go</p>
                  )}
                </div>
              </div>
              <Link
                to="/onboarding/assessment"
                className={cn(
                  'text-xs font-semibold px-2.5 py-1 rounded-md shrink-0 inline-flex items-center justify-center min-h-[44px] min-w-[44px]',
                  retestDue ? 'bg-cobalt text-white hover:bg-cobalt/90' : 'text-cobalt hover:bg-cobalt/10'
                )}
              >
                {retestDue ? 'Retest now' : 'Retest early'}
              </Link>
            </div>
          </div>
        </SectionCard>
      </div>

      {/* P1-10: calendar of done days and milestone badges (renders nothing until Stacy's words are in) */}
      <ProgressCalendar sessionDates={sessionDates} />

      <SectionCard title="Joint Breakdown" subtitle="Paired values show left (L), then right (R). Each percentage compares your lower side with that joint's Base target.">
        <div className="divide-y divide-cobalt/10">
          {jointRows.map(row => <JointBar key={row.key} row={row} />)}
          {hideLumbar && <p className="py-2 text-xs text-slate-500" data-low-back-not-measured>{LOW_BACK_NOT_MEASURED}</p>}
        </div>
        {(startedVsNow || trendRows.length > 0) && (
        <details className="mt-5 border-t border-slate-100 pt-2" data-testid="mybody-progress-disclosure">
          <summary className="flex min-h-[44px] cursor-pointer items-center text-sm font-semibold text-cobalt">See your progress over time</summary>
          <div className="pt-3">
        {/* FG-08: Where you started (first assessment) vs Where you are now (latest), Body score and each joint. Only with 2+ assessments. */}
        {startedVsNow && <StartedVsNowTable data={startedVsNow} />}
        {/* FG-08: per-joint trend across assessments. Headings are the existing joint names; each point's date and % is listed under its line. */}
        {trendRows.length > 0 && (
          <div className="mt-3 border-t border-cobalt/10 pt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3" data-joint-trends>
            {trendRows.map(t => <JointTrend key={t.key} label={t.label} points={t.series.points} n={t.series.n} />)}
          </div>
        )}
          </div>
        </details>
        )}
      </SectionCard>
    </div>
  )
}
