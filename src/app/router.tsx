import { createHashRouter, Navigate } from 'react-router-dom';
import { AppLayout } from '@/app/layouts/AppLayout';
import { LoginPage } from '@/features/auth/LoginPage';
import { ProtectedRoute } from '@/features/auth/ProtectedRoute';
import { ConsumptionPage } from '@/features/consumption/ConsumptionPage';
import { DashboardPage } from '@/features/dashboard/DashboardPage';
import { DrawPage } from '@/features/draw/DrawPage';
import { LedgerPage } from '@/features/ledger/LedgerPage';
import { MembersPage } from '@/features/members/MembersPage';
import { PaymentsPage } from '@/features/payments/PaymentsPage';
import { ProgramsPage } from '@/features/programs/ProgramsPage';
import { ReportsPage } from '@/features/reports/ReportsPage';
import { SavingsPage } from '@/features/savings/SavingsPage';
import { SettingsPage } from '@/features/settings/SettingsPage';
import { UsersPage } from '@/features/users/UsersPage';

export const router = createHashRouter([
  {
    path: '/login',
    element: <LoginPage />,
  },
  {
    path: '/',
    element: (
      <ProtectedRoute>
        <AppLayout />
      </ProtectedRoute>
    ),
    children: [
      { index: true, element: <DashboardPage /> },
      { path: 'payments', element: <PaymentsPage /> },
      { path: 'draw', element: <DrawPage /> },
      { path: 'savings', element: <SavingsPage /> },
      { path: 'consumption', element: <ConsumptionPage /> },
      {
        path: 'members',
        element: (
          <ProtectedRoute allowedRoles={['ADMIN', 'BENDAHARA']}>
            <MembersPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'programs',
        element: (
          <ProtectedRoute allowedRoles={['ADMIN']}>
            <ProgramsPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'ledger',
        element: (
          <ProtectedRoute allowedRoles={['ADMIN', 'BENDAHARA']}>
            <LedgerPage />
          </ProtectedRoute>
        ),
      },
      {
        path: 'users',
        element: (
          <ProtectedRoute allowedRoles={['ADMIN']}>
            <UsersPage />
          </ProtectedRoute>
        ),
      },
      { path: 'reports', element: <ReportsPage /> },
      { path: 'settings', element: <SettingsPage /> },
    ],
  },
  {
    path: '*',
    element: <Navigate to="/" replace />,
  },
]);
