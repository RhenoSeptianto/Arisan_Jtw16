# Arisan JTW 16 Family
*(Dibangun di atas arsitektur ARISAN FLEX — Flexible Arisan, Savings & Consumption Management Platform)*

Aplikasi web transparan, fleksibel, dan aman untuk mengelola arisan keluarga besar **JTW 16 Family** (mulai Putaran 2027), lengkap dengan pembukuan terpisah untuk **Kas Arisan**, **Tabungan Jalan-Jalan Oktober**, dan **Kas Konsumsi**.

---

## Fitur Utama

- **Login Tanpa Email:**
  - **Anggota Keluarga:** masuk cukup dengan **1 Kode Keluarga** (100% *Read-Only*, dijaga PostgreSQL RLS).
  - **Admin & Multi-Bendahara (2–3+ Bendahara):** masuk menggunakan **Username + Password** masing-masing sehingga jejak verifikasi & rekap cash per bendahara tercatat akurat.
- **Pengaturan Program Dinamis + Live Simulasi:**
  - Tidak ada angka yang dikunci di kode. Mendukung 24 anggota atau >24 anggota, 1 pemenang atau 2+ pemenang, metode `SPLIT_POT` / `FULL_POT` / `FIXED_PAYOUT`, dan potongan otomatis tabungan pemenang.
- **Pembayaran Transfer & Tunai (Cash) + Anti-Duplikasi:**
  - 1 pembayaran (`Rp160.000`) otomatis terpecah atomik ke 3 kantong di `financial_ledger`: Arisan (`Rp100.000`), Tabungan (`Rp50.000`), dan Konsumsi (`Rp10.000`).
  - Kompresi otomatis foto bukti transfer/nota di browser (<= 250 KB) ke private bucket Supabase Storage.
  - Tombol 1-klik **Salin Laporan untuk WA Grup**.
- **Undian Acak Server-Side (`pgcrypto`):**
  - Terkunci otomatis di server selama belum 100% lunas di hari-H.
  - Menyimpan snapshot kandidat dan hash acak permanen.
- **Pencairan Pemenang Otomatis Potong Tabungan:**
  - 1 klik pencairan pemenang otomatis memotong `Rp500.000` dari hadiah bruto `Rp1.200.000` dan langsung menambahkannya ke **saldo tabungan pribadi pemenang**, sambil mencatat pencairan bersih `Rp700.000`.
- **Financial Ledger Immutable, 8 Laporan Keuangan & Audit Trail:**
  - Transaksi ledger tidak dapat diedit/dihapus langsung; koreksi dilakukan via **Reversal Transaction**.
  - 8 laporan lengkap dengan **Export CSV** dan **Cetak / PDF**.

---

## Setup Lokal

### Prasyarat
- **Node.js LTS (v20 / v22+)** — unduh di https://nodejs.org
- Akun **Supabase Free Tier**

### 1. Setup Database Supabase
1. Buat project Supabase (pilih Region *Southeast Asia — Singapore*).
2. Buka **SQL Editor** dan jalankan seluruh isi file `supabase/ALL_IN_ONE_SETUP.sql` (atau jalankan berurutan `supabase/migrations/001` s/d `007` lalu `supabase/seed.sql`).
3. Di **Authentication → Sign In / Providers**:
   - Matikan **Allow new users to sign up** dan **Confirm email**.
   - Pastikan provider **Email** dalam status **ENABLED**.
4. Di **Authentication → Users → Add User**, buat akun:
   - `admin@jtw16.local` (Admin)
   - `bendahara1@jtw16.local` (Bendahara 1)
   - `bendahara2@jtw16.local` (Bendahara 2)
   - `anggota@jtw16.local` (password = **Kode Keluarga**)
5. Jalankan `UPDATE public.profiles ...` sesuai panduan di bagian bawah `supabase/seed.sql`.

### 2. Konfigurasi `.env` & Jalankan Aplikasi
```bash
cp .env.example .env
# Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY (Publishable Key, BUKAN service_role!)

npm install
npm run dev
```

### 3. Pengujian & Build
```bash
npm run typecheck
npm test
npm run build
```

---

## Deployment Gratis ke GitHub Pages

1. Push repository ke GitHub (branch `main`).
2. Buka **Repository Settings → Secrets and variables → Actions**, tambahkan 2 secrets:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Buka **Repository Settings → Pages**, pilih Source: **GitHub Actions**.
4. Setiap push ke `main` otomatis menjalankan typecheck, unit test, build, dan deploy ke GitHub Pages melalui `.github/workflows/deploy.yml`.

---

## Dokumentasi Arsitektur
- [PROJECT_PLAN.md](./docs/PROJECT_PLAN.md)
- [ARCHITECTURE.md](./docs/ARCHITECTURE.md)
- [DATABASE_SCHEMA.md](./docs/DATABASE_SCHEMA.md)
- [BUSINESS_RULES.md](./docs/BUSINESS_RULES.md)
- [ROADMAP.md](./docs/ROADMAP.md)
