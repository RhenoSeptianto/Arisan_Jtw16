-- ============================================================================
-- 005_rls_policies.sql
-- Row Level Security (RLS) & Role Authorization Helpers
-- Prinsip:
--   1. MEMBER (Kode Keluarga) = 100% Read-Only (SELECT saja).
--   2. BENDAHARA & ADMIN melakukan seluruh mutasi keuangan melalui Atomic RPC.
--   3. Tabel ledger & audit_logs tidak memiliki policy write langsung.
-- ============================================================================

-- Helper functions (SECURITY DEFINER untuk menghindari recursion RLS)
CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS public.app_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role
  FROM public.profiles
  WHERE id = auth.uid() AND is_active = TRUE
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_active_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_role() = 'ADMIN'::public.app_role;
$$;

CREATE OR REPLACE FUNCTION public.is_treasurer_or_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_user_role() IN ('ADMIN'::public.app_role, 'BENDAHARA'::public.app_role);
$$;

-- Aktifkan RLS pada seluruh 16 tabel
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.programs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.program_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.program_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contribution_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.savings_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.financial_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.draw_rounds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.draw_candidates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.draw_winners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payouts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consumption_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 1. profiles
DROP POLICY IF EXISTS profiles_select ON public.profiles;
CREATE POLICY profiles_select ON public.profiles
  FOR SELECT TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS profiles_update_self_or_admin ON public.profiles;
CREATE POLICY profiles_update_self_or_admin ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.is_admin() OR (id = auth.uid() AND public.current_user_role() <> 'MEMBER'::public.app_role))
  WITH CHECK (public.is_admin() OR (id = auth.uid() AND role = public.current_user_role()));

-- 2. app_settings
DROP POLICY IF EXISTS app_settings_select ON public.app_settings;
CREATE POLICY app_settings_select ON public.app_settings
  FOR SELECT TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS app_settings_admin_write ON public.app_settings;
CREATE POLICY app_settings_admin_write ON public.app_settings
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 3. members
DROP POLICY IF EXISTS members_select ON public.members;
CREATE POLICY members_select ON public.members
  FOR SELECT TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS members_admin_write ON public.members;
CREATE POLICY members_admin_write ON public.members
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 4. programs
DROP POLICY IF EXISTS programs_select ON public.programs;
CREATE POLICY programs_select ON public.programs
  FOR SELECT TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS programs_admin_write ON public.programs;
CREATE POLICY programs_admin_write ON public.programs
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 5. program_settings
DROP POLICY IF EXISTS program_settings_select ON public.program_settings;
CREATE POLICY program_settings_select ON public.program_settings
  FOR SELECT TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS program_settings_admin_write ON public.program_settings;
CREATE POLICY program_settings_admin_write ON public.program_settings
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 6. program_members
DROP POLICY IF EXISTS program_members_select ON public.program_members;
CREATE POLICY program_members_select ON public.program_members
  FOR SELECT TO authenticated
  USING (public.is_active_user());

DROP POLICY IF EXISTS program_members_admin_write ON public.program_members;
CREATE POLICY program_members_admin_write ON public.program_members
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 7–15. Tabel Operasional & Keuangan (SELECT untuk semua user aktif; WRITE wajib via Atomic RPC)
DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'contribution_schedules',
    'payments',
    'savings_accounts',
    'financial_ledger',
    'draw_rounds',
    'draw_candidates',
    'draw_winners',
    'payouts',
    'consumption_expenses'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I_select ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_select ON public.%I FOR SELECT TO authenticated USING (public.is_active_user());',
      tbl,
      tbl
    );
  END LOOP;
END $$;

-- 16. audit_logs (hanya Pengurus: ADMIN & BENDAHARA yang bisa membaca; write hanya via RPC)
DROP POLICY IF EXISTS audit_logs_select_staff ON public.audit_logs;
CREATE POLICY audit_logs_select_staff ON public.audit_logs
  FOR SELECT TO authenticated
  USING (public.is_treasurer_or_admin());
