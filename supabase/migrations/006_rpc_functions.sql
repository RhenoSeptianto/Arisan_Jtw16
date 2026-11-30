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
