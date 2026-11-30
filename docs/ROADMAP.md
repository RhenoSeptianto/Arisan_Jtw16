# IMPLEMENTATION ROADMAP — ARISAN JTW 16 FAMILY

Pengerjaan dilakukan bertahap dalam **8 Fase** dengan pengujian wajib di setiap fase sebelum berlanjut ke fase berikutnya.

---

## Fase 0 — Perencanaan & Persetujuan *(Sedang Berjalan)*
- [x] Inspeksi workspace (`d:\APPWEB\ARISAN`).
- [x] Diskusi mendalam kebutuhan khusus **Arisan JTW 16 Family (Putaran 2027)**.
- [x] Pembuatan 5 dokumen blueprint di folder `docs/`:
  - `PROJECT_PLAN.md`
  - `ARCHITECTURE.md`
  - `DATABASE_SCHEMA.md`
  - `BUSINESS_RULES.md`
  - `ROADMAP.md`
- [ ] Review & persetujuan user untuk mulai Phase 1.

---

## Phase 1 — Project Foundation
**Tujuan:** Menyiapkan fondasi aplikasi frontend yang rapi, responsif, dan terhubung ke konfigurasi Supabase.
- [ ] Inisialisasi Vite + React + TypeScript di `d:\APPWEB\ARISAN`.
- [ ] Setup Tailwind CSS, Lucide Icons, React Router (`HashRouter`), TanStack Query, Zod, Recharts.
- [ ] Setup Supabase client (`src/lib/supabase.ts`) + `.env.example`.
- [ ] Setup Design System dasar (palet Navy/Dark Blue, Emerald hijau finansial, komponen UI dasar: Button, Card, Badge, Modal, MoneyDisplay, Layout Desktop Sidebar & Mobile BottomNav).
- **Verifikasi Phase 1:** `npm run typecheck`, `npm run build` sukses tanpa error, layout responsif tampil rapi di desktop & mobile.

---

## Phase 2 — Database, RLS & Atomic RPCs
**Tujuan:** Membangun skema PostgreSQL yang tangguh, aman, dan teruji sebelum fitur UI tersambung.
- [ ] Membuat SQL Migrations terstruktur (`001` s/d `007`) di `supabase/migrations/`:
  - Extensions (`pgcrypto`) & ENUMs.
  - 16 tabel inti dengan constraint `BIGINT` & index.
  - Trigger immutability pada `financial_ledger` & `audit_logs`, plus SQL Views untuk rekonsiliasi saldo.
  - RLS Policies lengkap (Admin, Bendahara, Member Read-Only).
  - Atomic RPC Functions (verifikasi bayar, undian acak server-side, pencairan pemenang + potongan tabungan otomatis, pengeluaran konsumsi, pencairan tabungan, reversal).
  - Private Storage bucket `receipts` & Storage RLS policies.
- [ ] Membuat `supabase/seed.sql` contoh konfigurasi awal Putaran 2027 (24 anggota, Rp160k, 2 pemenang, potong Rp500k).
- **Verifikasi Phase 2:** Uji skrip migrasi di Supabase SQL Editor, verifikasi integritas constraint, RLS (pastikan role `MEMBER` ditolak untuk mutasi), dan rekonsiliasi ledger.

---

## Phase 3 — Authentication, Profiles & Member Management
**Tujuan:** Mengaktifkan sistem login tanpa email (Kode Keluarga & Username Pengurus) serta pengelolaan anggota.
- [ ] Halaman Login 2-Tab (*Anggota Keluarga* via Kode Keluarga & *Pengurus* via Username + Password).
- [ ] AuthContext, Route Guards berbasis role, dan halaman Pengaturan Akun (ganti password).
- [ ] Halaman Manajemen Anggota Keluarga (CRUD daftar anggota, status aktif, pencarian, dukungan multi-slot).
- [ ] Halaman Pengaturan Keluarga (Rekening tujuan transfer, pengumuman dashboard).
- **Verifikasi Phase 3:** Uji login Admin, Bendahara 1/2, dan Anggota (Kode Keluarga); verifikasi isolasi menu & RLS.

---

## Phase 4 — Program Configuration & Arisan Engine
**Tujuan:** Membangun mesin arisan yang fleksibel dan *user-friendly*.
- [ ] Halaman Manajemen Program / Putaran & **Pengaturan Program Arisan** lengkap dengan **Live Preview Simulasi** (24/30+ anggota, 1/2+ pemenang, Full Pot / Split Pot / Fixed Payout, potongan tabungan).
- [ ] Generator Jadwal Tagihan (`contribution_schedules`) per pertemuan (Januari–Desember 2027).
- [ ] Halaman **Undian (Lucky Draw)**: indikator status kelunasan (terkunci jika belum 100% lunas), daftar kandidat, tombol jalankan undian (RPC `pgcrypto`), animasi pengocokan transparan, histori & bukti hasil undian, serta prosedur pembatalan diaudit.
- [ ] Halaman **Pencairan Pemenang**: 1 klik proses pencairan (otomatis Rp700k bersih + Rp500k masuk saldo tabungan pemenang).
- **Verifikasi Phase 4:** Uji validasi slot & nominal, uji kunci undian sebelum 100% lunas, uji undian setelah lunas, uji pencairan & penambahan saldo tabungan pemenang.

---

## Phase 5 — Savings Engine & Consumption Cash
**Tujuan:** Memisahkan dan memvisualisasikan Tabungan Jalan-Jalan serta Kas Konsumsi secara transparan.
- [ ] Halaman **Tabungan Jalan-Jalan**: progress bar target Oktober 2027, daftar saldo tabungan individual per anggota (rincian setoran rutin + potongan menang), histori transaksi per anggota.
- [ ] Fitur Pencairan Tabungan (pencairan massal acara jalan-jalan Oktober & penarikan perorangan dengan validasi tidak melebihi saldo).
- [ ] Halaman **Kas Konsumsi**: pemasukan Rp10k/orang, form catat pengeluaran konsumsi Bendahara (dengan kompresi & upload foto nota), dan sisa saldo kas konsumsi.
- **Verifikasi Phase 5:** Uji penolakan penarikan melebihi saldo, uji kecocokan saldo `savings_accounts` vs `financial_ledger`.

---

## Phase 6 — Payment Management, Financial Ledger & Reports
**Tujuan:** Menyelesaikan operasional harian Multi-Bendahara dan pelaporan transparan.
- [ ] Halaman **Manajemen Pembayaran**: filter per pertemuan, status lunas/belum, modal Verifikasi Transfer (upload bukti terkompresi) & tombol cepat **Terima Cash**, plus **Rekap Cash per Bendahara**.
- [ ] Halaman **Financial Ledger**: tampilan seluruh arus kas per kantong (`ARISAN`, `SAVINGS`, `CONSUMPTION`), filter, dan modal **Reversal Transaction** (khusus Admin).
- [ ] Halaman **8 Laporan Keuangan**:
  1. Laporan pembayaran per anggota
  2. Laporan arisan per periode
  3. Laporan pemenang
  4. Laporan tabungan jalan-jalan
  5. Laporan pencairan
  6. Laporan transaksi (ledger) & rekap cash per bendahara
  7. Laporan tunggakan
  8. Rekonsiliasi saldo 3 kantong dana
- [ ] Export CSV, Print-friendly PDF, dan tombol **Salin Laporan untuk WA Grup**.
- [ ] Halaman **Audit Log** (khusus Admin/Bendahara).
- **Verifikasi Phase 6:** Uji concurrency/idempotency verifikasi, uji reversal, uji ekspor CSV & print PDF.

---

## Phase 7 — Dashboard & UI Polishing
**Tujuan:** Menyempurnakan pengalaman pengguna di Desktop & HP.
- [ ] Dashboard Pengurus & Dashboard Anggota (KPI dari database, Progress Dana Jalan-Jalan, jadwal pertemuan berikutnya, grafik Recharts perkembangan dana).
- [ ] Pemilih "Cek Riwayat Saya" di Dashboard Anggota (dropdown nama anggota untuk lihat status bayar & tabungan pribadi).
- [ ] Audit responsivitas mobile (Card view untuk tabel, navigasi bawah nyaman, loading skeleton, toast feedback).
- **Verifikasi Phase 7:** Uji tampilan di viewport Desktop (1280px+) dan Mobile (375px–430px), pastikan tidak ada tombol dekoratif tanpa fungsi.

---

## Phase 8 — Testing, Documentation & GitHub Pages Deployment
**Tujuan:** Memastikan aplikasi siap produksi dan mudah dijalankan/dipelihara.
- [ ] Unit test logika perhitungan (`arisanMath`, `formatters`, `waFormatter`) menggunakan Vitest.
- [ ] Uji integrasi & keamanan akhir (RLS check, storage signed URL check, build production check).
- [ ] Konfigurasi `.github/workflows/deploy.yml` untuk auto-deploy ke GitHub Pages.
- [ ] Penulisan `README.md` lengkap (panduan setup Supabase, env vars, pembuatan akun Admin/Bendahara/Kode Keluarga, dan deployment).
- **Verifikasi Phase 8:** `npm test` & `npm run build` lulus 100%, siap push ke GitHub dan live di GitHub Pages.
