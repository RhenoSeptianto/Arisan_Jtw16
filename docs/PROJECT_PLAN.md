# PROJECT PLAN — ARISAN JTW 16 FAMILY
*(Berbasis Arsitektur ARISAN FLEX — Flexible Arisan & Savings Management Platform)*

## 1. Ringkasan Eksekutif

**Arisan JTW 16 Family** adalah aplikasi web pengelolaan arisan, tabungan jalan-jalan, dan kas konsumsi khusus keluarga besar **JTW 16 Family**. Aplikasi ini dibangun dengan arsitektur yang **fleksibel, transparan, aman, dan dapat dipakai lintas tahun/putaran**—tanpa mengunci jumlah anggota, nominal iuran, maupun jumlah pemenang di dalam source code.

Putaran perdana direncanakan mulai **Januari 2027** (pengocokan di akhir bulan) dengan skema awal 24 anggota, iuran Rp160.000/pertemuan (Rp100.000 arisan + Rp50.000 tabungan + Rp10.000 konsumsi), 2 pemenang per pertemuan, dan potongan otomatis Rp500.000 dari setiap pemenang yang langsung masuk ke saldo tabungan pribadi untuk **Dana Jalan-Jalan Keluarga setiap bulan Oktober**.

---

## 2. Tujuan Produk

1. Mengelola data anggota keluarga JTW 16 Family secara dinamis (mendukung 24, 30, atau jumlah anggota/slot berapa pun).
2. Memisahkan pembukuan **Dana Arisan**, **Tabungan Jalan-Jalan**, dan **Kas Konsumsi** secara otomatis dalam satu buku besar (*Financial Ledger*).
3. Menyediakan halaman **Pengaturan Program Arisan** yang *user-friendly* bagi Admin lengkap dengan **Live Simulasi Hitungan** (mendukung metode `FULL_POT`, `SPLIT_POT`, dan `FIXED_PAYOUT`, 1 pemenang maupun multi-pemenang).
4. Mendukung **banyak Bendahara** (2–3 bendahara atau lebih) dengan pencatatan jejak pertanggungjawaban per bendahara dan perlindungan anti-verifikasi ganda.
5. Mendukung pembayaran **Transfer (bukti dikirim via WA Grup → diinput/verifikasi Bendahara)** dan **Tunai/Cash (dicatat langsung oleh Bendahara)**.
6. Menjalankan **pengundian acak yang transparan & aman di server**, dengan kunci wajib **100% lunas** di hari-H sebelum undian dapat dilaksanakan.
7. Memproses **pencairan pemenang** secara atomik: memotong otomatis tabungan jalan-jalan (Rp500.000) langsung masuk ke saldo tabungan pribadi pemenang dan mencatat nominal bersih (Rp700.000) yang diterima pemenang.
8. Menyediakan akses **Transparansi Read-Only** bagi seluruh anggota keluarga menggunakan **1 Kode Keluarga** tanpa ribet daftar akun/email.
9. Menyediakan laporan keuangan lengkap, ekspor CSV, cetak PDF, tombol **Salin Laporan untuk WA Grup**, dan *audit trail* permanen.

---

## 3. Pengguna & Role

| Role | Cara Masuk | Hak Akses Utama |
|---|---|---|
| **ADMIN** *(Ketua / Pengelola)* | Username + Password *(tanpa email di UI)* | Kelola daftar anggota, buat & atur program/putaran arisan, atur kode keluarga & rekening, jalankan & sahkan undian, lihat semua laporan & audit log. |
| **BENDAHARA** *(bisa 2, 3, atau lebih)* | Username + Password pribadi *(tanpa email di UI)* | Verifikasi pembayaran transfer (dengan lampiran bukti dari WA), terima pembayaran cash, proses pencairan pemenang & potongan tabungan otomatis, catat pengeluaran kas konsumsi & pencairan dana jalan-jalan, cetak & salin laporan WA. |
| **MEMBER** *(1 Akses Bersama)* | 1 **Kode Keluarga** *(tanpa email & tanpa daftar akun)* | **100% Read-Only:** lihat dashboard transparansi, progress Dana Jalan-Jalan Oktober, status lunas seluruh anggota, saldo tabungan masing-masing anggota, kas konsumsi, jadwal & hasil undian. |

---

## 4. Ruang Lingkup Fitur Utama

### A. Modul Autentikasi & Pengaturan Keluarga
- Login tanpa email (Tab Anggota: Kode Keluarga; Tab Pengurus: Username + Password).
- Pendaftaran publik (*public register*) dimatikan demi keamanan data keluarga.
- Ganti password mandiri untuk pengurus di dalam aplikasi.
- Pengaturan rekening tujuan transfer keluarga & Kode Keluarga.

### B. Modul Anggota & Program (Dinamis)
- Manajemen daftar anggota keluarga (tidak perlu akun login per anggota; mendukung multi-slot jika 1 orang memegang >1 nomor).
- Manajemen Program / Putaran (contoh: *Putaran 2027*, *Putaran 2028*, dst.) tanpa merusak histori putaran lama.
- Form pengaturan program *user-friendly* + **Live Preview Simulasi** (pot arisan, hadiah bruto, potongan tabungan, terima bersih, proyeksi tabungan per Oktober & akhir putaran).

### C. Modul Pembayaran & Verifikasi (Multi-Bendahara)
- Generate tagihan otomatis per pertemuan untuk seluruh peserta program.
- Input pembayaran **Transfer** (dengan opsional upload foto bukti dari WA yang dikompresi otomatis) dan **Tunai/Cash** langsung oleh Bendahara.
- Rekap uang tunai yang dipegang per masing-masing Bendahara.
- Pencegahan double-payment & double-verification di level database.

### D. Modul Undian (Server-Side Lucky Draw)
- Kunci otomatis di server: undian hanya bisa dijalankan jika 100% anggota pada periode tersebut sudah lunas (`VERIFIED`).
- Pengacakan kriptografis di PostgreSQL (`pgcrypto`) dengan snapshot daftar kandidat permanen.
- Tampilan animasi pengocokan yang transparan untuk ditonton saat kumpul keluarga akhir bulan.
- Prosedur pembatalan undian yang diaudit (tidak bisa diundi ulang sembarangan).

### E. Modul Pencairan, Tabungan Jalan-Jalan & Kas Konsumsi
- Pencairan pemenang atomik: otomatis potong tabungan (misal Rp500.000) langsung masuk ke saldo tabungan pribadi pemenang + catat net payout (Rp700.000).
- Buku tabungan individual per anggota (rincian setoran rutin + potongan menang arisan + penarikan/pencairan jalan-jalan).
- Progress bar target **Dana Jalan-Jalan Oktober**.
- Pencatatan pengeluaran **Kas Konsumsi** (uang tuan rumah / belanja snack + opsional foto nota).

### F. Modul Financial Ledger, Laporan & Audit Trail
- Buku besar *append-only* (tidak bisa diedit/dihapus; koreksi wajib lewat transaksi *reversal*).
- 8 jenis laporan + filter periode/anggota + Export CSV + Print-friendly PDF.
- Tombol **Salin Ringkasan untuk WA Grup**.
- Audit Log permanen untuk seluruh aksi penting pengurus.

---

## 5. Ketentuan Teknologi & Infrastruktur (Zero-Cost / Free Tier)

- **Frontend:** React + Vite + TypeScript + Tailwind CSS + Lucide Icons + TanStack Query + Recharts.
- **Backend:** Supabase Free Tier (PostgreSQL, Auth, Private Storage, RPC Functions).
- **Hosting:** GitHub Repository + GitHub Pages (CI/CD via GitHub Actions).
- **Keamanan Konfigurasi:** Menggunakan `.env` dan `.env.example`. Frontend hanya menggunakan `VITE_SUPABASE_ANON_KEY`; `service_role` key tidak pernah ditaruh di frontend maupun repository.

---

## 6. Kriteria Penerimaan (Acceptance Criteria)

Aplikasi dinyatakan selesai dan siap pakai (*production-ready*) untuk **Arisan JTW 16 Family (Putaran 2027)** apabila:
1. Admin dapat membuat dan mengonfigurasi program secara dinamis (24 anggota / >24 anggota, 1 pemenang / 2 pemenang / multi-pemenang, `FULL_POT` / `SPLIT_POT` / `FIXED_PAYOUT`, potongan tabungan pemenang, dan iuran konsumsi).
2. Bendahara (2–3 akun berbeda) dapat mencatat pembayaran TF dan Cash tanpa risiko data ganda, dan setiap aksi tercatat jelas nama Bendaharanya.
3. Pembayaran Rp160.000 otomatis terpecah akurat di `financial_ledger` menjadi Arisan Rp100.000, Tabungan Rp50.000, dan Konsumsi Rp10.000.
4. Undian terkunci otomatis selama belum 100% lunas, dan setelah lunas berjalan acak di server serta menyimpan snapshot kandidat dan pemenang secara permanen.
5. Pencairan pemenang otomatis memotong Rp500.000 dan langsung menambah saldo tabungan pribadi pemenang tersebut dalam 1 transaksi atomik.
6. Anggota dapat masuk menggunakan 1 Kode Keluarga dan melihat seluruh transparansi data secara *read-only* tanpa bisa mengubah data apa pun (diverifikasi di level PostgreSQL RLS).
7. Seluruh angka di dashboard dan 8 laporan cocok 100% dengan rekonsiliasi `financial_ledger`.
8. Aplikasi responsif di Desktop dan Mobile (HP), lolos uji unit/integrasi/keamanan, dan berhasil dideploy ke GitHub Pages.
