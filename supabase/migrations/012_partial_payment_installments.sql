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
