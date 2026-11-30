# BUSINESS RULES — ARISAN JTW 16 FAMILY

Dokumen ini menjadi acuan tunggal aturan bisnis yang ditegakkan di backend (PostgreSQL) dan ditampilkan di antarmuka aplikasi.

---

## 1. Skema Awal Putaran 2027 (Dinamis, Tidak Hardcode)

Semua parameter di bawah ini adalah **nilai awal (konfigurasi)** untuk Putaran 2027 dan dapat diubah melalui menu **Pengaturan Program** untuk putaran berikutnya:

- **Mulai Putaran:** Januari 2027 (pengocokan rutin di akhir bulan).
- **Target Jalan-Jalan Keluarga:** Oktober 2027 (Bulan ke-10).
- **Jumlah Peserta Awal:** 24 anggota (mendukung >24 anggota, misal 25, 30, dst. dan mendukung 1 orang memegang >1 slot).
- **Jumlah Pemenang per Pertemuan:** 2 orang (mendukung 1 orang atau lebih).
- **Jumlah Pertemuan:** 12 pertemuan (Januari – Desember 2027).
- **Rincian Iuran per Pertemuan (Total Rp160.000):**
  1. **Iuran Arisan:** `Rp100.000`
  2. **Tabungan Jalan-Jalan:** `Rp50.000`
  3. **Kas Konsumsi:** `Rp10.000`

### Simulasi Angka Putaran 2027 (24 Anggota, 2 Pemenang)
- **Pot Arisan per pertemuan:** `24 × Rp100.000 = Rp2.400.000`
- **Hadiah Bruto per pemenang (`SPLIT_POT`):** `Rp2.400.000 ÷ 2 = Rp1.200.000`
- **Potongan Tabungan Jalan-Jalan per pemenang:** `Rp500.000` *(otomatis masuk saldo tabungan pribadi pemenang)*
- **Uang Bersih diterima pemenang:** `Rp700.000`
- **Kas Konsumsi per pertemuan:** `24 × Rp10.000 = Rp240.000`
- **Proyeksi Dana Jalan-Jalan per Oktober 2027 (Pertemuan ke-10):**
  - Tabungan rutin (10 bln × 24 org × Rp50.000): `Rp12.000.000`
  - Potongan 20 pemenang (Jan–Okt × Rp500.000): `Rp10.000.000`
  - **Total siap pakai di Oktober 2027:** `Rp22.000.000`
- **Total Dana Jalan-Jalan 1 Putaran Penuh (12 Pertemuan):**
  - Tabungan rutin (12 bln × 24 org × Rp50.000): `Rp14.400.000`
  - Potongan 24 pemenang (× Rp500.000): `Rp12.000.000`
  - **Total 1 Putaran Penuh:** `Rp26.400.000` (`Rp1.100.000` per anggota; sisa Nov–Des sebesar `Rp4.400.000` tercatat rapi sebagai saldo tabungan akhir putaran / modal awal tahun berikutnya).

---

## 2. Aturan Konfigurasi Program & Validasi

1. **Tiga Metode Pembagian Arisan:**
   - `FULL_POT`: 1 pemenang menerima 100% pot arisan pertemuan tersebut.
   - `SPLIT_POT`: Pot arisan dibagi rata ke `winners_per_period`. Jika pot tidak habis dibagi bulat dalam Rupiah, sistem menolak konfigurasi saat penyimpanan atau memberi peringatan jelas.
   - `FIXED_PAYOUT`: Nominal bruto per pemenang ditetapkan manual, dengan validasi keras: `fixed_payout_amount × winners_per_period <= total_pot`.
2. **Validasi Potongan Tabungan Pemenang (`winner_savings_deduction`):**
   - Harus `>= 0` dan wajib `< gross_payout_per_winner` (potongan tidak boleh sama dengan atau lebih besar dari hadiah arisan).
3. **Validasi Slot Pemenang:**
   - `Total Slot = winners_per_period × total_periods`.
   - Jika `Total Slot < Jumlah Peserta Aktif`: sistem menampilkan **peringatan** bahwa tidak semua peserta kebagian menang dalam 1 putaran.
   - Jika `Total Slot > Jumlah Peserta Aktif` dan `allow_repeat_winner = FALSE`: sistem menampilkan **error/peringatan** (kecuali periode terakhir menyesuaikan sisa kandidat).
4. **Proteksi Histori:**
   - Setelah sebuah program memiliki minimal 1 transaksi terverifikasi di `financial_ledger`, nominal iuran inti (`arisan_amount`, `savings_amount`, `consumption_amount`) dan `winner_savings_deduction` **dikunci** agar tidak merusak histori. Untuk aturan baru di tahun berikutnya, Admin membuat Program/Putaran baru.

---

## 3. Aturan Pembayaran & Multi-Bendahara

1. **Alur Pembayaran:**
   - **Transfer (`TRANSFER`):** Anggota transfer ke rekening keluarga dan kirim bukti ke WA Grup → salah satu Bendahara membuka tagihan anggota tersebut, memilih metode `TRANSFER`, melampirkan foto bukti (opsional/disarankan), dan mengonfirmasi verifikasi.
   - **Tunai (`CASH`):** Anggota bayar langsung ke Bendahara → Bendahara klik **"Terima Cash"** pada tagihan tersebut.
2. **Pemecahan Otomatis ke 3 Kantong Ledger:**
   - Setiap 1 pembayaran lunas (`Rp160.000`) secara atomik menulis 3 entri `CREDIT` di `financial_ledger`:
     - `ARISAN` (`ARISAN_CONTRIBUTION`): `Rp100.000`
     - `SAVINGS` (`SAVINGS_DEPOSIT`): `Rp50.000` *(+ menambah `savings_accounts.total_regular_deposited`)*
     - `CONSUMPTION` (`CONSUMPTION_FEE`): `Rp10.000`
3. **Anti-Duplikasi & Multi-Bendahara:**
   - Setiap aksi verifikasi menyertakan `idempotency_key` dan mengunci baris `contribution_schedules` (`SELECT ... FOR UPDATE`).
   - Jika 2 Bendahara mengklik verifikasi tagihan yang sama secara bersamaan, hanya permintaan pertama yang berhasil; permintaan kedua ditolak dengan pesan *"Tagihan sudah lunas diverifikasi oleh [Nama Bendahara]"*.
   - Setiap pembayaran mencatat `verified_by` sehingga laporan **Rekap Cash per Bendahara** selalu akurat.

---

## 4. Aturan Undian (Lucky Draw)

1. **Syarat Wajib 100% Lunas:**
   - Jika `require_all_paid_for_draw = TRUE` (default JTW 16 Family), RPC `execute_arisan_draw` memverifikasi bahwa **0 tagihan** pada `period_number` tersebut yang masih berstatus selain `VERIFIED`. Jika masih ada 1 anggota belum lunas, pengundian ditolak oleh server.
2. **Kandidat Sah:**
   - Hanya `program_members` yang `is_active = TRUE` dan `has_won = FALSE` (kecuali `allow_repeat_winner = TRUE`).
   - Jika sisa kandidat pada periode terakhir lebih sedikit dari `winners_per_period` (misal kasus jumlah anggota ganjil), jumlah pemenang otomatis disesuaikan ke jumlah sisa kandidat.
3. **Pengacakan & Pengesahan:**
   - Pengacakan dieksekusi di PostgreSQL menggunakan `pgcrypto` (`gen_random_bytes`), menyimpan snapshot daftar kandidat ke `draw_candidates`, dan menyimpan pemenang ke `draw_winners`.
   - Periode yang sudah `EXECUTED` / `APPROVED` **tidak dapat diundi ulang**.
   - Pembatalan undian hanya boleh dilakukan oleh `ADMIN` **sebelum** pencairan dilakukan, wajib mengisi alasan pembatalan, dan dicatat permanen di `audit_logs`.

---

## 5. Aturan Pencairan Pemenang & Potongan Tabungan Otomatis

1. Saat Bendahara memproses pencairan pemenang (`approve_and_disburse_winner`):
   - Database memvalidasi saldo kantong `ARISAN` >= `gross_amount` (misal Rp1.200.000).
   - Dalam **1 transaksi atomik**, database mencatat:
     - `DEBIT` kantong `ARISAN` (`ARISAN_PAYOUT`) sebesar `net_amount` (`Rp700.000`) → uang diterima pemenang.
     - Jika `savings_deduction > 0`:
       - `DEBIT` kantong `ARISAN` (`ARISAN_TO_SAVINGS_DEDUCTION`) sebesar `Rp500.000`.
       - `CREDIT` kantong `SAVINGS` (`SAVINGS_DEPOSIT`) sebesar `Rp500.000` atas nama pemenang tersebut.
       - Memperbarui `savings_accounts.total_win_deduction_deposited += Rp500.000` milik pemenang tersebut.
   - Status `payouts` berubah menjadi `DISBURSED` dan tercatat di `audit_logs`.

---

## 6. Aturan Tabungan & Kas Konsumsi

1. **Tabungan Jalan-Jalan (`SAVINGS`):**
   - Penarikan / pencairan tabungan (baik massal saat acara Jalan-Jalan Oktober maupun penarikan individu jika anggota keluar) **tidak boleh melebihi `current_balance`** anggota yang bersangkutan (divalidasi di server).
2. **Kas Konsumsi (`CONSUMPTION`):**
   - Pengeluaran konsumsi yang dicatat Bendahara **tidak boleh melebihi saldo kantong `CONSUMPTION`** yang tersedia.
3. **Koreksi Kesalahan (Reversal):**
   - Tidak ada tombol Edit/Hapus pada transaksi di `financial_ledger`.
   - Jika Bendahara salah input, Admin melakukan **Reversal Transaction** (jurnal pembalik dengan alasan wajib), yang otomatis menyesuaikan saldo akun terkait dan tercatat di `audit_logs`.

---

## 7. Aturan Akses & Keamanan

1. Login tidak menggunakan email di UI:
   - Anggota masuk memakai **1 Kode Keluarga** → akses **100% Read-Only**.
   - Admin & Bendahara masuk memakai **Username + Password** masing-masing.
2. Tidak ada halaman Register publik.
3. Seluruh angka di dashboard dan 8 laporan dihitung langsung dari database (`financial_ledger` & views), tidak pernah dari angka lokal frontend.
