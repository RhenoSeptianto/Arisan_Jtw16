-- ============================================================================
-- 011_admin_database_rpc.sql
-- Fitur Reset Database Aman khusus ADMIN (untuk bersihkan data testing dummy
-- sebelum mulai Putaran 2027 asli). Akun login Admin/Bendahara/Anggota TETAP AMAN.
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

  DELETE FROM public.consumption_expenses;
  DELETE FROM public.payouts;
  DELETE FROM public.draw_winners;
  DELETE FROM public.draw_candidates;
  DELETE FROM public.draw_rounds;
  DELETE FROM public.financial_ledger;
  DELETE FROM public.savings_accounts;
  DELETE FROM public.payments;
  DELETE FROM public.contribution_schedules;

  ALTER TABLE public.financial_ledger ENABLE TRIGGER prevent_ledger_update_delete;

  IF p_mode = 'TRANSACTIONS_ONLY' THEN
    UPDATE public.program_members
    SET has_won = FALSE, won_period = NULL;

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
    DELETE FROM public.program_members;
    DELETE FROM public.members;

    UPDATE public.programs
    SET status = 'DRAFT', start_date = DATE '2027-01-01', trip_target_month = DATE '2027-10-01';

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
