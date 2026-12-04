import { supabase } from '@/lib/supabase';

const MAX_DIMENSION = 1280;
const JPEG_QUALITY = 0.78;
const MAX_RAW_BYTES = 2 * 1024 * 1024; // 2 MB

/**
 * Mengompresi gambar bukti transfer/nota di browser agar hemat kuota Supabase Storage (Free Tier 1 GB).
 * File PDF tetap diunggah langsung selama <= 2 MB.
 */
export async function compressReceiptFile(file: File): Promise<File> {
  if (file.type === 'application/pdf') {
    if (file.size > MAX_RAW_BYTES) {
      throw new Error('Ukuran PDF maksimal 2 MB.');
    }
    return file;
  }

  if (!file.type.startsWith('image/')) {
    throw new Error('Format file harus berupa gambar (JPG/PNG/WebP) atau PDF.');
  }

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    return file;
  }

  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY),
  );

  if (!blob) return file;
  if (blob.size > MAX_RAW_BYTES) {
    throw new Error('Gambar terlalu besar setelah kompresi (maks 2 MB).');
  }

  const baseName = file.name.replace(/\.[^.]+$/, '');
  return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
}

export async function uploadReceiptToPrivateBucket(
  folder: string,
  file: File,
): Promise<string> {
  const prepared = await compressReceiptFile(file);
  const rawExt = (prepared.name.split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const allowedExts = new Set(['jpg', 'jpeg', 'png', 'webp', 'pdf']);
  const ext = allowedExts.has(rawExt) ? rawExt : prepared.type === 'application/pdf' ? 'pdf' : 'jpg';
  const safeFolder = folder.replace(/[^a-zA-Z0-9/_-]/g, '');
  const fileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const path = `${safeFolder}/${fileName}`;

  const { error } = await supabase.storage.from('receipts').upload(path, prepared, {
    contentType: prepared.type,
    upsert: false,
  });

  if (error) throw new Error(`Gagal mengunggah bukti: ${error.message}`);
  return path;
}

export async function getReceiptSignedUrl(path: string): Promise<string> {
  const { data, error } = await supabase.storage
    .from('receipts')
    .createSignedUrl(path, 300); // Berlaku 5 menit

  if (error || !data?.signedUrl) {
    throw new Error(error?.message || 'Gagal membuka bukti transaksi.');
  }
  return data.signedUrl;
}
