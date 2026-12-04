-- ============================================================================
-- 001_extensions_and_enums.sql
-- Arisan JTW 16 Family — Extensions & Domain ENUMs (Idempotent)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'app_role') THEN
    CREATE TYPE public.app_role AS ENUM ('ADMIN', 'BENDAHARA', 'MEMBER');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'program_type') THEN
    CREATE TYPE public.program_type AS ENUM ('ARISAN', 'TABUNGAN', 'ARISAN_TABUNGAN');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'program_status') THEN
    CREATE TYPE public.program_status AS ENUM ('DRAFT', 'ACTIVE', 'COMPLETED', 'ARCHIVED');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payout_method') THEN
    CREATE TYPE public.payout_method AS ENUM ('FULL_POT', 'SPLIT_POT', 'FIXED_PAYOUT');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payment_method') THEN
    CREATE TYPE public.payment_method AS ENUM ('TRANSFER', 'CASH');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payment_status') THEN
    CREATE TYPE public.payment_status AS ENUM ('UNPAID', 'PENDING', 'VERIFIED', 'REJECTED', 'CANCELLED');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'draw_status') THEN
    CREATE TYPE public.draw_status AS ENUM ('DRAFT', 'EXECUTED', 'APPROVED', 'CANCELLED');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payout_type') THEN
    CREATE TYPE public.payout_type AS ENUM ('ARISAN_WIN', 'SAVINGS_WITHDRAWAL', 'TRIP_DISBURSEMENT');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'payout_status') THEN
    CREATE TYPE public.payout_status AS ENUM ('PENDING', 'DISBURSED', 'CANCELLED');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'fund_bucket') THEN
    CREATE TYPE public.fund_bucket AS ENUM ('ARISAN', 'SAVINGS', 'CONSUMPTION', 'OPERATIONAL');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ledger_direction') THEN
    CREATE TYPE public.ledger_direction AS ENUM ('CREDIT', 'DEBIT');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ledger_category') THEN
    CREATE TYPE public.ledger_category AS ENUM (
      'ARISAN_CONTRIBUTION',
      'ARISAN_PAYOUT',
      'ARISAN_TO_SAVINGS_DEDUCTION',
      'SAVINGS_DEPOSIT',
      'SAVINGS_WITHDRAWAL',
      'CONSUMPTION_FEE',
      'CONSUMPTION_EXPENSE',
      'ADJUSTMENT',
      'REFUND',
      'REVERSAL'
    );
  END IF;
END $$;


-- ============================================================================
-- 002_core_tables.sql
-- Core tables: profiles, app_settings, members, programs, program_settings,
-- program_members, contribution_schedules, payments, savings_accounts
-- ============================================================================

-- 1. profiles (1:1 dengan auth.users — Admin, Multi-Bendahara, & 1 akun Anggota)
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role public.app_role NOT NULL DEFAULT 'MEMBER',
  phone TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. app_settings (Singleton pengaturan keluarga JTW 16 Family)
CREATE TABLE IF NOT EXISTS public.app_settings (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  family_name TEXT NOT NULL DEFAULT 'Arisan JTW 16 Family',
  bank_accounts JSONB NOT NULL DEFAULT '[]'::jsonb,
  announcement TEXT,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. members (Master daftar anggota keluarga — tidak wajib punya akun login)
CREATE TABLE IF NOT EXISTS public.members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name TEXT NOT NULL,
  nickname TEXT,
  phone TEXT,
  notes TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_members_active_name ON public.members (is_active, full_name);

-- 4. programs (Putaran/Program lintas tahun, misal Putaran 2027, 2028, dst.)
CREATE TABLE IF NOT EXISTS public.programs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  description TEXT,
  type public.program_type NOT NULL DEFAULT 'ARISAN_TABUNGAN',
  status public.program_status NOT NULL DEFAULT 'DRAFT',
  start_date DATE NOT NULL,
  trip_target_month DATE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_programs_status ON public.programs (status, start_date DESC);

-- 5. program_settings (Konfigurasi dinamis per program, satuan BIGINT Rupiah)
CREATE TABLE IF NOT EXISTS public.program_settings (
  program_id UUID PRIMARY KEY REFERENCES public.programs(id) ON DELETE CASCADE,
  arisan_amount BIGINT NOT NULL DEFAULT 100000 CHECK (arisan_amount >= 0),
  savings_amount BIGINT NOT NULL DEFAULT 50000 CHECK (savings_amount >= 0),
  consumption_amount BIGINT NOT NULL DEFAULT 10000 CHECK (consumption_amount >= 0),
  total_periods INT NOT NULL DEFAULT 12 CHECK (total_periods > 0),
  winners_per_period INT NOT NULL DEFAULT 2 CHECK (winners_per_period >= 0),
  payout_method public.payout_method NOT NULL DEFAULT 'SPLIT_POT',
  fixed_payout_amount BIGINT CHECK (fixed_payout_amount IS NULL OR fixed_payout_amount > 0),
  winner_savings_deduction BIGINT NOT NULL DEFAULT 500000 CHECK (winner_savings_deduction >= 0),
  allow_repeat_winner BOOLEAN NOT NULL DEFAULT FALSE,
  require_all_paid_for_draw BOOLEAN NOT NULL DEFAULT TRUE,
  due_day INT NOT NULL DEFAULT 28 CHECK (due_day BETWEEN 1 AND 31),
  savings_goal_label TEXT NOT NULL DEFAULT 'Dana Jalan-Jalan Oktober',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_full_pot_single_winner CHECK (
    payout_method <> 'FULL_POT' OR winners_per_period = 1
  ),
  CONSTRAINT chk_fixed_payout_required CHECK (
    payout_method <> 'FIXED_PAYOUT' OR fixed_payout_amount IS NOT NULL
  )
);

-- 6. program_members (Peserta / slot dalam program — mendukung 1 orang pegang >1 slot)
CREATE TABLE IF NOT EXISTS public.program_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id UUID NOT NULL REFERENCES public.programs(id) ON DELETE CASCADE,
  member_id UUID NOT NULL REFERENCES public.members(id) ON DELETE RESTRICT,
  slot_number INT NOT NULL CHECK (slot_number > 0),
  slot_label TEXT NOT NULL,
  has_won BOOLEAN NOT NULL DEFAULT FALSE,
  won_period INT CHECK (won_period IS NULL OR won_period > 0),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (program_id, slot_number)
);

CREATE INDEX IF NOT EXISTS idx_program_members_program ON public.program_members (program_id, is_active, has_won);
CREATE INDEX IF NOT EXISTS idx_program_members_member ON public.program_members (member_id);

-- 7. contribution_schedules (Tagihan iuran per peserta per pertemuan)
CREATE TABLE IF NOT EXISTS public.contribution_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id UUID NOT NULL REFERENCES public.programs(id) ON DELETE CASCADE,
  program_member_id UUID NOT NULL REFERENCES public.program_members(id) ON DELETE CASCADE,
  period_number INT NOT NULL CHECK (period_number > 0),
  period_label TEXT NOT NULL,
  due_date DATE NOT NULL,
  arisan_due BIGINT NOT NULL CHECK (arisan_due >= 0),
  savings_due BIGINT NOT NULL CHECK (savings_due >= 0),
  consumption_due BIGINT NOT NULL CHECK (consumption_due >= 0),
  total_due BIGINT GENERATED ALWAYS AS (arisan_due + savings_due + consumption_due) STORED,
  status public.payment_status NOT NULL DEFAULT 'UNPAID',
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (program_id, program_member_id, period_number)
);

CREATE INDEX IF NOT EXISTS idx_schedules_program_period ON public.contribution_schedules (program_id, period_number, status);
CREATE INDEX IF NOT EXISTS idx_schedules_member ON public.contribution_schedules (program_member_id, period_number);

-- 8. payments (Pembayaran Transfer & Cash oleh Multi-Bendahara)
CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id UUID NOT NULL REFERENCES public.programs(id) ON DELETE RESTRICT,
  schedule_id UUID NOT NULL REFERENCES public.contribution_schedules(id) ON DELETE RESTRICT,
  program_member_id UUID NOT NULL REFERENCES public.program_members(id) ON DELETE RESTRICT,
  payment_method public.payment_method NOT NULL,
  amount_paid BIGINT NOT NULL CHECK (amount_paid > 0),
  proof_path TEXT,
  notes TEXT,
  status public.payment_status NOT NULL DEFAULT 'VERIFIED',
  idempotency_key TEXT NOT NULL UNIQUE,
  recorded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  verified_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  verified_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payments_program_status ON public.payments (program_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payments_schedule ON public.payments (schedule_id);
CREATE INDEX IF NOT EXISTS idx_payments_verified_by ON public.payments (verified_by, payment_method);

-- 9. savings_accounts (Ringkasan saldo tabungan per peserta per program)
CREATE TABLE IF NOT EXISTS public.savings_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id UUID NOT NULL REFERENCES public.programs(id) ON DELETE CASCADE,
  program_member_id UUID NOT NULL REFERENCES public.program_members(id) ON DELETE CASCADE,
  opening_balance BIGINT NOT NULL DEFAULT 0 CHECK (opening_balance >= 0),
  total_regular_deposited BIGINT NOT NULL DEFAULT 0 CHECK (total_regular_deposited >= 0),
  total_win_deduction_deposited BIGINT NOT NULL DEFAULT 0 CHECK (total_win_deduction_deposited >= 0),
  total_withdrawn BIGINT NOT NULL DEFAULT 0 CHECK (total_withdrawn >= 0),
  current_balance BIGINT GENERATED ALWAYS AS (
    opening_balance + total_regular_deposited + total_win_deduction_deposited - total_withdrawn
  ) STORED,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (program_id, program_member_id),
  CONSTRAINT chk_savings_non_negative CHECK (
    opening_balance + total_regular_deposited + total_win_deduction_deposited >= total_withdrawn
  )
);

CREATE INDEX IF NOT EXISTS idx_savings_accounts_program ON public.savings_accounts (program_id);


-- ============================================================================
-- 003_financial_and_draw_tables.sql
-- Financial Ledger (append-only), Draw Engine, Payouts, Consumption Expenses, Audit Logs
-- ============================================================================

-- 10. financial_ledger (Append-Only — sumber kebenaran seluruh arus uang)
CREATE TABLE IF NOT EXISTS public.financial_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id UUID NOT NULL REFERENCES public.programs(id) ON DELETE RESTRICT,
  program_member_id UUID REFERENCES public.program_members(id) ON DELETE RESTRICT,
  period_number INT CHECK (period_number IS NULL OR period_number > 0),
  fund_bucket public.fund_bucket NOT NULL,
  category public.ledger_category NOT NULL,
  direction public.ledger_direction NOT NULL,
  amount BIGINT NOT NULL CHECK (amount > 0),
  reference_type TEXT NOT NULL,
  reference_id UUID NOT NULL,
  reversal_of_id UUID REFERENCES public.financial_ledger(id) ON DELETE RESTRICT,
  description TEXT NOT NULL,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  verified_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ledger_program_bucket ON public.financial_ledger (program_id, fund_bucket, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ledger_member ON public.financial_ledger (program_member_id, fund_bucket);
CREATE INDEX IF NOT EXISTS idx_ledger_reference ON public.financial_ledger (reference_type, reference_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_ledger_single_reversal
  ON public.financial_ledger (reversal_of_id)
  WHERE reversal_of_id IS NOT NULL;

-- 11. draw_rounds (Sesi pengundian per pertemuan)
CREATE TABLE IF NOT EXISTS public.draw_rounds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id UUID NOT NULL REFERENCES public.programs(id) ON DELETE RESTRICT,
  period_number INT NOT NULL CHECK (period_number > 0),
  period_label TEXT NOT NULL,
  status public.draw_status NOT NULL DEFAULT 'DRAFT',
  total_pot_amount BIGINT NOT NULL DEFAULT 0 CHECK (total_pot_amount >= 0),
  winner_count INT NOT NULL CHECK (winner_count > 0),
  random_seed_hash TEXT,
  executed_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  executed_at TIMESTAMPTZ,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  approved_at TIMESTAMPTZ,
  cancellation_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Mencegah pengundian ganda untuk periode yang sudah berjalan/disahkan
CREATE UNIQUE INDEX IF NOT EXISTS uq_active_draw_round
  ON public.draw_rounds (program_id, period_number)
  WHERE status IN ('EXECUTED', 'APPROVED');

CREATE INDEX IF NOT EXISTS idx_draw_rounds_program ON public.draw_rounds (program_id, period_number);

-- 12. draw_candidates (Snapshot permanen daftar kandidat saat undian dijalankan)
CREATE TABLE IF NOT EXISTS public.draw_candidates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  draw_round_id UUID NOT NULL REFERENCES public.draw_rounds(id) ON DELETE CASCADE,
  program_member_id UUID NOT NULL REFERENCES public.program_members(id) ON DELETE RESTRICT,
  snapshot_label TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (draw_round_id, program_member_id)
);

-- 13. draw_winners (Pemenang resmi hasil undian)
CREATE TABLE IF NOT EXISTS public.draw_winners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  draw_round_id UUID NOT NULL REFERENCES public.draw_rounds(id) ON DELETE CASCADE,
  program_member_id UUID NOT NULL REFERENCES public.program_members(id) ON DELETE RESTRICT,
  win_order INT NOT NULL CHECK (win_order > 0),
  gross_amount BIGINT NOT NULL CHECK (gross_amount > 0),
  savings_deduction BIGINT NOT NULL DEFAULT 0 CHECK (savings_deduction >= 0 AND savings_deduction < gross_amount),
  net_payout_amount BIGINT GENERATED ALWAYS AS (gross_amount - savings_deduction) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (draw_round_id, program_member_id),
  UNIQUE (draw_round_id, win_order)
);

-- 14. payouts (Pencairan hadiah arisan & penarikan/pencairan tabungan jalan-jalan)
CREATE TABLE IF NOT EXISTS public.payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id UUID NOT NULL REFERENCES public.programs(id) ON DELETE RESTRICT,
  program_member_id UUID REFERENCES public.program_members(id) ON DELETE RESTRICT,
  payout_type public.payout_type NOT NULL,
  draw_winner_id UUID UNIQUE REFERENCES public.draw_winners(id) ON DELETE RESTRICT,
  gross_amount BIGINT NOT NULL CHECK (gross_amount > 0),
  savings_deduction BIGINT NOT NULL DEFAULT 0 CHECK (savings_deduction >= 0 AND savings_deduction < gross_amount),
  net_amount BIGINT GENERATED ALWAYS AS (gross_amount - savings_deduction) STORED,
  payment_method public.payment_method NOT NULL DEFAULT 'TRANSFER',
  proof_path TEXT,
  notes TEXT,
  status public.payout_status NOT NULL DEFAULT 'PENDING',
  disbursed_by UUID REFERENCES public.profiles(id) ON DELETE RESTRICT,
  disbursed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payouts_program_status ON public.payouts (program_id, status, created_at DESC);

-- 15. consumption_expenses (Pengeluaran Kas Konsumsi)
CREATE TABLE IF NOT EXISTS public.consumption_expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  program_id UUID NOT NULL REFERENCES public.programs(id) ON DELETE RESTRICT,
  period_number INT CHECK (period_number IS NULL OR period_number > 0),
  expense_date DATE NOT NULL,
  amount BIGINT NOT NULL CHECK (amount > 0),
  recipient_or_note TEXT NOT NULL,
  proof_path TEXT,
  recorded_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_consumption_expenses_program ON public.consumption_expenses (program_id, expense_date DESC);

-- 16. audit_logs (Jejak audit permanen — Append-Only)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  old_data JSONB,
  new_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON public.audit_logs (entity_type, entity_id);


-- ============================================================================
-- 004_views_and_triggers.sql
-- Triggers: updated_at, ledger/audit immutability, settings lock, auth sync
-- Views: Ledger-backed balances, treasurer cash summary, savings reconciliation
-- ============================================================================

-- 1. Trigger updated_at otomatis
CREATE OR REPLACE FUNCTION public.trg_set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DO $$
DECLARE
  tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'profiles',
    'app_settings',
    'members',
    'programs',
    'program_settings',
    'program_members',
    'contribution_schedules',
    'payments',
    'savings_accounts',
    'draw_rounds',
    'payouts'
  ]
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS set_updated_at_%I ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE TRIGGER set_updated_at_%I BEFORE UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.trg_set_updated_at();',
      tbl,
      tbl
    );
  END LOOP;
END $$;

-- 2. Trigger Immutability pada financial_ledger & audit_logs
CREATE OR REPLACE FUNCTION public.trg_prevent_immutable_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Tabel % bersifat immutable (append-only). Gunakan reversal transaction untuk koreksi.', TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS prevent_ledger_update_delete ON public.financial_ledger;
CREATE TRIGGER prevent_ledger_update_delete
  BEFORE UPDATE OR DELETE ON public.financial_ledger
  FOR EACH ROW EXECUTE FUNCTION public.trg_prevent_immutable_mutation();

DROP TRIGGER IF EXISTS prevent_audit_update_delete ON public.audit_logs;
CREATE TRIGGER prevent_audit_update_delete
  BEFORE UPDATE OR DELETE ON public.audit_logs
  FOR EACH ROW EXECUTE FUNCTION public.trg_prevent_immutable_mutation();

-- 3. Trigger Proteksi Histori: kunci nominal inti program_settings setelah ada transaksi ledger
CREATE OR REPLACE FUNCTION public.trg_lock_program_settings_after_ledger()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_has_ledger BOOLEAN;
BEGIN
  IF (
    NEW.arisan_amount IS DISTINCT FROM OLD.arisan_amount OR
    NEW.savings_amount IS DISTINCT FROM OLD.savings_amount OR
    NEW.consumption_amount IS DISTINCT FROM OLD.consumption_amount OR
    NEW.winner_savings_deduction IS DISTINCT FROM OLD.winner_savings_deduction
  ) THEN
    SELECT EXISTS (
      SELECT 1 FROM public.financial_ledger WHERE program_id = NEW.program_id
    ) INTO v_has_ledger;

    IF v_has_ledger THEN
      RAISE EXCEPTION 'Nominal iuran dan potongan tabungan tidak dapat diubah setelah ada transaksi terverifikasi. Buat Program/Putaran baru untuk aturan berbeda.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS lock_program_settings_after_ledger ON public.program_settings;
CREATE TRIGGER lock_program_settings_after_ledger
  BEFORE UPDATE ON public.program_settings
  FOR EACH ROW EXECUTE FUNCTION public.trg_lock_program_settings_after_ledger();

-- 4. Auto-sync auth.users -> public.profiles
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_username TEXT;
  v_full_name TEXT;
  v_role public.app_role;
BEGIN
  v_username := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'username'), ''),
    SPLIT_PART(COALESCE(NEW.email, NEW.id::text), '@', 1)
  );
  v_full_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
    INITCAP(v_username)
  );
  v_role := COALESCE(
    NULLIF(UPPER(NEW.raw_user_meta_data ->> 'role'), '')::public.app_role,
    'MEMBER'::public.app_role
  );

  INSERT INTO public.profiles (id, username, full_name, role)
  VALUES (NEW.id, LOWER(v_username), v_full_name, v_role)
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- 5. VIEW: Saldo per Kantong Dana (100% dihitung dari financial_ledger)
CREATE OR REPLACE VIEW public.v_program_bucket_balances
WITH (security_invoker = true) AS
SELECT
  program_id,
  fund_bucket,
  COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE 0 END), 0)::BIGINT AS total_credit,
  COALESCE(SUM(CASE WHEN direction = 'DEBIT' THEN amount ELSE 0 END), 0)::BIGINT AS total_debit,
  COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE -amount END), 0)::BIGINT AS current_balance
FROM public.financial_ledger
GROUP BY program_id, fund_bucket;

-- 6. VIEW: Rekap Pembayaran Cash & Transfer per Bendahara
CREATE OR REPLACE VIEW public.v_treasurer_collection_summary
WITH (security_invoker = true) AS
SELECT
  p.program_id,
  p.verified_by AS treasurer_id,
  pr.full_name AS treasurer_name,
  p.payment_method,
  COUNT(*)::INT AS transaction_count,
  COALESCE(SUM(p.amount_paid), 0)::BIGINT AS total_collected
FROM public.payments p
JOIN public.profiles pr ON pr.id = p.verified_by
WHERE p.status = 'VERIFIED'
GROUP BY p.program_id, p.verified_by, pr.full_name, p.payment_method;

-- 7. VIEW: Rekonsiliasi Saldo Tabungan (savings_accounts vs financial_ledger)
CREATE OR REPLACE VIEW public.v_savings_reconciliation
WITH (security_invoker = true) AS
WITH ledger_savings AS (
  SELECT
    program_id,
    program_member_id,
    COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE -amount END), 0)::BIGINT AS ledger_balance
  FROM public.financial_ledger
  WHERE fund_bucket = 'SAVINGS' AND program_member_id IS NOT NULL
  GROUP BY program_id, program_member_id
)
SELECT
  sa.program_id,
  sa.program_member_id,
  pm.slot_label,
  sa.opening_balance,
  sa.total_regular_deposited,
  sa.total_win_deduction_deposited,
  sa.total_withdrawn,
  sa.current_balance AS account_balance,
  (sa.opening_balance + COALESCE(ls.ledger_balance, 0))::BIGINT AS ledger_computed_balance,
  (sa.current_balance - (sa.opening_balance + COALESCE(ls.ledger_balance, 0)))::BIGINT AS discrepancy
FROM public.savings_accounts sa
JOIN public.program_members pm ON pm.id = sa.program_member_id
LEFT JOIN ledger_savings ls
  ON ls.program_id = sa.program_id AND ls.program_member_id = sa.program_member_id;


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


-- ============================================================================
-- 006_rpc_functions.sql
-- Atomic Transactional PostgreSQL RPC Functions (SECURITY DEFINER)
-- ============================================================================

-- Internal helper: tulis audit log secara konsisten
CREATE OR REPLACE FUNCTION public._write_audit_log(
  p_action TEXT,
  p_entity_type TEXT,
  p_entity_id UUID,
  p_old_data JSONB DEFAULT NULL,
  p_new_data JSONB DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_name TEXT;
BEGIN
  SELECT full_name INTO v_actor_name
  FROM public.profiles
  WHERE id = auth.uid();

  INSERT INTO public.audit_logs (
    actor_id, actor_name, action, entity_type, entity_id, old_data, new_data
  ) VALUES (
    auth.uid(),
    COALESCE(v_actor_name, 'System'),
    p_action,
    p_entity_type,
    p_entity_id,
    p_old_data,
    p_new_data
  );
END;
$$;

REVOKE ALL ON FUNCTION public._write_audit_log(TEXT, TEXT, UUID, JSONB, JSONB) FROM PUBLIC;

-- ============================================================================
-- RPC 1: Generate jadwal tagihan & inisialisasi akun tabungan per program
-- ============================================================================
CREATE OR REPLACE FUNCTION public.generate_program_schedules(p_program_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_program public.programs%ROWTYPE;
  v_settings public.program_settings%ROWTYPE;
  v_member RECORD;
  v_period INT;
  v_period_month DATE;
  v_due_date DATE;
  v_last_day_of_month INT;
  v_created_schedules INT := 0;
  v_created_savings INT := 0;
  v_month_names TEXT[] := ARRAY[
    'Januari','Februari','Maret','April','Mei','Juni',
    'Juli','Agustus','September','Oktober','November','Desember'
  ];
  v_period_label TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya ADMIN yang dapat membuat jadwal tagihan program.';
  END IF;

  SELECT * INTO v_program FROM public.programs WHERE id = p_program_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Program tidak ditemukan.';
  END IF;

  SELECT * INTO v_settings FROM public.program_settings WHERE program_id = p_program_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pengaturan program belum dibuat.';
  END IF;

  FOR v_member IN
    SELECT id FROM public.program_members
    WHERE program_id = p_program_id AND is_active = TRUE
  LOOP
    INSERT INTO public.savings_accounts (program_id, program_member_id)
    VALUES (p_program_id, v_member.id)
    ON CONFLICT (program_id, program_member_id) DO NOTHING;

    IF FOUND THEN
      v_created_savings := v_created_savings + 1;
    END IF;

    FOR v_period IN 1..v_settings.total_periods LOOP
      v_period_month := (date_trunc('month', v_program.start_date) + ((v_period - 1) || ' months')::interval)::date;
      v_last_day_of_month := EXTRACT(DAY FROM (date_trunc('month', v_period_month) + interval '1 month - 1 day'))::INT;
      v_due_date := make_date(
        EXTRACT(YEAR FROM v_period_month)::INT,
        EXTRACT(MONTH FROM v_period_month)::INT,
        LEAST(v_settings.due_day, v_last_day_of_month)
      );
      v_period_label := v_month_names[EXTRACT(MONTH FROM v_period_month)::INT] || ' ' || EXTRACT(YEAR FROM v_period_month)::INT;

      INSERT INTO public.contribution_schedules (
        program_id, program_member_id, period_number, period_label, due_date,
        arisan_due, savings_due, consumption_due
      ) VALUES (
        p_program_id, v_member.id, v_period, v_period_label, v_due_date,
        v_settings.arisan_amount, v_settings.savings_amount, v_settings.consumption_amount
      )
      ON CONFLICT (program_id, program_member_id, period_number) DO NOTHING;

      IF FOUND THEN
        v_created_schedules := v_created_schedules + 1;
      END IF;
    END LOOP;
  END LOOP;

  PERFORM public._write_audit_log(
    'SCHEDULES_GENERATED',
    'programs',
    p_program_id,
    NULL,
    jsonb_build_object(
      'created_schedules', v_created_schedules,
      'created_savings_accounts', v_created_savings
    )
  );

  RETURN jsonb_build_object(
    'created_schedules', v_created_schedules,
    'created_savings_accounts', v_created_savings
  );
END;
$$;

-- ============================================================================
-- RPC 2: Catat & Verifikasi Pembayaran (TF / Cash) — Multi-Bendahara & Idempoten
-- Otomatis memecah Rp160k -> Arisan Rp100k + Tabungan Rp50k + Konsumsi Rp10k
-- ============================================================================
CREATE OR REPLACE FUNCTION public.record_payment_and_verify(
  p_schedule_id UUID,
  p_payment_method public.payment_method,
  p_idempotency_key TEXT,
  p_proof_path TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_schedule public.contribution_schedules%ROWTYPE;
  v_member_label TEXT;
  v_existing_payment_id UUID;
  v_payment_id UUID;
  v_actor UUID := auth.uid();
BEGIN
  IF NOT public.is_treasurer_or_admin() THEN
    RAISE EXCEPTION 'Hanya BENDAHARA atau ADMIN yang dapat memverifikasi pembayaran.';
  END IF;

  IF p_idempotency_key IS NULL OR LENGTH(TRIM(p_idempotency_key)) < 8 THEN
    RAISE EXCEPTION 'Idempotency key wajib diisi.';
  END IF;

  -- Cek idempotency agar klik ganda tidak memproses ulang
  SELECT id INTO v_existing_payment_id
  FROM public.payments
  WHERE idempotency_key = p_idempotency_key;

  IF v_existing_payment_id IS NOT NULL THEN
    RETURN jsonb_build_object('payment_id', v_existing_payment_id, 'idempotent_hit', TRUE);
  END IF;

  -- Kunci baris tagihan agar 2 bendahara tidak bisa memverifikasi tagihan yang sama bersamaan
  SELECT * INTO v_schedule
  FROM public.contribution_schedules
  WHERE id = p_schedule_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tagihan tidak ditemukan.';
  END IF;

  IF v_schedule.status = 'VERIFIED' THEN
    RAISE EXCEPTION 'Tagihan periode % sudah lunas diverifikasi sebelumnya.', v_schedule.period_label;
  END IF;

  SELECT slot_label INTO v_member_label
  FROM public.program_members
  WHERE id = v_schedule.program_member_id;

  -- 1. Simpan catatan pembayaran terverifikasi
  INSERT INTO public.payments (
    program_id, schedule_id, program_member_id, payment_method,
    amount_paid, proof_path, notes, status, idempotency_key,
    recorded_by, verified_by, verified_at
  ) VALUES (
    v_schedule.program_id, v_schedule.id, v_schedule.program_member_id, p_payment_method,
    v_schedule.total_due, p_proof_path, p_notes, 'VERIFIED', p_idempotency_key,
    v_actor, v_actor, now()
  )
  RETURNING id INTO v_payment_id;

  -- 2. Tandai tagihan lunas
  UPDATE public.contribution_schedules
  SET status = 'VERIFIED', paid_at = now()
  WHERE id = v_schedule.id;

  -- 3. Pecah otomatis ke Financial Ledger (3 kantong dana)
  IF v_schedule.arisan_due > 0 THEN
    INSERT INTO public.financial_ledger (
      program_id, program_member_id, period_number, fund_bucket, category,
      direction, amount, reference_type, reference_id, description,
      created_by, verified_by
    ) VALUES (
      v_schedule.program_id, v_schedule.program_member_id, v_schedule.period_number,
      'ARISAN', 'ARISAN_CONTRIBUTION', 'CREDIT', v_schedule.arisan_due,
      'PAYMENT', v_payment_id,
      format('Iuran Arisan %s - %s (%s)', v_schedule.period_label, v_member_label, p_payment_method),
      v_actor, v_actor
    );
  END IF;

  IF v_schedule.savings_due > 0 THEN
    INSERT INTO public.financial_ledger (
      program_id, program_member_id, period_number, fund_bucket, category,
      direction, amount, reference_type, reference_id, description,
      created_by, verified_by
    ) VALUES (
      v_schedule.program_id, v_schedule.program_member_id, v_schedule.period_number,
      'SAVINGS', 'SAVINGS_DEPOSIT', 'CREDIT', v_schedule.savings_due,
      'PAYMENT', v_payment_id,
      format('Tabungan Rutin %s - %s (%s)', v_schedule.period_label, v_member_label, p_payment_method),
      v_actor, v_actor
    );

    INSERT INTO public.savings_accounts (program_id, program_member_id, total_regular_deposited)
    VALUES (v_schedule.program_id, v_schedule.program_member_id, v_schedule.savings_due)
    ON CONFLICT (program_id, program_member_id)
    DO UPDATE SET total_regular_deposited = public.savings_accounts.total_regular_deposited + EXCLUDED.total_regular_deposited;
  END IF;

  IF v_schedule.consumption_due > 0 THEN
    INSERT INTO public.financial_ledger (
      program_id, program_member_id, period_number, fund_bucket, category,
      direction, amount, reference_type, reference_id, description,
      created_by, verified_by
    ) VALUES (
      v_schedule.program_id, v_schedule.program_member_id, v_schedule.period_number,
      'CONSUMPTION', 'CONSUMPTION_FEE', 'CREDIT', v_schedule.consumption_due,
      'PAYMENT', v_payment_id,
      format('Iuran Konsumsi %s - %s (%s)', v_schedule.period_label, v_member_label, p_payment_method),
      v_actor, v_actor
    );
  END IF;

  PERFORM public._write_audit_log(
    'PAYMENT_VERIFIED',
    'payments',
    v_payment_id,
    NULL,
    jsonb_build_object(
      'schedule_id', v_schedule.id,
      'member', v_member_label,
      'period', v_schedule.period_label,
      'method', p_payment_method,
      'amount', v_schedule.total_due
    )
  );

  RETURN jsonb_build_object(
    'payment_id', v_payment_id,
    'amount_paid', v_schedule.total_due,
    'idempotent_hit', FALSE
  );
END;
$$;

-- ============================================================================
-- RPC 3: Eksekusi Undian Acak Server-Side (pgcrypto)
-- Wajib 100% lunas di periode berjalan jika require_all_paid_for_draw = TRUE
-- ============================================================================
CREATE OR REPLACE FUNCTION public.execute_arisan_draw(
  p_program_id UUID,
  p_period_number INT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_settings public.program_settings%ROWTYPE;
  v_unpaid_count INT;
  v_eligible_count INT;
  v_winner_count INT;
  v_period_label TEXT;
  v_total_pot BIGINT;
  v_gross_per_winner BIGINT;
  v_deduction BIGINT;
  v_seed BYTEA;
  v_seed_hash TEXT;
  v_draw_round_id UUID;
  v_winner RECORD;
  v_order INT := 0;
  v_winner_id UUID;
  v_winners_json JSONB := '[]'::jsonb;
  v_actor UUID := auth.uid();
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya ADMIN yang dapat menjalankan undian arisan.';
  END IF;

  SELECT * INTO v_settings
  FROM public.program_settings
  WHERE program_id = p_program_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pengaturan program tidak ditemukan.';
  END IF;

  -- Pastikan belum ada undian aktif di periode ini
  IF EXISTS (
    SELECT 1 FROM public.draw_rounds
    WHERE program_id = p_program_id
      AND period_number = p_period_number
      AND status IN ('EXECUTED', 'APPROVED')
  ) THEN
    RAISE EXCEPTION 'Undian untuk pertemuan ke-% sudah dilaksanakan dan disahkan.', p_period_number;
  END IF;

  -- Ambil label periode & hitung pot arisan terverifikasi pada periode tersebut
  SELECT
    MIN(period_label),
    COUNT(*) FILTER (WHERE status <> 'VERIFIED'),
    COALESCE(SUM(arisan_due) FILTER (WHERE status = 'VERIFIED'), 0)::BIGINT
  INTO v_period_label, v_unpaid_count, v_total_pot
  FROM public.contribution_schedules
  WHERE program_id = p_program_id AND period_number = p_period_number;

  IF v_period_label IS NULL THEN
    RAISE EXCEPTION 'Jadwal tagihan untuk pertemuan ke-% belum dibuat.', p_period_number;
  END IF;

  IF v_settings.require_all_paid_for_draw AND v_unpaid_count > 0 THEN
    RAISE EXCEPTION 'Undian terkunci: masih ada % anggota yang belum lunas pada %.', v_unpaid_count, v_period_label;
  END IF;

  IF v_total_pot <= 0 THEN
    RAISE EXCEPTION 'Dana arisan terkumpul pada % masih Rp0.', v_period_label;
  END IF;

  -- Hitung kandidat sah
  SELECT COUNT(*) INTO v_eligible_count
  FROM public.program_members
  WHERE program_id = p_program_id
    AND is_active = TRUE
    AND (v_settings.allow_repeat_winner OR has_won = FALSE);

  IF v_eligible_count <= 0 THEN
    RAISE EXCEPTION 'Tidak ada kandidat tersisa yang memenuhi syarat undian.';
  END IF;

  -- Sesuaikan jumlah pemenang jika sisa kandidat di periode akhir lebih sedikit
  v_winner_count := LEAST(v_settings.winners_per_period, v_eligible_count);

  IF v_settings.payout_method = 'FULL_POT' THEN
    IF v_winner_count <> 1 THEN
      RAISE EXCEPTION 'Metode FULL_POT hanya berlaku untuk 1 pemenang.';
    END IF;
    v_gross_per_winner := v_total_pot;
  ELSIF v_settings.payout_method = 'SPLIT_POT' THEN
    IF (v_total_pot % v_winner_count) <> 0 THEN
      RAISE EXCEPTION 'Total pot Rp% tidak habis dibagi bulat untuk % pemenang.', v_total_pot, v_winner_count;
    END IF;
    v_gross_per_winner := v_total_pot / v_winner_count;
  ELSE
    v_gross_per_winner := v_settings.fixed_payout_amount;
    IF (v_gross_per_winner * v_winner_count) > v_total_pot THEN
      RAISE EXCEPTION 'Total FIXED_PAYOUT melebihi dana arisan terkumpul.';
    END IF;
  END IF;

  v_deduction := v_settings.winner_savings_deduction;
  IF v_deduction >= v_gross_per_winner THEN
    RAISE EXCEPTION 'Potongan tabungan (Rp%) tidak boleh >= hadiah bruto (Rp%).', v_deduction, v_gross_per_winner;
  END IF;

  -- Seed kriptografis server-side
  v_seed := gen_random_bytes(32);
  v_seed_hash := encode(digest(v_seed, 'sha256'), 'hex');

  INSERT INTO public.draw_rounds (
    program_id, period_number, period_label, status,
    total_pot_amount, winner_count, random_seed_hash,
    executed_by, executed_at, approved_by, approved_at
  ) VALUES (
    p_program_id, p_period_number, v_period_label, 'APPROVED',
    v_total_pot, v_winner_count, v_seed_hash,
    v_actor, now(), v_actor, now()
  )
  RETURNING id INTO v_draw_round_id;

  -- Simpan snapshot kandidat sah secara permanen
  INSERT INTO public.draw_candidates (draw_round_id, program_member_id, snapshot_label)
  SELECT v_draw_round_id, id, slot_label
  FROM public.program_members
  WHERE program_id = p_program_id
    AND is_active = TRUE
    AND (v_settings.allow_repeat_winner OR has_won = FALSE);

  -- Pilih pemenang secara acak kriptografis (HMAC/SHA256 dari seed + member_id)
  FOR v_winner IN
    SELECT dc.program_member_id, dc.snapshot_label
    FROM public.draw_candidates dc
    WHERE dc.draw_round_id = v_draw_round_id
    ORDER BY digest(v_seed || convert_to(dc.program_member_id::text, 'UTF8'), 'sha256')
    LIMIT v_winner_count
  LOOP
    v_order := v_order + 1;

    INSERT INTO public.draw_winners (
      draw_round_id, program_member_id, win_order,
      gross_amount, savings_deduction
    ) VALUES (
      v_draw_round_id, v_winner.program_member_id, v_order,
      v_gross_per_winner, v_deduction
    )
    RETURNING id INTO v_winner_id;

    UPDATE public.program_members
    SET has_won = TRUE, won_period = p_period_number
    WHERE id = v_winner.program_member_id;

    -- Buat antrian pencairan PENDING untuk Bendahara
    INSERT INTO public.payouts (
      program_id, program_member_id, payout_type, draw_winner_id,
      gross_amount, savings_deduction, status
    ) VALUES (
      p_program_id, v_winner.program_member_id, 'ARISAN_WIN', v_winner_id,
      v_gross_per_winner, v_deduction, 'PENDING'
    );

    v_winners_json := v_winners_json || jsonb_build_object(
      'win_order', v_order,
      'program_member_id', v_winner.program_member_id,
      'label', v_winner.snapshot_label,
      'gross_amount', v_gross_per_winner,
      'savings_deduction', v_deduction,
      'net_amount', v_gross_per_winner - v_deduction
    );
  END LOOP;

  PERFORM public._write_audit_log(
    'DRAW_EXECUTED',
    'draw_rounds',
    v_draw_round_id,
    NULL,
    jsonb_build_object(
      'period', v_period_label,
      'total_pot', v_total_pot,
      'seed_hash', v_seed_hash,
      'winners', v_winners_json
    )
  );

  RETURN jsonb_build_object(
    'draw_round_id', v_draw_round_id,
    'period_label', v_period_label,
    'random_seed_hash', v_seed_hash,
    'winners', v_winners_json
  );
END;
$$;

-- ============================================================================
-- RPC 4: Pembatalan Undian yang Diaudit (Hanya sebelum pencairan)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.cancel_draw_round(
  p_draw_round_id UUID,
  p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_round public.draw_rounds%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya ADMIN yang dapat membatalkan hasil undian.';
  END IF;

  IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) < 5 THEN
    RAISE EXCEPTION 'Alasan pembatalan wajib diisi minimal 5 karakter.';
  END IF;

  SELECT * INTO v_round FROM public.draw_rounds WHERE id = p_draw_round_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data undian tidak ditemukan.';
  END IF;

  IF v_round.status = 'CANCELLED' THEN
    RAISE EXCEPTION 'Undian ini sudah dibatalkan sebelumnya.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.payouts p
    JOIN public.draw_winners dw ON dw.id = p.draw_winner_id
    WHERE dw.draw_round_id = p_draw_round_id AND p.status = 'DISBURSED'
  ) THEN
    RAISE EXCEPTION 'Undian tidak dapat dibatalkan karena dana pemenang sudah dicairkan.';
  END IF;

  UPDATE public.payouts p
  SET status = 'CANCELLED', notes = 'Dibatalkan bersama undian: ' || p_reason
  FROM public.draw_winners dw
  WHERE p.draw_winner_id = dw.id AND dw.draw_round_id = p_draw_round_id;

  UPDATE public.program_members pm
  SET has_won = FALSE, won_period = NULL
  FROM public.draw_winners dw
  WHERE pm.id = dw.program_member_id AND dw.draw_round_id = p_draw_round_id;

  UPDATE public.draw_rounds
  SET status = 'CANCELLED', cancellation_reason = p_reason
  WHERE id = p_draw_round_id;

  PERFORM public._write_audit_log(
    'DRAW_CANCELLED',
    'draw_rounds',
    p_draw_round_id,
    jsonb_build_object('status', v_round.status),
    jsonb_build_object('status', 'CANCELLED', 'reason', p_reason)
  );
END;
$$;

-- ============================================================================
-- RPC 5: Proses Pencairan Pemenang Arisan + Potongan Tabungan Otomatis
-- Contoh: Rp1.200.000 -> Rp700.000 ke pemenang + Rp500.000 langsung ke saldo tabungan pemenang
-- ============================================================================
CREATE OR REPLACE FUNCTION public.disburse_winner_payout(
  p_payout_id UUID,
  p_payment_method public.payment_method,
  p_proof_path TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payout public.payouts%ROWTYPE;
  v_arisan_balance BIGINT;
  v_member_label TEXT;
  v_period_number INT;
  v_period_label TEXT;
  v_actor UUID := auth.uid();
BEGIN
  IF NOT public.is_treasurer_or_admin() THEN
    RAISE EXCEPTION 'Hanya BENDAHARA atau ADMIN yang dapat memproses pencairan pemenang.';
  END IF;

  SELECT * INTO v_payout FROM public.payouts WHERE id = p_payout_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Data pencairan tidak ditemukan.';
  END IF;

  IF v_payout.payout_type <> 'ARISAN_WIN' THEN
    RAISE EXCEPTION 'RPC ini khusus untuk pencairan pemenang arisan.';
  END IF;

  IF v_payout.status <> 'PENDING' THEN
    RAISE EXCEPTION 'Pencairan ini berstatus %, tidak dapat diproses lagi.', v_payout.status;
  END IF;

  -- Validasi saldo kas ARISAN dari financial_ledger
  SELECT COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE -amount END), 0)::BIGINT
  INTO v_arisan_balance
  FROM public.financial_ledger
  WHERE program_id = v_payout.program_id AND fund_bucket = 'ARISAN';

  IF v_arisan_balance < v_payout.gross_amount THEN
    RAISE EXCEPTION 'Saldo kas Arisan (Rp%) tidak mencukupi untuk pencairan bruto Rp%.', v_arisan_balance, v_payout.gross_amount;
  END IF;

  SELECT pm.slot_label, dr.period_number, dr.period_label
  INTO v_member_label, v_period_number, v_period_label
  FROM public.draw_winners dw
  JOIN public.draw_rounds dr ON dr.id = dw.draw_round_id
  JOIN public.program_members pm ON pm.id = dw.program_member_id
  WHERE dw.id = v_payout.draw_winner_id;

  -- 1. DEBIT Kas Arisan untuk uang bersih yang diterima pemenang (misal Rp700.000)
  INSERT INTO public.financial_ledger (
    program_id, program_member_id, period_number, fund_bucket, category,
    direction, amount, reference_type, reference_id, description,
    created_by, verified_by
  ) VALUES (
    v_payout.program_id, v_payout.program_member_id, v_period_number,
    'ARISAN', 'ARISAN_PAYOUT', 'DEBIT', v_payout.net_amount,
    'PAYOUT', v_payout.id,
    format('Pencairan Bersih Pemenang Arisan %s - %s (%s)', v_period_label, v_member_label, p_payment_method),
    v_actor, v_actor
  );

  -- 2. Jika ada potongan tabungan (misal Rp500.000), pindahkan otomatis ke saldo tabungan pemenang
  IF v_payout.savings_deduction > 0 THEN
    INSERT INTO public.financial_ledger (
      program_id, program_member_id, period_number, fund_bucket, category,
      direction, amount, reference_type, reference_id, description,
      created_by, verified_by
    ) VALUES (
      v_payout.program_id, v_payout.program_member_id, v_period_number,
      'ARISAN', 'ARISAN_TO_SAVINGS_DEDUCTION', 'DEBIT', v_payout.savings_deduction,
      'PAYOUT', v_payout.id,
      format('Potongan Wajib Tabungan dari Menang Arisan %s - %s', v_period_label, v_member_label),
      v_actor, v_actor
    );

    INSERT INTO public.financial_ledger (
      program_id, program_member_id, period_number, fund_bucket, category,
      direction, amount, reference_type, reference_id, description,
      created_by, verified_by
    ) VALUES (
      v_payout.program_id, v_payout.program_member_id, v_period_number,
      'SAVINGS', 'SAVINGS_DEPOSIT', 'CREDIT', v_payout.savings_deduction,
      'PAYOUT', v_payout.id,
      format('Potongan Tabungan Jalan-Jalan (Menang Arisan %s) - %s', v_period_label, v_member_label),
      v_actor, v_actor
    );

    INSERT INTO public.savings_accounts (program_id, program_member_id, total_win_deduction_deposited)
    VALUES (v_payout.program_id, v_payout.program_member_id, v_payout.savings_deduction)
    ON CONFLICT (program_id, program_member_id)
    DO UPDATE SET total_win_deduction_deposited = public.savings_accounts.total_win_deduction_deposited + EXCLUDED.total_win_deduction_deposited;
  END IF;

  UPDATE public.payouts
  SET
    status = 'DISBURSED',
    payment_method = p_payment_method,
    proof_path = p_proof_path,
    notes = p_notes,
    disbursed_by = v_actor,
    disbursed_at = now()
  WHERE id = v_payout.id;

  PERFORM public._write_audit_log(
    'WINNER_DISBURSED',
    'payouts',
    v_payout.id,
    jsonb_build_object('status', 'PENDING'),
    jsonb_build_object(
      'status', 'DISBURSED',
      'member', v_member_label,
      'gross_amount', v_payout.gross_amount,
      'savings_deduction', v_payout.savings_deduction,
      'net_amount', v_payout.net_amount,
      'method', p_payment_method
    )
  );

  RETURN jsonb_build_object(
    'payout_id', v_payout.id,
    'net_amount', v_payout.net_amount,
    'savings_deduction_credited', v_payout.savings_deduction
  );
END;
$$;

-- ============================================================================
-- RPC 6: Catat Pengeluaran Kas Konsumsi
-- ============================================================================
CREATE OR REPLACE FUNCTION public.record_consumption_expense(
  p_program_id UUID,
  p_period_number INT,
  p_expense_date DATE,
  p_amount BIGINT,
  p_recipient_or_note TEXT,
  p_proof_path TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_consumption_balance BIGINT;
  v_expense_id UUID;
  v_actor UUID := auth.uid();
BEGIN
  IF NOT public.is_treasurer_or_admin() THEN
    RAISE EXCEPTION 'Hanya BENDAHARA atau ADMIN yang dapat mencatat pengeluaran kas konsumsi.';
  END IF;

  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Nominal pengeluaran harus lebih dari Rp0.';
  END IF;

  SELECT COALESCE(SUM(CASE WHEN direction = 'CREDIT' THEN amount ELSE -amount END), 0)::BIGINT
  INTO v_consumption_balance
  FROM public.financial_ledger
  WHERE program_id = p_program_id AND fund_bucket = 'CONSUMPTION';

  IF v_consumption_balance < p_amount THEN
    RAISE EXCEPTION 'Saldo Kas Konsumsi (Rp%) tidak mencukupi untuk pengeluaran Rp%.', v_consumption_balance, p_amount;
  END IF;

  INSERT INTO public.consumption_expenses (
    program_id, period_number, expense_date, amount,
    recipient_or_note, proof_path, recorded_by
  ) VALUES (
    p_program_id, p_period_number, p_expense_date, p_amount,
    TRIM(p_recipient_or_note), p_proof_path, v_actor
  )
  RETURNING id INTO v_expense_id;

  INSERT INTO public.financial_ledger (
    program_id, program_member_id, period_number, fund_bucket, category,
    direction, amount, reference_type, reference_id, description,
    created_by, verified_by
  ) VALUES (
    p_program_id, NULL, p_period_number,
    'CONSUMPTION', 'CONSUMPTION_EXPENSE', 'DEBIT', p_amount,
    'CONSUMPTION_EXPENSE', v_expense_id,
    'Pengeluaran Kas Konsumsi: ' || TRIM(p_recipient_or_note),
    v_actor, v_actor
  );

  PERFORM public._write_audit_log(
    'CONSUMPTION_EXPENSE_RECORDED',
    'consumption_expenses',
    v_expense_id,
    NULL,
    jsonb_build_object('amount', p_amount, 'note', p_recipient_or_note)
  );

  RETURN v_expense_id;
END;
$$;

-- ============================================================================
-- RPC 7: Pencairan / Penarikan Tabungan (Validasi Tidak Melebihi Saldo Anggota)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.disburse_savings(
  p_program_id UUID,
  p_program_member_id UUID,
  p_amount BIGINT,
  p_payout_type public.payout_type DEFAULT 'SAVINGS_WITHDRAWAL',
  p_payment_method public.payment_method DEFAULT 'TRANSFER',
  p_proof_path TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account public.savings_accounts%ROWTYPE;
  v_member_label TEXT;
  v_payout_id UUID;
  v_actor UUID := auth.uid();
BEGIN
  IF NOT public.is_treasurer_or_admin() THEN
    RAISE EXCEPTION 'Hanya BENDAHARA atau ADMIN yang dapat memproses pencairan tabungan.';
  END IF;

  IF p_payout_type NOT IN ('SAVINGS_WITHDRAWAL', 'TRIP_DISBURSEMENT') THEN
    RAISE EXCEPTION 'Tipe pencairan tabungan tidak valid.';
  END IF;

  IF p_amount <= 0 THEN
    RAISE EXCEPTION 'Nominal pencairan tabungan harus lebih dari Rp0.';
  END IF;

  SELECT * INTO v_account
  FROM public.savings_accounts
  WHERE program_id = p_program_id AND program_member_id = p_program_member_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akun tabungan anggota tidak ditemukan.';
  END IF;

  IF p_amount > v_account.current_balance THEN
    RAISE EXCEPTION 'Nominal pencairan (Rp%) melebihi saldo tabungan anggota (Rp%).', p_amount, v_account.current_balance;
  END IF;

  SELECT slot_label INTO v_member_label
  FROM public.program_members
  WHERE id = p_program_member_id;

  INSERT INTO public.payouts (
    program_id, program_member_id, payout_type, gross_amount, savings_deduction,
    payment_method, proof_path, notes, status, disbursed_by, disbursed_at
  ) VALUES (
    p_program_id, p_program_member_id, p_payout_type, p_amount, 0,
    p_payment_method, p_proof_path, p_notes, 'DISBURSED', v_actor, now()
  )
  RETURNING id INTO v_payout_id;

  UPDATE public.savings_accounts
  SET total_withdrawn = total_withdrawn + p_amount
  WHERE id = v_account.id;

  INSERT INTO public.financial_ledger (
    program_id, program_member_id, period_number, fund_bucket, category,
    direction, amount, reference_type, reference_id, description,
    created_by, verified_by
  ) VALUES (
    p_program_id, p_program_member_id, NULL,
    'SAVINGS', 'SAVINGS_WITHDRAWAL', 'DEBIT', p_amount,
    'PAYOUT', v_payout_id,
    format('Pencairan Tabungan (%s) - %s%s', p_payout_type, v_member_label, COALESCE(' - ' || NULLIF(TRIM(p_notes), ''), '')),
    v_actor, v_actor
  );

  PERFORM public._write_audit_log(
    'SAVINGS_DISBURSED',
    'payouts',
    v_payout_id,
    jsonb_build_object('balance_before', v_account.current_balance),
    jsonb_build_object('amount', p_amount, 'member', v_member_label, 'type', p_payout_type)
  );

  RETURN v_payout_id;
END;
$$;

-- ============================================================================
-- RPC 8: Reversal Transaksi Financial Ledger (Khusus ADMIN, tanpa edit/hapus)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reverse_ledger_entry(
  p_ledger_id UUID,
  p_reason TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_orig public.financial_ledger%ROWTYPE;
  v_rev_direction public.ledger_direction;
  v_rev_id UUID;
  v_actor UUID := auth.uid();
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya ADMIN yang dapat melakukan reversal ledger.';
  END IF;

  IF p_reason IS NULL OR LENGTH(TRIM(p_reason)) < 5 THEN
    RAISE EXCEPTION 'Alasan reversal wajib diisi minimal 5 karakter.';
  END IF;

  SELECT * INTO v_orig FROM public.financial_ledger WHERE id = p_ledger_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Entri ledger tidak ditemukan.';
  END IF;

  IF v_orig.reversal_of_id IS NOT NULL THEN
    RAISE EXCEPTION 'Entri reversal tidak dapat di-reverse ulang.';
  END IF;

  IF EXISTS (SELECT 1 FROM public.financial_ledger WHERE reversal_of_id = p_ledger_id) THEN
    RAISE EXCEPTION 'Entri ledger ini sudah pernah di-reverse.';
  END IF;

  v_rev_direction := CASE
    WHEN v_orig.direction = 'CREDIT' THEN 'DEBIT'::public.ledger_direction
    ELSE 'CREDIT'::public.ledger_direction
  END;

  INSERT INTO public.financial_ledger (
    program_id, program_member_id, period_number, fund_bucket, category,
    direction, amount, reference_type, reference_id, reversal_of_id,
    description, created_by, verified_by
  ) VALUES (
    v_orig.program_id, v_orig.program_member_id, v_orig.period_number,
    v_orig.fund_bucket, 'REVERSAL', v_rev_direction, v_orig.amount,
    'REVERSAL', v_orig.id, v_orig.id,
    format('REVERSAL [%s]: %s', v_orig.description, TRIM(p_reason)),
    v_actor, v_actor
  )
  RETURNING id INTO v_rev_id;

  -- Sinkronisasi savings_accounts jika yang di-reverse adalah entri tabungan anggota
  IF v_orig.fund_bucket = 'SAVINGS' AND v_orig.program_member_id IS NOT NULL THEN
    IF v_orig.direction = 'CREDIT' THEN
      UPDATE public.savings_accounts
      SET total_withdrawn = total_withdrawn + v_orig.amount
      WHERE program_id = v_orig.program_id AND program_member_id = v_orig.program_member_id;
    ELSE
      UPDATE public.savings_accounts
      SET total_withdrawn = GREATEST(0, total_withdrawn - v_orig.amount)
      WHERE program_id = v_orig.program_id AND program_member_id = v_orig.program_member_id;
    END IF;
  END IF;

  PERFORM public._write_audit_log(
    'LEDGER_REVERSED',
    'financial_ledger',
    v_rev_id,
    jsonb_build_object('original_ledger_id', v_orig.id, 'amount', v_orig.amount),
    jsonb_build_object('reversal_ledger_id', v_rev_id, 'reason', p_reason)
  );

  RETURN v_rev_id;
END;
$$;


-- ============================================================================
-- 007_storage_policies.sql
-- Private Storage Bucket "receipts" untuk bukti transfer, pencairan, & nota konsumsi
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'receipts',
  'receipts',
  FALSE,
  2097152, -- Maks 2 MB (gambar dari HP dikompresi otomatis di client <= 250 KB)
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Semua user aktif (termasuk MEMBER) dapat mengakses bukti melalui Signed URL
DROP POLICY IF EXISTS receipts_select_authenticated ON storage.objects;
CREATE POLICY receipts_select_authenticated ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'receipts'
    AND public.is_active_user()
  );

-- Hanya ADMIN & BENDAHARA yang boleh mengunggah bukti transfer / nota
DROP POLICY IF EXISTS receipts_insert_staff ON storage.objects;
CREATE POLICY receipts_insert_staff ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'receipts'
    AND public.is_treasurer_or_admin()
  );

-- Hanya ADMIN & BENDAHARA yang boleh memperbarui/menghapus file bukti
DROP POLICY IF EXISTS receipts_update_staff ON storage.objects;
CREATE POLICY receipts_update_staff ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'receipts'
    AND public.is_treasurer_or_admin()
  );

DROP POLICY IF EXISTS receipts_delete_staff ON storage.objects;
CREATE POLICY receipts_delete_staff ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'receipts'
    AND public.is_treasurer_or_admin()
  );


-- ============================================================================
-- 008_user_management_rpc.sql
-- Admin User Management RPCs (Create User, Update Role/Status, Reset Password / Kode Keluarga)
-- Seluruh fungsi berjalan SECURITY DEFINER & wajib dicek public.is_admin()
-- ============================================================================

-- 1. Buat akun pengurus baru langsung dari menu Kelola Akun (tanpa email asli)
CREATE OR REPLACE FUNCTION public.admin_create_user(
  p_username TEXT,
  p_full_name TEXT,
  p_role public.app_role,
  p_password TEXT,
  p_phone TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_clean_username TEXT;
  v_email TEXT;
  v_user_id UUID := gen_random_uuid();
  v_instance_id UUID;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya ADMIN yang dapat membuat akun pengguna baru.';
  END IF;

  v_clean_username := LOWER(REGEXP_REPLACE(TRIM(p_username), '[^a-z0-9._-]', '', 'g'));
  IF LENGTH(v_clean_username) < 3 THEN
    RAISE EXCEPTION 'Username minimal 3 karakter (huruf/angka tanpa spasi).';
  END IF;

  IF p_password IS NULL OR LENGTH(p_password) < 6 THEN
    RAISE EXCEPTION 'Password minimal 6 karakter.';
  END IF;

  IF p_full_name IS NULL OR LENGTH(TRIM(p_full_name)) < 2 THEN
    RAISE EXCEPTION 'Nama lengkap wajib diisi.';
  END IF;

  v_email := v_clean_username || '@jtw16.local';

  IF EXISTS (SELECT 1 FROM auth.users WHERE email = v_email) OR
     EXISTS (SELECT 1 FROM public.profiles WHERE username = v_clean_username) THEN
    RAISE EXCEPTION 'Username "%" sudah digunakan. Pilih username lain.', v_clean_username;
  END IF;

  SELECT COALESCE(
    (SELECT instance_id FROM auth.users LIMIT 1),
    '00000000-0000-0000-0000-000000000000'::uuid
  ) INTO v_instance_id;

  INSERT INTO auth.users (
    id,
    instance_id,
    aud,
    role,
    email,
    encrypted_password,
    email_confirmed_at,
    raw_app_meta_data,
    raw_user_meta_data,
    created_at,
    updated_at,
    confirmation_token,
    recovery_token,
    email_change_token_new,
    email_change
  ) VALUES (
    v_user_id,
    v_instance_id,
    'authenticated',
    'authenticated',
    v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf', 10)),
    now(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'username', v_clean_username,
      'full_name', TRIM(p_full_name),
      'role', p_role::text
    ),
    now(),
    now(),
    '',
    '',
    '',
    ''
  );

  INSERT INTO auth.identities (
    id,
    user_id,
    provider_id,
    identity_data,
    provider,
    last_sign_in_at,
    created_at,
    updated_at
  ) VALUES (
    gen_random_uuid(),
    v_user_id,
    v_user_id::text,
    jsonb_build_object('sub', v_user_id::text, 'email', v_email, 'email_verified', true),
    'email',
    now(),
    now(),
    now()
  );

  INSERT INTO public.profiles (id, username, full_name, role, phone, is_active)
  VALUES (v_user_id, v_clean_username, TRIM(p_full_name), p_role, NULLIF(TRIM(COALESCE(p_phone, '')), ''), TRUE)
  ON CONFLICT (id) DO UPDATE SET
    username = EXCLUDED.username,
    full_name = EXCLUDED.full_name,
    role = EXCLUDED.role,
    phone = EXCLUDED.phone,
    is_active = TRUE;

  PERFORM public._write_audit_log(
    'USER_CREATED',
    'profiles',
    v_user_id,
    NULL,
    jsonb_build_object('username', v_clean_username, 'full_name', TRIM(p_full_name), 'role', p_role)
  );

  RETURN v_user_id;
END;
$$;

-- 2. Edit nama, role, nomor HP, atau status aktif/nonaktif akun
CREATE OR REPLACE FUNCTION public.admin_update_user(
  p_user_id UUID,
  p_full_name TEXT,
  p_role public.app_role,
  p_is_active BOOLEAN,
  p_phone TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old public.profiles%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya ADMIN yang dapat mengubah data akun pengguna.';
  END IF;

  SELECT * INTO v_old FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akun pengguna tidak ditemukan.';
  END IF;

  IF p_user_id = auth.uid() AND (p_role <> 'ADMIN' OR NOT p_is_active) THEN
    RAISE EXCEPTION 'Anda tidak dapat menurunkan role atau menonaktifkan akun Admin yang sedang Anda pakai.';
  END IF;

  UPDATE public.profiles
  SET
    full_name = TRIM(p_full_name),
    role = p_role,
    is_active = p_is_active,
    phone = NULLIF(TRIM(COALESCE(p_phone, '')), '')
  WHERE id = p_user_id;

  PERFORM public._write_audit_log(
    'USER_UPDATED',
    'profiles',
    p_user_id,
    jsonb_build_object('full_name', v_old.full_name, 'role', v_old.role, 'is_active', v_old.is_active),
    jsonb_build_object('full_name', TRIM(p_full_name), 'role', p_role, 'is_active', p_is_active)
  );
END;
$$;

-- 3. Reset password akun pengurus atau ganti Kode Keluarga (untuk akun 'anggota')
CREATE OR REPLACE FUNCTION public.admin_reset_user_password(
  p_user_id UUID,
  p_new_password TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_target public.profiles%ROWTYPE;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya ADMIN yang dapat mereset password pengguna.';
  END IF;

  IF p_new_password IS NULL OR LENGTH(p_new_password) < 6 THEN
    RAISE EXCEPTION 'Password / Kode Keluarga baru minimal 6 karakter.';
  END IF;

  SELECT * INTO v_target FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akun pengguna tidak ditemukan.';
  END IF;

  UPDATE auth.users
  SET
    encrypted_password = extensions.crypt(p_new_password, extensions.gen_salt('bf', 10)),
    email_confirmed_at = COALESCE(email_confirmed_at, now()),
    updated_at = now()
  WHERE id = p_user_id;

  PERFORM public._write_audit_log(
    'USER_PASSWORD_RESET',
    'profiles',
    p_user_id,
    NULL,
    jsonb_build_object('username', v_target.username, 'role', v_target.role)
  );
END;
$$;


-- ============================================================================
-- 010_manual_draw_rpc.sql
-- Mendukung pencatatan pemenang hasil kocok fisik / manual saat kumpul keluarga,
-- tetap dengan validasi 100% lunas, snapshot kandidat, audit log, & antrian payout.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.record_manual_arisan_draw(
  p_program_id UUID,
  p_period_number INT,
  p_winner_member_ids UUID[],
  p_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_settings public.program_settings%ROWTYPE;
  v_unpaid_count INT;
  v_eligible_count INT;
  v_expected_winner_count INT;
  v_selected_count INT;
  v_period_label TEXT;
  v_total_pot BIGINT;
  v_gross_per_winner BIGINT;
  v_deduction BIGINT;
  v_draw_round_id UUID;
  v_member_id UUID;
  v_member_label TEXT;
  v_order INT := 0;
  v_winner_id UUID;
  v_winners_json JSONB := '[]'::jsonb;
  v_actor UUID := auth.uid();
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya ADMIN yang dapat mengesahkan pemenang undian manual.';
  END IF;

  SELECT * INTO v_settings
  FROM public.program_settings
  WHERE program_id = p_program_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Pengaturan program tidak ditemukan.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM public.draw_rounds
    WHERE program_id = p_program_id
      AND period_number = p_period_number
      AND status IN ('EXECUTED', 'APPROVED')
  ) THEN
    RAISE EXCEPTION 'Undian untuk pertemuan ke-% sudah dilaksanakan dan disahkan.', p_period_number;
  END IF;

  SELECT
    MIN(period_label),
    COUNT(*) FILTER (WHERE status <> 'VERIFIED'),
    COALESCE(SUM(arisan_due) FILTER (WHERE status = 'VERIFIED'), 0)::BIGINT
  INTO v_period_label, v_unpaid_count, v_total_pot
  FROM public.contribution_schedules
  WHERE program_id = p_program_id AND period_number = p_period_number;

  IF v_period_label IS NULL THEN
    RAISE EXCEPTION 'Jadwal tagihan untuk pertemuan ke-% belum dibuat.', p_period_number;
  END IF;

  IF v_settings.require_all_paid_for_draw AND v_unpaid_count > 0 THEN
    RAISE EXCEPTION 'Undian terkunci: masih ada % anggota yang belum lunas pada %.', v_unpaid_count, v_period_label;
  END IF;

  IF v_total_pot <= 0 THEN
    RAISE EXCEPTION 'Dana arisan terkumpul pada % masih Rp0.', v_period_label;
  END IF;

  SELECT COUNT(*) INTO v_eligible_count
  FROM public.program_members
  WHERE program_id = p_program_id
    AND is_active = TRUE
    AND (v_settings.allow_repeat_winner OR has_won = FALSE);

  v_expected_winner_count := LEAST(v_settings.winners_per_period, v_eligible_count);
  v_selected_count := COALESCE(array_length(p_winner_member_ids, 1), 0);

  IF v_selected_count <> v_expected_winner_count THEN
    RAISE EXCEPTION 'Harus memilih tepat % pemenang (saat ini dipilih %).', v_expected_winner_count, v_selected_count;
  END IF;

  -- Pastikan tidak ada ID pemenang ganda
  IF (SELECT COUNT(DISTINCT x) FROM unnest(p_winner_member_ids) AS x) <> v_selected_count THEN
    RAISE EXCEPTION 'Nama pemenang yang dipilih tidak boleh duplikat.';
  END IF;

  -- Validasi semua pemenang adalah kandidat sah
  IF EXISTS (
    SELECT 1
    FROM unnest(p_winner_member_ids) AS sel_id
    LEFT JOIN public.program_members pm
      ON pm.id = sel_id
      AND pm.program_id = p_program_id
      AND pm.is_active = TRUE
      AND (v_settings.allow_repeat_winner OR pm.has_won = FALSE)
    WHERE pm.id IS NULL
  ) THEN
    RAISE EXCEPTION 'Salah satu pemenang yang dipilih bukan kandidat sah atau sudah pernah menang.';
  END IF;

  IF v_settings.payout_method = 'FULL_POT' THEN
    IF v_expected_winner_count <> 1 THEN
      RAISE EXCEPTION 'Metode FULL_POT hanya berlaku untuk 1 pemenang.';
    END IF;
    v_gross_per_winner := v_total_pot;
  ELSIF v_settings.payout_method = 'SPLIT_POT' THEN
    IF (v_total_pot % v_expected_winner_count) <> 0 THEN
      RAISE EXCEPTION 'Total pot Rp% tidak habis dibagi bulat untuk % pemenang.', v_total_pot, v_expected_winner_count;
    END IF;
    v_gross_per_winner := v_total_pot / v_expected_winner_count;
  ELSE
    v_gross_per_winner := v_settings.fixed_payout_amount;
    IF (v_gross_per_winner * v_expected_winner_count) > v_total_pot THEN
      RAISE EXCEPTION 'Total FIXED_PAYOUT melebihi dana arisan terkumpul.';
    END IF;
  END IF;

  v_deduction := v_settings.winner_savings_deduction;
  IF v_deduction >= v_gross_per_winner THEN
    RAISE EXCEPTION 'Potongan tabungan tidak boleh >= hadiah bruto per pemenang.';
  END IF;

  INSERT INTO public.draw_rounds (
    program_id, period_number, period_label, status,
    total_pot_amount, winner_count, random_seed_hash,
    executed_by, executed_at, approved_by, approved_at
  ) VALUES (
    p_program_id, p_period_number, v_period_label, 'APPROVED',
    v_total_pot, v_expected_winner_count,
    'MANUAL_PHYSICAL_DRAW' || COALESCE(':' || NULLIF(TRIM(p_notes), ''), ''),
    v_actor, now(), v_actor, now()
  )
  RETURNING id INTO v_draw_round_id;

  -- Snapshot seluruh kandidat sah
  INSERT INTO public.draw_candidates (draw_round_id, program_member_id, snapshot_label)
  SELECT v_draw_round_id, id, slot_label
  FROM public.program_members
  WHERE program_id = p_program_id
    AND is_active = TRUE
    AND (v_settings.allow_repeat_winner OR has_won = FALSE);

  FOREACH v_member_id IN ARRAY p_winner_member_ids LOOP
    v_order := v_order + 1;

    SELECT slot_label INTO v_member_label
    FROM public.program_members
    WHERE id = v_member_id;

    INSERT INTO public.draw_winners (
      draw_round_id, program_member_id, win_order,
      gross_amount, savings_deduction
    ) VALUES (
      v_draw_round_id, v_member_id, v_order,
      v_gross_per_winner, v_deduction
    )
    RETURNING id INTO v_winner_id;

    UPDATE public.program_members
    SET has_won = TRUE, won_period = p_period_number
    WHERE id = v_member_id;

    INSERT INTO public.payouts (
      program_id, program_member_id, payout_type, draw_winner_id,
      gross_amount, savings_deduction, status
    ) VALUES (
      p_program_id, v_member_id, 'ARISAN_WIN', v_winner_id,
      v_gross_per_winner, v_deduction, 'PENDING'
    );

    v_winners_json := v_winners_json || jsonb_build_object(
      'win_order', v_order,
      'program_member_id', v_member_id,
      'label', v_member_label,
      'gross_amount', v_gross_per_winner,
      'savings_deduction', v_deduction,
      'net_amount', v_gross_per_winner - v_deduction
    );
  END LOOP;

  PERFORM public._write_audit_log(
    'MANUAL_DRAW_RECORDED',
    'draw_rounds',
    v_draw_round_id,
    NULL,
    jsonb_build_object(
      'period', v_period_label,
      'mode', 'MANUAL_PHYSICAL_DRAW',
      'notes', p_notes,
      'winners', v_winners_json
    )
  );

  RETURN jsonb_build_object(
    'draw_round_id', v_draw_round_id,
    'period_label', v_period_label,
    'winners', v_winners_json
  );
END;
$$;


-- ============================================================================
-- 011_admin_database_rpc.sql
-- Fitur Reset Database Aman khusus ADMIN (compatible dengan Supabase pg_safeupdate).
-- Akun login Admin, Bendahara, dan Kode Keluarga TETAP AMAN.
-- ============================================================================

CREATE OR REPLACE FUNCTION public.admin_reset_database(
  p_mode TEXT,
  p_confirm_phrase TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Hanya ADMIN yang dapat mereset data database.';
  END IF;

  IF TRIM(UPPER(COALESCE(p_confirm_phrase, ''))) <> 'HAPUS' THEN
    RAISE EXCEPTION 'Konfirmasi gagal. Ketik kata HAPUS dengan benar.';
  END IF;

  IF p_mode NOT IN ('TRANSACTIONS_ONLY', 'FULL_RESET') THEN
    RAISE EXCEPTION 'Mode reset tidak valid.';
  END IF;

  -- Nonaktifkan sementara trigger immutable hanya di dalam transaksi reset resmi Admin
  ALTER TABLE public.financial_ledger DISABLE TRIGGER prevent_ledger_update_delete;

  DELETE FROM public.consumption_expenses WHERE TRUE;
  DELETE FROM public.payouts WHERE TRUE;
  DELETE FROM public.draw_winners WHERE TRUE;
  DELETE FROM public.draw_candidates WHERE TRUE;
  DELETE FROM public.draw_rounds WHERE TRUE;
  DELETE FROM public.financial_ledger WHERE TRUE;
  DELETE FROM public.savings_accounts WHERE TRUE;
  DELETE FROM public.payments WHERE TRUE;
  DELETE FROM public.contribution_schedules WHERE TRUE;

  ALTER TABLE public.financial_ledger ENABLE TRIGGER prevent_ledger_update_delete;

  IF p_mode = 'TRANSACTIONS_ONLY' THEN
    UPDATE public.program_members
    SET has_won = FALSE, won_period = NULL
    WHERE TRUE;

    PERFORM public._write_audit_log(
      'DATABASE_RESET_TRANSACTIONS',
      'system',
      NULL,
      NULL,
      jsonb_build_object('mode', p_mode)
    );

    RETURN jsonb_build_object(
      'mode', p_mode,
      'message', 'Seluruh transaksi, jadwal tagihan, undian, dan tabungan berhasil dibersihkan. Daftar anggota & akun tetap aman.'
    );
  ELSE
    DELETE FROM public.program_members WHERE TRUE;
    DELETE FROM public.members WHERE TRUE;

    UPDATE public.programs
    SET status = 'DRAFT', start_date = DATE '2027-01-01', trip_target_month = DATE '2027-10-01'
    WHERE TRUE;

    PERFORM public._write_audit_log(
      'DATABASE_FULL_RESET',
      'system',
      NULL,
      NULL,
      jsonb_build_object('mode', p_mode)
    );

    RETURN jsonb_build_object(
      'mode', p_mode,
      'message', 'Seluruh data transaksi & anggota dummy berhasil dihapus bersih. Program direset ke Putaran 2027 (Januari 2027). Akun pengurus tetap aman.'
    );
  END IF;
END;
$$;


-- ============================================================================
-- 012_partial_payment_installments.sql
-- Fitur Cicilan Pembayaran (Partial Payments) untuk Iuran Arisan + Tabungan + Konsumsi
-- Alokasi Ledger Waterfall: Arisan -> Tabungan -> Konsumsi (selalu seimbang 100%)
-- Syarat Undian: tetap wajib status = 'VERIFIED' (lunas 100% di hari-H)
-- ============================================================================

-- 1. Tambah status 'PARTIAL' (Cicilan) pada enum payment_status
ALTER TYPE public.payment_status ADD VALUE IF NOT EXISTS 'PARTIAL';

-- 2. Tambah kolom amount_paid pada contribution_schedules
ALTER TABLE public.contribution_schedules
  ADD COLUMN IF NOT EXISTS amount_paid BIGINT NOT NULL DEFAULT 0 CHECK (amount_paid >= 0);

-- Backfill tagihan yang sudah VERIFIED sebelumnya agar amount_paid = total_due
UPDATE public.contribution_schedules
SET amount_paid = total_due
WHERE status = 'VERIFIED' AND amount_paid = 0;

-- 3. Hapus overload 5-parameter lama agar tidak bentrok (ambiguous function) di PostgREST
DROP FUNCTION IF EXISTS public.record_payment_and_verify(
  UUID,
  public.payment_method,
  TEXT,
  TEXT,
  TEXT
);

-- 4. Perbarui RPC record_payment_and_verify untuk mendukung bayar lunas maupun cicilan (p_amount)
CREATE OR REPLACE FUNCTION public.record_payment_and_verify(
  p_schedule_id UUID,
  p_payment_method public.payment_method,
  p_idempotency_key TEXT,
  p_proof_path TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_amount BIGINT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_schedule public.contribution_schedules%ROWTYPE;
  v_member_label TEXT;
  v_existing_payment_id UUID;
  v_payment_id UUID;
  v_actor UUID := auth.uid();

  v_prev_paid BIGINT;
  v_remaining BIGINT;
  v_pay_amount BIGINT;
  v_new_total_paid BIGINT;
  v_is_fully_paid BOOLEAN;

  -- Alokasi waterfall per kantong (sebelum vs sesudah cicilan ini)
  v_prev_arisan BIGINT;
  v_prev_savings BIGINT;
  v_prev_consumption BIGINT;

  v_new_arisan BIGINT;
  v_new_savings BIGINT;
  v_new_consumption BIGINT;

  v_delta_arisan BIGINT;
  v_delta_savings BIGINT;
  v_delta_consumption BIGINT;
  v_label_prefix TEXT;
BEGIN
  IF NOT public.is_treasurer_or_admin() THEN
    RAISE EXCEPTION 'Hanya BENDAHARA atau ADMIN yang dapat mencatat pembayaran.';
  END IF;

  IF p_idempotency_key IS NULL OR LENGTH(TRIM(p_idempotency_key)) < 8 THEN
    RAISE EXCEPTION 'Idempotency key wajib diisi.';
  END IF;

  -- Cek idempotency agar klik ganda tidak memproses ulang
  SELECT id INTO v_existing_payment_id
  FROM public.payments
  WHERE idempotency_key = p_idempotency_key;

  IF v_existing_payment_id IS NOT NULL THEN
    RETURN jsonb_build_object('payment_id', v_existing_payment_id, 'idempotent_hit', TRUE);
  END IF;

  -- Kunci baris tagihan agar 2 bendahara tidak bisa memproses tagihan yang sama bersamaan
  SELECT * INTO v_schedule
  FROM public.contribution_schedules
  WHERE id = p_schedule_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Tagihan tidak ditemukan.';
  END IF;

  IF v_schedule.status = 'VERIFIED' OR v_schedule.amount_paid >= v_schedule.total_due THEN
    RAISE EXCEPTION 'Tagihan periode % sudah lunas diverifikasi sebelumnya.', v_schedule.period_label;
  END IF;

  v_prev_paid := COALESCE(v_schedule.amount_paid, 0);
  v_remaining := v_schedule.total_due - v_prev_paid;
  v_pay_amount := COALESCE(p_amount, v_remaining);

  IF v_pay_amount <= 0 THEN
    RAISE EXCEPTION 'Nominal pembayaran harus lebih dari Rp0.';
  END IF;

  IF v_pay_amount > v_remaining THEN
    RAISE EXCEPTION 'Nominal pembayaran (Rp%) melebihi sisa tagihan (Rp%).', v_pay_amount, v_remaining;
  END IF;

  v_new_total_paid := v_prev_paid + v_pay_amount;
  v_is_fully_paid := (v_new_total_paid >= v_schedule.total_due);

  -- Hitung alokasi kumulatif sebelum & sesudah (Waterfall: Arisan -> Tabungan -> Konsumsi)
  v_prev_arisan := LEAST(v_prev_paid, v_schedule.arisan_due);
  v_prev_savings := LEAST(GREATEST(v_prev_paid - v_schedule.arisan_due, 0), v_schedule.savings_due);
  v_prev_consumption := LEAST(GREATEST(v_prev_paid - v_schedule.arisan_due - v_schedule.savings_due, 0), v_schedule.consumption_due);

  v_new_arisan := LEAST(v_new_total_paid, v_schedule.arisan_due);
  v_new_savings := LEAST(GREATEST(v_new_total_paid - v_schedule.arisan_due, 0), v_schedule.savings_due);
  v_new_consumption := LEAST(GREATEST(v_new_total_paid - v_schedule.arisan_due - v_schedule.savings_due, 0), v_schedule.consumption_due);

  v_delta_arisan := v_new_arisan - v_prev_arisan;
  v_delta_savings := v_new_savings - v_prev_savings;
  v_delta_consumption := v_new_consumption - v_prev_consumption;

  SELECT slot_label INTO v_member_label
  FROM public.program_members
  WHERE id = v_schedule.program_member_id;

  v_label_prefix := CASE
    WHEN v_prev_paid = 0 AND v_is_fully_paid THEN ''
    WHEN v_is_fully_paid THEN 'Pelunasan '
    ELSE 'Cicilan '
  END;

  -- 1. Simpan catatan pembayaran (1 baris per cicilan / pelunasan)
  INSERT INTO public.payments (
    program_id, schedule_id, program_member_id, payment_method,
    amount_paid, proof_path, notes, status, idempotency_key,
    recorded_by, verified_by, verified_at
  ) VALUES (
    v_schedule.program_id, v_schedule.id, v_schedule.program_member_id, p_payment_method,
    v_pay_amount, p_proof_path, p_notes, 'VERIFIED', p_idempotency_key,
    v_actor, v_actor, now()
  )
  RETURNING id INTO v_payment_id;

  -- 2. Update progress pembayaran & status tagihan (PARTIAL atau VERIFIED)
  UPDATE public.contribution_schedules
  SET
    amount_paid = v_new_total_paid,
    status = CASE WHEN v_is_fully_paid THEN 'VERIFIED'::public.payment_status ELSE 'PARTIAL'::public.payment_status END,
    paid_at = CASE WHEN v_is_fully_paid THEN now() ELSE paid_at END
  WHERE id = v_schedule.id;

  -- 3. Catat ke Financial Ledger sesuai porsi yang masuk pada transaksi ini
  IF v_delta_arisan > 0 THEN
    INSERT INTO public.financial_ledger (
      program_id, program_member_id, period_number, fund_bucket, category,
      direction, amount, reference_type, reference_id, description,
      created_by, verified_by
    ) VALUES (
      v_schedule.program_id, v_schedule.program_member_id, v_schedule.period_number,
      'ARISAN', 'ARISAN_CONTRIBUTION', 'CREDIT', v_delta_arisan,
      'PAYMENT', v_payment_id,
      format('%sIuran Arisan %s - %s (%s)', v_label_prefix, v_schedule.period_label, v_member_label, p_payment_method),
      v_actor, v_actor
    );
  END IF;

  IF v_delta_savings > 0 THEN
    INSERT INTO public.financial_ledger (
      program_id, program_member_id, period_number, fund_bucket, category,
      direction, amount, reference_type, reference_id, description,
      created_by, verified_by
    ) VALUES (
      v_schedule.program_id, v_schedule.program_member_id, v_schedule.period_number,
      'SAVINGS', 'SAVINGS_DEPOSIT', 'CREDIT', v_delta_savings,
      'PAYMENT', v_payment_id,
      format('%sTabungan Rutin %s - %s (%s)', v_label_prefix, v_schedule.period_label, v_member_label, p_payment_method),
      v_actor, v_actor
    );

    INSERT INTO public.savings_accounts (program_id, program_member_id, total_regular_deposited)
    VALUES (v_schedule.program_id, v_schedule.program_member_id, v_delta_savings)
    ON CONFLICT (program_id, program_member_id)
    DO UPDATE SET total_regular_deposited = public.savings_accounts.total_regular_deposited + EXCLUDED.total_regular_deposited;
  END IF;

  IF v_delta_consumption > 0 THEN
    INSERT INTO public.financial_ledger (
      program_id, program_member_id, period_number, fund_bucket, category,
      direction, amount, reference_type, reference_id, description,
      created_by, verified_by
    ) VALUES (
      v_schedule.program_id, v_schedule.program_member_id, v_schedule.period_number,
      'CONSUMPTION', 'CONSUMPTION_FEE', 'CREDIT', v_delta_consumption,
      'PAYMENT', v_payment_id,
      format('%sIuran Konsumsi %s - %s (%s)', v_label_prefix, v_schedule.period_label, v_member_label, p_payment_method),
      v_actor, v_actor
    );
  END IF;

  PERFORM public._write_audit_log(
    CASE WHEN v_is_fully_paid THEN 'PAYMENT_VERIFIED' ELSE 'PAYMENT_INSTALLMENT_RECORDED' END,
    'payments',
    v_payment_id,
    NULL,
    jsonb_build_object(
      'schedule_id', v_schedule.id,
      'member', v_member_label,
      'period', v_schedule.period_label,
      'method', p_payment_method,
      'amount_paid_now', v_pay_amount,
      'total_paid_so_far', v_new_total_paid,
      'total_due', v_schedule.total_due,
      'is_fully_paid', v_is_fully_paid
    )
  );

  RETURN jsonb_build_object(
    'payment_id', v_payment_id,
    'amount_paid', v_pay_amount,
    'total_paid_so_far', v_new_total_paid,
    'remaining_due', v_schedule.total_due - v_new_total_paid,
    'is_fully_paid', v_is_fully_paid,
    'idempotent_hit', FALSE
  );
END;
$$;

-- 5. Defense-in-Depth: cabut izin EXECUTE dari role anon pada seluruh RPC mutasi
REVOKE EXECUTE ON FUNCTION public.generate_program_schedules(UUID) FROM anon;
REVOKE EXECUTE ON FUNCTION public.record_payment_and_verify(UUID, public.payment_method, TEXT, TEXT, TEXT, BIGINT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.execute_arisan_draw(UUID, INT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.cancel_draw_round(UUID, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.disburse_winner_payout(UUID, public.payment_method, TEXT, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.record_consumption_expense(UUID, INT, DATE, BIGINT, TEXT, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.disburse_savings(UUID, UUID, BIGINT, public.payout_type, public.payment_method, TEXT, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.reverse_ledger_entry(UUID, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.admin_create_user(TEXT, TEXT, public.app_role, TEXT, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.admin_update_user(UUID, TEXT, public.app_role, BOOLEAN, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.admin_reset_user_password(UUID, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.record_manual_arisan_draw(UUID, INT, UUID[], TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.admin_reset_database(TEXT, TEXT) FROM anon;

GRANT EXECUTE ON FUNCTION public.record_payment_and_verify(UUID, public.payment_method, TEXT, TEXT, TEXT, BIGINT) TO authenticated;


-- ============================================================================
-- seed.sql — Data Awal Arisan JTW 16 Family (Putaran 2027)
-- Jalankan SETELAH migrations 001 s/d 007 berhasil dijalankan.
-- ============================================================================

-- 1. Inisialisasi pengaturan global keluarga
INSERT INTO public.app_settings (id, family_name, bank_accounts, announcement)
VALUES (
  1,
  'Arisan JTW 16 Family',
  '[
    {
      "bank_name": "BCA",
      "account_number": "0000000000",
      "account_holder": "Bendahara JTW 16 Family",
      "notes": "Ubah nomor rekening di menu Pengaturan Keluarga"
    }
  ]'::jsonb,
  'Selamat datang di Portal Transparansi Arisan JTW 16 Family Putaran 2027. Iuran wajib lunas paling lambat hari-H sebelum pengocokan akhir bulan.'
)
ON CONFLICT (id) DO NOTHING;

-- 2. Template Program Awal: Putaran 2027 (Mulai Januari 2027, Target Jalan-Jalan Oktober 2027)
DO $$
DECLARE
  v_program_id UUID;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.programs WHERE name = 'Arisan JTW 16 Family — Putaran 2027') THEN
    INSERT INTO public.programs (
      name, description, type, status, start_date, trip_target_month
    ) VALUES (
      'Arisan JTW 16 Family — Putaran 2027',
      'Iuran Rp160.000/pertemuan (Arisan Rp100.000 + Tabungan Rp50.000 + Konsumsi Rp10.000). 2 pemenang/pertemuan @ Rp1.200.000 bruto (potong Rp500.000 otomatis ke tabungan jalan-jalan, terima bersih Rp700.000).',
      'ARISAN_TABUNGAN',
      'DRAFT',
      DATE '2027-01-01',
      DATE '2027-10-01'
    )
    RETURNING id INTO v_program_id;

    INSERT INTO public.program_settings (
      program_id,
      arisan_amount,
      savings_amount,
      consumption_amount,
      total_periods,
      winners_per_period,
      payout_method,
      winner_savings_deduction,
      allow_repeat_winner,
      require_all_paid_for_draw,
      due_day,
      savings_goal_label
    ) VALUES (
      v_program_id,
      100000,
      50000,
      10000,
      12,
      2,
      'SPLIT_POT',
      500000,
      FALSE,
      TRUE,
      28,
      'Dana Jalan-Jalan Oktober 2027'
    );
  END IF;
END $$;

-- ============================================================================
-- PANDUAN PEMBUATAN AKUN TANPA EMAIL ASLI (di Supabase Dashboard):
-- 1. Matikan "Confirm email" & "Allow new users to sign up" di Authentication -> Providers -> Email.
-- 2. Di Authentication -> Users -> Add User (Create new user), buat akun:
--    - Admin      : admin@jtw16.local       (password kuat pilihanmu)
--    - Bendahara 1: bendahara1@jtw16.local  (password masing-masing)
--    - Bendahara 2: bendahara2@jtw16.local  (password masing-masing)
--    - Anggota    : anggota@jtw16.local     (password = Kode Keluarga, misal JTW16FAMILY2027)
-- 3. Setelah dibuat, set role-nya lewat SQL Editor:
--    UPDATE public.profiles SET role = 'ADMIN', full_name = 'Admin JTW 16' WHERE username = 'admin';
--    UPDATE public.profiles SET role = 'BENDAHARA', full_name = 'Bendahara 1' WHERE username = 'bendahara1';
--    UPDATE public.profiles SET role = 'BENDAHARA', full_name = 'Bendahara 2' WHERE username = 'bendahara2';
--    UPDATE public.profiles SET role = 'MEMBER', full_name = 'Anggota JTW 16 Family' WHERE username = 'anggota';
-- ============================================================================

