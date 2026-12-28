import { jointUnit } from './mobilityBands'

export const NOT_MEASURED = 'Not measured'

/** A recorded measurement, or null when the side was skipped or the value is invalid. A real 0 stays 0. */
export function measuredValue(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v)
    return Number.isFinite(n) ? n : null
  }
  return null
}

export interface SideComparison {
  left: number
  right: number
  gap: number
  /** Absolute difference as a percent of the larger side. */
  pct: number
  significant: boolean
}

/**
 * Side-to-side comparison in the unit the joint was measured in (Ankle DF = knee-to-wall cm, others degrees).
 * Small differences are within normal measurement noise and are not flagged.
 */
export function compareSides(jointKey: string, leftValue: unknown, rightValue: unknown): SideComparison | null {
  const left = measuredValue(leftValue)
  const right = measuredValue(rightValue)
  if (left == null || right == null) return null
  const gap = Math.round(Math.abs(Number(left) - Number(right)) * 10) / 10
  const larger = Math.max(Math.abs(left), Math.abs(right))
  const rawPct = larger > 0 ? (Math.abs(left - right) / larger) * 100 : 0
  const pct = Math.round(rawPct)
  const significant = jointUnit(jointKey) === 'cm'
    ? gap >= 2 && rawPct >= 15
    : gap >= 10 || (gap >= 5 && rawPct >= 15)
  return { left, right, gap, pct, significant: gap > 0 && significant }
}

export function formatMeasured(v: unknown, unit: string): string {
  const n = measuredValue(v)
  if (n == null) return NOT_MEASURED
  return String(Math.round(n * 10) / 10) + (unit === 'cm' ? ' cm' : unit)
}
