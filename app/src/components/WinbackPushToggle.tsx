// Win-back: the push switch row (existing PUSH_COPY words). State and taps come from useWinbackPush.
import { Bell } from 'lucide-react'
import { cn } from '../lib/cn'
import { WINBACK_COPY as W } from '../lib/winbackCopy'

export function WinbackPushToggle({ on, busy, msg, onToggle }: { on: boolean; busy: boolean; msg: string | null; onToggle: (on: boolean) => void }) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-start gap-2">
          <Bell size={14} className="text-slate-500 mt-0.5 shrink-0" />
          <div>
            <p className="text-sm font-medium text-cobalt-ink">{W.pushTitle}</p>
            <p className="text-xs text-slate-500 mt-0.5">{W.pushHelp}</p>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label={W.pushTitle}
          disabled={busy}
          onClick={() => onToggle(!on)}
          data-testid="winback-push-toggle"
          className={cn(
            'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-cobalt focus:ring-offset-2 disabled:opacity-60',
            on ? 'bg-cobalt' : 'bg-slate-300',
          )}
        >
          <span className={cn('inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform', on ? 'translate-x-6' : 'translate-x-1')} />
        </button>
      </div>
      {msg && <p className="text-xs text-red-700 bg-red-50 rounded-card px-3 py-2" data-testid="winback-push-msg">{msg}</p>}
    </div>
  )
}
