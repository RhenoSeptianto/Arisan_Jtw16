import { NavLink } from 'react-router-dom';
import { APP_NAVIGATION } from '@/app/navigation';
import { cn } from '@/lib/formatters';
import type { AppRole } from '@/types/database';

interface MobileBottomNavProps {
  role: AppRole;
}

export function MobileBottomNav({ role }: MobileBottomNavProps) {
  const items = APP_NAVIGATION.filter(
    (item) => item.showOnMobileBottom && item.allowedRoles.includes(role),
  ).slice(0, 5);

  return (
    <nav className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_16px_rgba(15,33,66,0.06)] backdrop-blur-md lg:hidden">
      <div className="mx-auto grid max-w-lg grid-cols-5">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === '/'}
              className={({ isActive }) =>
                cn(
                  'relative flex flex-col items-center justify-center gap-1 py-2.5 text-[11px] font-semibold transition-colors',
                  isActive ? 'text-navy-900' : 'text-slate-400 hover:text-slate-600',
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive ? (
                    <span className="absolute top-0 h-0.5 w-8 rounded-full bg-emerald-500" />
                  ) : null}
                  <Icon className={cn('h-5 w-5', isActive ? 'text-emerald-600' : '')} />
                  <span className="truncate">{item.shortLabel}</span>
                </>
              )}
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
