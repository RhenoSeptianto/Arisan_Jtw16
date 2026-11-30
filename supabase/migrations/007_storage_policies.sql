-- ============================================================================
-- 007_storage_policies.sql
-- Private Storage Bucket "receipts" untuk bukti transfer, pencairan, & nota konsumsi
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'receipts',
  'receipts',
  FALSE,
  2097152, -- Maks 2 MB (gambar dari HP dikompresi otomatis di client <= 250 KB)
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Semua user aktif (termasuk MEMBER) dapat mengakses bukti melalui Signed URL
DROP POLICY IF EXISTS receipts_select_authenticated ON storage.objects;
CREATE POLICY receipts_select_authenticated ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'receipts'
    AND public.is_active_user()
  );

-- Hanya ADMIN & BENDAHARA yang boleh mengunggah bukti transfer / nota
DROP POLICY IF EXISTS receipts_insert_staff ON storage.objects;
CREATE POLICY receipts_insert_staff ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'receipts'
    AND public.is_treasurer_or_admin()
  );

-- Hanya ADMIN & BENDAHARA yang boleh memperbarui/menghapus file bukti
DROP POLICY IF EXISTS receipts_update_staff ON storage.objects;
CREATE POLICY receipts_update_staff ON storage.objects
  FOR UPDATE TO authenticated
  USING (
    bucket_id = 'receipts'
    AND public.is_treasurer_or_admin()
  );

DROP POLICY IF EXISTS receipts_delete_staff ON storage.objects;
CREATE POLICY receipts_delete_staff ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'receipts'
    AND public.is_treasurer_or_admin()
  );
