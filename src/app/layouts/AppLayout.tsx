import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { LogOut, Menu, Moon, Sun, X } from 'lucide-react';
import { APP_NAVIGATION, NAV_SECTION_LABELS, type NavSection } from '@/app/navigation';
import { useTheme } from '@/app/ThemeContext';
import { Badge, Button } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import { cn } from '@/lib/formatters';
import { MobileBottomNav } from './MobileBottomNav';
import { Sidebar } from './Sidebar';

const SECTIONS: NavSection[] = ['UTAMA', 'KEUANGAN', 'KELOLA'];

export function AppLayout() {
  const { profile, role, signOut } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    () => window.localStorage.getItem('jtw16_sidebar_collapsed') === 'true',
  );

  function handleToggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      window.localStorage.setItem('jtw16_sidebar_collapsed', String(next));
      return next;
    });
  }

  const activeRole = role ?? 'MEMBER';
  const allowedItems = APP_NAVIGATION.filter((item) => item.allowedRoles.includes(activeRole));
  const currentNav = allowedItems.find((item) =>
    item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path),
  );

  const initials = (profile?.full_name ?? 'A')
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div className="flex min-h-screen bg-slate-50/80">
      <Sidebar
        role={activeRole}
        collapsed={sidebarCollapsed}
        onToggleCollapse={handleToggleSidebar}
      />

      {/* Mobile Slide-Over Drawer (agar semua menu mudah diakses di HP) */}
      {mobileMenuOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-navy-950/60 backdrop-blur-sm"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-navy-950 text-slate-200 shadow-2xl">
            <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
              <div className="flex items-center gap-2.5">
                <img
                  src="./logo.jpg"
                  alt="Logo JTW 16 Family"
                  className="h-9 w-9 rounded-xl object-cover ring-2 ring-white/20"
                />
                <span className="text-sm font-extrabold text-white">JTW 16 Family</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
              {SECTIONS.map((section) => {
                const items = allowedItems.filter((item) => item.section === section);
                if (items.length === 0) return null;
                return (
                  <div key={section}>
                    <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      {NAV_SECTION_LABELS[section]}
                    </p>
                    <div className="space-y-1">
                      {items.map((item) => {
                        const Icon = item.icon;
                        return (
                          <NavLink
                            key={item.path}
                            to={item.path}
                            end={item.path === '/'}
                            onClick={() => setMobileMenuOpen(false)}
                            className={({ isActive }) =>
                              cn(
                                'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                                isActive
                                  ? 'bg-white/12 text-white shadow-sm'
                                  : 'text-slate-300 hover:bg-white/5 hover:text-white',
                              )
                            }
                          >
                            <Icon className="h-4 w-4 shrink-0" />
                            <span>{item.label}</span>
                          </NavLink>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </nav>

            <div className="border-t border-white/10 p-4">
              <Button
                variant="secondary"
                size="sm"
                className="w-full"
                leftIcon={<LogOut className="h-3.5 w-3.5" />}
                onClick={() => {
                  setMobileMenuOpen(false);
                  void signOut();
                }}
              >
                Keluar Aplikasi
              </Button>
            </div>
          </aside>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-md lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-navy-900 shadow-sm lg:hidden"
              aria-label="Buka menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <h1 className="text-sm font-extrabold tracking-tight text-navy-950 lg:text-base">
                {currentNav?.label ?? 'Arisan JTW 16 Family'}
              </h1>
              <p className="hidden text-[11px] font-medium text-slate-500 sm:block">
                Arisan JTW 16 Family · Putaran 2027
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              title={isDark ? 'Ganti ke Tema Terang' : 'Ganti ke Tema Gelap'}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-navy-900 shadow-sm transition hover:bg-slate-50"
            >
              {isDark ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-navy-700" />
              )}
            </button>

            <div className="flex items-center gap-2.5 rounded-full border border-slate-200/80 bg-slate-50/80 py-1 pl-1.5 pr-3">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-navy-900 text-[11px] font-bold text-white">
                {initials}
              </div>
              <div className="hidden text-left sm:block">
                <p className="text-xs font-bold leading-tight text-navy-950">
                  {profile?.full_name ?? 'Anggota'}
                </p>
                <p className="text-[10px] font-medium text-slate-400">
                  @{profile?.username ?? 'anggota'}
                </p>
              </div>
              <Badge
                variant={
                  activeRole === 'ADMIN'
                    ? 'navy'
                    : activeRole === 'BENDAHARA'
                      ? 'emerald'
                      : 'neutral'
                }
              >
                {activeRole}
              </Badge>
            </div>

            <Button
              size="sm"
              variant="ghost"
              className="hidden sm:inline-flex"
              leftIcon={<LogOut className="h-3.5 w-3.5" />}
              onClick={() => void signOut()}
            >
              Keluar
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 pb-24 lg:px-8 lg:pb-10">
          <Outlet />
        </main>
      </div>

      <MobileBottomNav role={activeRole} />
    </div>
  );
}
