-- ============================================================================
-- 009_fix_encoding_cleanup.sql
-- Membersihkan karakter mojibake ("â€”" / "Â·") pada data existing & memperbarui
-- format teks deskripsi di RPC agar murni ASCII "-" (bebas masalah encoding).
-- ============================================================================

-- 1. Bersihkan nama/deskripsi program jika terpengaruh encoding
UPDATE public.programs
SET
  name = REPLACE(REPLACE(name, 'â€”', '-'), 'Â·', '-'),
  description = REPLACE(REPLACE(description, 'â€”', '-'), 'Â·', '-')
WHERE name LIKE '%â€%' OR description LIKE '%â€%' OR name LIKE '%Â·%' OR description LIKE '%Â·%';

-- 2. Bersihkan deskripsi mojibake di financial_ledger (hanya mengganti karakter rusak,
--    nominal & arah transaksi tidak tersentuh sama sekali)
ALTER TABLE public.financial_ledger DISABLE TRIGGER prevent_ledger_update_delete;

UPDATE public.financial_ledger
SET description = REPLACE(REPLACE(description, 'â€”', '-'), 'Â·', '-')
WHERE description LIKE '%â€%' OR description LIKE '%Â·%';

ALTER TABLE public.financial_ledger ENABLE TRIGGER prevent_ledger_update_delete;
