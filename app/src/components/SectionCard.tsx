import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '../lib/cn'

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
      <details open={defaultOpen || undefined} className={cn('group bg-white rounded-card border border-cobalt/10', className)}>
        <summary className="flex min-h-[56px] cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0">
            <span className="block text-base font-semibold text-cobalt-ink">{title}</span>
            {subtitle && <span className="block text-sm text-slate-600 mt-0.5">{subtitle}</span>}
          </span>
          <ChevronDown size={18} aria-hidden="true" className="shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
        </summary>
        <div className={cn(!noPad && 'px-5 pb-5 pt-1')}>{children}</div>
      </details>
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
