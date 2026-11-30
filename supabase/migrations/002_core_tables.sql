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
