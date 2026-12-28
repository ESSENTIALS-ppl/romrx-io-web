import type { ReactNode } from 'react'
import { cn } from '../lib/cn'

interface Props {
  title: string
  subtitle?: string
  badge?: string
  badgeColor?: string
  action?: ReactNode
}

export function PageHeader({ title, subtitle, badge, badgeColor = 'bg-cobalt-light text-cobalt', action }: Props) {
  return (
    <div className="flex items-start justify-between gap-3 mb-6">
      <div>
        <h1 className="font-display font-bold text-2xl sm:text-3xl text-cobalt-ink tracking-tight">{title}</h1>
        {subtitle && (
          <p className="text-sm sm:text-base text-slate-600 mt-1.5 leading-relaxed">{subtitle}</p>
        )}
      </div>
      <div className="flex items-center gap-2 mt-0.5">
        {badge && (
          <span className={cn('px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide', badgeColor)}>
            {badge}
          </span>
        )}
        {action}
      </div>
    </div>
  )
}
