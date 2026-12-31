import type { ReactNode } from 'react'
import { cn } from '../lib/cn'
import { Disclosure, DisclosureSummary } from './DisclosureChevron'

interface Props {
  title?: string
  subtitle?: string
  children: ReactNode
  className?: string
  noPad?: boolean
  collapsible?: boolean
  defaultOpen?: boolean
}

export function SectionCard({ title, subtitle, children, className, noPad, collapsible = false, defaultOpen = false }: Props) {
  if (collapsible && title) {
    return (
      <Disclosure open={defaultOpen || undefined} className={cn('group bg-white rounded-card border border-cobalt/10', className)}>
        <DisclosureSummary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            <span className="block text-base font-semibold text-cobalt-ink">{title}</span>
            {subtitle && <span className="block text-sm text-slate-600 mt-0.5">{subtitle}</span>}
          </span>
        </DisclosureSummary>
        <div className={cn(!noPad && 'px-5 pb-5 pt-1')}>{children}</div>
      </Disclosure>
    )
  }
  return (
    <div className={cn('bg-white rounded-card border border-cobalt/10', !noPad && 'p-5 sm:p-6', className)}>
      {title && (
        <div className={cn('mb-4', noPad && 'px-5 pt-5')}>
          <p className="text-base font-semibold text-cobalt-ink leading-snug">{title}</p>
          {subtitle && <p className="text-sm text-slate-600 mt-1 leading-relaxed">{subtitle}</p>}
        </div>
      )}
      {children}
    </div>
  )
}
