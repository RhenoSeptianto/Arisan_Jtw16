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
