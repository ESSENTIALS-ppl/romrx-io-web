import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useNavigate, useLocation, Navigate } from 'react-router-dom'
import { useAuth } from '../hooks/useAuth'
import { useProfile } from '../hooks/useProfile'
import { cn } from '../lib/cn'
import { FuelCalculateTracker } from './FuelCalculateTracker'
import { DoNotSellLink } from './ConsentBanner'
import { ROMETER_COPY } from '../lib/rometerCopy'
import { Dumbbell, ClipboardList, Apple, Trophy, MessageSquare, Gauge, Settings, LogOut, Menu, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useRombotCheckin } from '../hooks/useRombotCheckin'
import { RombotTabUnread } from './RombotCheckin'

interface NavItem {
  to: string
  icon: LucideIcon
  label: string
}

const NAV: NavItem[] = [
  { to: '/dashboard/my-body', icon: Dumbbell, label: 'My Body' },
  { to: '/dashboard/my-protocol', icon: ClipboardList, label: 'My Protocol' },
  { to: '/dashboard/my-fuel', icon: Apple, label: 'My Fuel' },
  { to: '/dashboard/my-sport', icon: Trophy, label: 'My Sport' },
  { to: '/dashboard/rombot', icon: MessageSquare, label: 'ROMBot' },
  { to: '/dashboard/rometer', icon: Gauge, label: ROMETER_COPY.navLabel },
  { to: '/dashboard/settings', icon: Settings, label: 'Settings' },
]

export function Layout() {
  const { user, signOut } = useAuth()
  const { profile, loading: profileLoading } = useProfile(user?.id)
  const { unread: checkinUnread } = useRombotCheckin(user?.id) // P1-17: dot on the ROMBot tab while the day 3 note is unread
  const navigate = useNavigate()
  const location = useLocation()

  const [menuOpen, setMenuOpen] = useState(false)
  const headerRef = useRef<HTMLElement>(null)
  const menuButtonRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    setMenuOpen(false)
  }, [location.key])

  useEffect(() => {
    if (!menuOpen) return
    const desktop = window.matchMedia('(min-width: 768px)')
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false)
        menuButtonRef.current?.focus()
      }
    }
    const onPointerDown = (event: PointerEvent) => {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setMenuOpen(false)
      }
    }
    const onBreakpoint = () => {
      if (desktop.matches) setMenuOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    document.addEventListener('pointerdown', onPointerDown)
    desktop.addEventListener('change', onBreakpoint)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      document.removeEventListener('pointerdown', onPointerDown)
      desktop.removeEventListener('change', onBreakpoint)
    }
  }, [menuOpen])

  const activeItem = NAV.find(({ to }) => location.pathname === to || location.pathname.startsWith(to + '/'))

  const handleSignOut = async () => {
    setMenuOpen(false)
    await signOut()
    navigate('/')
  }

  const demo = profile as { age_bucket?: string | null } | null
  // Gender is optional; only a missing age group routes to CompleteProfile.
  const needsDemographics = !!profile && !demo?.age_bucket
  const onGate = location.pathname.startsWith('/dashboard/complete-profile')
    || location.pathname.startsWith('/dashboard/settings')
  if (!profileLoading && needsDemographics && !onGate) {
    // P1-03: remember where the user was going (for example the Today card right after unlock).
    return <Navigate to={`/dashboard/complete-profile?next=${encodeURIComponent(location.pathname)}`} replace />
  }

  return (
    <div className="min-h-screen flex flex-col bg-surface">
      <FuelCalculateTracker />
      <header ref={headerRef} className={cn('sticky top-0 bg-white border-b border-cobalt/10', menuOpen ? 'z-40' : 'z-10')}>
        <div className="max-w-5xl mx-auto px-4 flex flex-nowrap items-center h-[63px] gap-1">
          <span className="font-display font-bold md:mr-4 shrink-0 text-base text-cobalt whitespace-nowrap">
            ROMRx
          </span>
          {activeItem && (
            <span className="md:hidden ml-2 pl-3 border-l border-cobalt/15 text-sm font-medium text-slate-600 truncate">
              {activeItem.label}
            </span>
          )}
          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMenuOpen((open) => !open)}
            aria-expanded={menuOpen}
            aria-controls="signed-in-navigation"
            aria-label="Open navigation menu"
            className="md:hidden ml-auto w-11 h-11 min-w-[44px] min-h-[44px] shrink-0 inline-flex items-center justify-center rounded-xl border border-cobalt/15 text-cobalt hover:bg-cobalt-light transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-cobalt"
          >
            {menuOpen ? <X size={22} aria-hidden="true" /> : <Menu size={22} aria-hidden="true" />}
          </button>
          <nav
            id="signed-in-navigation"
            onClick={(event) => {
              if ((event.target as HTMLElement).closest('a')) setMenuOpen(false)
            }}
            className={cn(
              'absolute inset-x-0 top-full flex-col gap-1 p-3 max-h-[calc(100dvh-64px)] overflow-y-auto bg-white border-b border-cobalt/10 shadow-xl',
              'md:static md:flex md:flex-row md:flex-nowrap md:items-center md:justify-end md:flex-1 md:min-w-0 md:p-0 md:max-h-none md:overflow-visible md:bg-transparent md:border-0 md:shadow-none',
              menuOpen ? 'flex' : 'hidden',
            )}
          >
            {NAV.map(({ to, icon: Icon, label }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 md:gap-1.5 px-4 md:px-2.5 py-2 min-h-[48px] md:min-h-0 md:py-1.5 rounded-xl md:rounded-full text-base md:text-sm font-medium whitespace-nowrap shrink-0 transition-colors',
                    isActive ? 'bg-cobalt text-white' : 'text-slate-600 md:text-slate-500 hover:bg-cobalt-light hover:text-cobalt',
                  )
                }
              >
                <Icon size={14} aria-hidden="true" />
                {label}
                {to === '/dashboard/rombot' && <RombotTabUnread unread={checkinUnread} />}
              </NavLink>
            ))}
            <button
              type="button"
              onClick={handleSignOut}
              className="mt-2 md:mt-0 md:ml-2 flex items-center gap-3 px-4 md:p-2 min-w-[44px] min-h-[48px] md:min-w-0 md:min-h-0 md:justify-center shrink-0 rounded-xl md:rounded-full border-t border-cobalt/10 md:border-0 text-base text-slate-600 md:text-slate-500 hover:bg-red-50 hover:text-red-600 transition-colors whitespace-nowrap"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut size={16} aria-hidden="true" />
              <span className="md:hidden">Sign out</span>
            </button>
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-6">
        <Outlet />
      </main>

      <footer className="app-footer border-t border-cobalt/10 py-4 px-4 text-center">
        <DoNotSellLink />
        <div className="mt-2 text-xs text-slate-600">
          <a href="https://romrx.io/legal#privacy" className="underline hover:text-slate-600">Privacy Policy</a>
        </div>
      </footer>
    </div>
  )
}
