import { NavLink } from 'react-router-dom';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { APP_NAVIGATION, NAV_SECTION_LABELS, type NavSection } from '@/app/navigation';
import { cn } from '@/lib/formatters';
import type { AppRole } from '@/types/database';

interface SidebarProps {
  role: AppRole;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

const SECTIONS: NavSection[] = ['UTAMA', 'KEUANGAN', 'KELOLA'];

export function Sidebar({ role, collapsed, onToggleCollapse }: SidebarProps) {
  const allowedItems = APP_NAVIGATION.filter((item) => item.allowedRoles.includes(role));

  return (
    <aside
      className={cn(
        'no-print sticky top-0 hidden h-screen shrink-0 flex-col bg-navy-950 text-slate-200 transition-all duration-200 lg:flex',
        collapsed ? 'w-[74px]' : 'w-64',
      )}
    >
      <div
        className={cn(
          'flex h-16 items-center border-b border-white/10',
          collapsed ? 'justify-center px-2' : 'justify-between px-4',
        )}
      >
        <div className="flex min-w-0 items-center gap-3">
          <img
            src="./logo.jpg"
            alt="Logo JTW 16 Family"
            className="h-9 w-9 shrink-0 rounded-xl object-cover shadow-sm ring-2 ring-white/20"
          />
          {!collapsed ? (
            <div className="min-w-0">
              <p className="truncate text-sm font-extrabold tracking-tight text-white">
                JTW 16 Family
              </p>
              <p className="truncate text-[11px] font-medium text-slate-400">
                Arisan &amp; Jalan-Jalan
              </p>
            </div>
          ) : null}
        </div>

        {!collapsed ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Perkecil menu"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white"
          >
            <PanelLeftClose className="h-4 w-4" />
          </button>
        ) : null}
      </div>

      <nav className="flex-1 space-y-3.5 overflow-y-auto px-2.5 py-3">
        {SECTIONS.map((section) => {
          const sectionItems = allowedItems.filter((item) => item.section === section);
          if (sectionItems.length === 0) return null;

          return (
            <div key={section}>
              {!collapsed ? (
                <p className="mb-1 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {NAV_SECTION_LABELS[section]}
                </p>
              ) : (
                <div className="mx-2 mb-1.5 border-t border-white/10" />
              )}
              <div className="space-y-0.5">
                {sectionItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.path}
                      to={item.path}
                      end={item.path === '/'}
                      title={collapsed ? item.label : undefined}
                      className={({ isActive }) =>
                        cn(
                          'flex items-center rounded-xl py-2 text-[13px] font-medium transition-colors',
                          collapsed ? 'justify-center px-2' : 'gap-2.5 px-3',
                          isActive
                            ? 'bg-white/12 text-white shadow-sm ring-1 ring-white/10'
                            : 'text-slate-300 hover:bg-white/5 hover:text-white',
                        )
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      {!collapsed ? <span className="truncate">{item.label}</span> : null}
                    </NavLink>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="border-t border-white/10 p-2.5">
        {collapsed ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            title="Perlebar menu"
            className="flex w-full items-center justify-center rounded-xl bg-white/5 py-2 text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        ) : (
          <div className="rounded-xl bg-white/5 px-3 py-2 text-xs text-slate-300">
            <p className="font-semibold text-white">
              {role === 'ADMIN'
                ? 'Mode Admin / Ketua'
                : role === 'BENDAHARA'
                  ? 'Mode Bendahara'
                  : 'Mode Anggota (Lihat Saja)'}
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">Putaran 2027 · JTW 16 Family</p>
          </div>
        )}
      </div>
    </aside>
  );
}
