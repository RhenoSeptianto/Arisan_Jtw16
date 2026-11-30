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
