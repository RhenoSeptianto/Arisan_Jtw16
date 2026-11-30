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
