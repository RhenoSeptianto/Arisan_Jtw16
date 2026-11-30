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
