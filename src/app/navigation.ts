import {
  CreditCard,
  Dices,
  FileBarChart2,
  LayoutDashboard,
  PiggyBank,
  Settings,
  Sliders,
  Users,
  Utensils,
  type LucideIcon,
} from 'lucide-react';
import type { AppRole } from '@/types/database';

export type NavSection = 'UTAMA' | 'KEUANGAN' | 'KELOLA';

export interface NavItem {
  label: string;
  shortLabel: string;
  path: string;
  icon: LucideIcon;
  section: NavSection;
  allowedRoles: AppRole[];
  showOnMobileBottom?: boolean;
}

export const NAV_SECTION_LABELS: Record<NavSection, string> = {
  UTAMA: 'Menu Utama',
  KEUANGAN: 'Keuangan',
  KELOLA: 'Kelola',
};

export const APP_NAVIGATION: NavItem[] = [
  {
    label: 'Beranda',
    shortLabel: 'Beranda',
    path: '/',
    icon: LayoutDashboard,
    section: 'UTAMA',
    allowedRoles: ['ADMIN', 'BENDAHARA', 'MEMBER'],
    showOnMobileBottom: true,
  },
  {
    label: 'Pembayaran',
    shortLabel: 'Bayar',
    path: '/payments',
    icon: CreditCard,
    section: 'UTAMA',
    allowedRoles: ['ADMIN', 'BENDAHARA', 'MEMBER'],
    showOnMobileBottom: true,
  },
  {
    label: 'Undian Arisan',
    shortLabel: 'Undian',
    path: '/draw',
    icon: Dices,
    section: 'UTAMA',
    allowedRoles: ['ADMIN', 'BENDAHARA', 'MEMBER'],
    showOnMobileBottom: true,
  },
  {
    label: 'Tabungan Jalan-Jalan',
    shortLabel: 'Tabungan',
    path: '/savings',
    icon: PiggyBank,
    section: 'KEUANGAN',
    allowedRoles: ['ADMIN', 'BENDAHARA', 'MEMBER'],
    showOnMobileBottom: true,
  },
  {
    label: 'Kas Konsumsi',
    shortLabel: 'Konsumsi',
    path: '/consumption',
    icon: Utensils,
    section: 'KEUANGAN',
    allowedRoles: ['ADMIN', 'BENDAHARA', 'MEMBER'],
  },
  {
    label: 'Laporan & Kas',
    shortLabel: 'Laporan',
    path: '/reports',
    icon: FileBarChart2,
    section: 'KEUANGAN',
    allowedRoles: ['ADMIN', 'BENDAHARA', 'MEMBER'],
    showOnMobileBottom: true,
  },
  {
    label: 'Daftar Anggota',
    shortLabel: 'Anggota',
    path: '/members',
    icon: Users,
    section: 'KELOLA',
    allowedRoles: ['ADMIN', 'BENDAHARA'],
  },
  {
    label: 'Atur Arisan',
    shortLabel: 'Atur',
    path: '/programs',
    icon: Sliders,
    section: 'KELOLA',
    allowedRoles: ['ADMIN'],
  },
  {
    label: 'Pengaturan',
    shortLabel: 'Setting',
    path: '/settings',
    icon: Settings,
    section: 'KELOLA',
    allowedRoles: ['ADMIN', 'BENDAHARA', 'MEMBER'],
  },
];
