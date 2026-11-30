import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { ShieldAlert } from 'lucide-react';
import { EmptyState } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import type { AppRole } from '@/types/database';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: AppRole[];
}

export function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { isLoading, isAuthenticated, role } = useAuth();

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="flex flex-col items-center gap-3">
          <span className="h-8 w-8 animate-spin rounded-full border-4 border-navy-900 border-t-transparent" />
          <p className="text-xs font-semibold text-slate-500">Memuat sesi Arisan JTW 16 Family...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && (!role || !allowedRoles.includes(role))) {
    return (
      <EmptyState
        icon={<ShieldAlert className="h-6 w-6 text-rose-600" />}
        title="Akses Dibatasi"
        description="Halaman ini hanya dapat diakses oleh pengurus yang berwenang. Anda saat ini masuk dengan akses terbatas."
      />
    );
  }

  return <>{children}</>;
}
