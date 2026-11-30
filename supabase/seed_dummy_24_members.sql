-- ============================================================================
-- seed_dummy_24_members.sql
-- Mengisi 24 anggota dummy untuk testing menyeluruh di Arisan JTW 16 Family
-- ============================================================================

DO $$
DECLARE
  v_program_id UUID;
  v_member_id UUID;
  v_idx INT := 0;
  v_names TEXT[] := ARRAY[
    'Pak Budi Santoso', 'Ibu Siti Rahayu', 'Pak Agus Wijaya', 'Ibu Dewi Lestari',
    'Pak Hendra Gunawan', 'Ibu Rina Kartika', 'Pak Dedi Kurniawan', 'Ibu Maya Sari',
    'Pak Eko Prasetyo', 'Ibu Nurul Hidayah', 'Pak Fajar Nugroho', 'Ibu Fitri Handayani',
    'Pak Bambang Sutrisno', 'Ibu Sri Wahyuni', 'Pak Rudi Hartono', 'Ibu Lina Marlina',
    'Pak Slamet Riyadi', 'Ibu Yanti Kusuma', 'Pak Wahyu Hidayat', 'Ibu Ratna Puspita',
    'Pak Joko Susilo', 'Ibu Indah Permata', 'Pak Arif Rahman', 'Ibu Wulan Dari'
  ];
  v_name TEXT;
BEGIN
  SELECT id INTO v_program_id
  FROM public.programs
  ORDER BY start_date DESC
  LIMIT 1;

  IF v_program_id IS NULL THEN
    RAISE EXCEPTION 'Belum ada program. Jalankan ALL_IN_ONE_SETUP.sql terlebih dahulu.';
  END IF;

  FOREACH v_name IN ARRAY v_names LOOP
    v_idx := v_idx + 1;

    SELECT id INTO v_member_id FROM public.members WHERE full_name = v_name LIMIT 1;
    IF v_member_id IS NULL THEN
      INSERT INTO public.members (full_name, nickname, phone, notes)
      VALUES (
        v_name,
        SPLIT_PART(v_name, ' ', 2),
        '08120000' || LPAD(v_idx::text, 4, '0'),
        'Anggota dummy untuk testing'
      )
      RETURNING id INTO v_member_id;
    END IF;

    INSERT INTO public.program_members (program_id, member_id, slot_number, slot_label)
    VALUES (v_program_id, v_member_id, v_idx, v_name)
    ON CONFLICT (program_id, slot_number) DO NOTHING;
  END LOOP;

  UPDATE public.programs SET status = 'ACTIVE' WHERE id = v_program_id;
END $$;

-- Cek hasil:
SELECT slot_number, slot_label, has_won FROM public.program_members ORDER BY slot_number;

-- ============================================================================
-- CATATAN PEMBERSIHAN (jalankan nanti kalau sudah selesai testing & mau data asli):
-- TRUNCATE public.audit_logs, public.consumption_expenses, public.payouts,
--   public.draw_winners, public.draw_candidates, public.draw_rounds,
--   public.financial_ledger, public.savings_accounts, public.payments,
--   public.contribution_schedules, public.program_members, public.members CASCADE;
-- ============================================================================
