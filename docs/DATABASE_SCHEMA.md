# DATABASE SCHEMA & DATA DICTIONARY — ARISAN JTW 16 FAMILY

Database dirancang khusus untuk **Arisan JTW 16 Family** dengan tetap mempertahankan fleksibilitas multi-program (lintas tahun/putaran), integritas keuangan `BIGINT` Rupiah, buku besar *immutable*, dan keamanan Row Level Security (RLS).

---

## 1. Entity Relationship Diagram (ERD)

```mermaid
erDiagram
    profiles ||--o{ payments : "verifies"
    profiles ||--o{ draw_rounds : "executes"
    profiles ||--o{ payouts : "disburses"
    profiles ||--o{ consumption_expenses : "records"
    profiles ||--o{ audit_logs : "acts"

    members ||--o{ program_members : "participates_as"
    programs ||--|| program_settings : "configured_by"
    programs ||--o{ program_members : "enrolls"
    programs ||--o{ contribution_schedules : "generates"
    programs ||--o{ draw_rounds : "conducts"
    programs ||--o{ savings_accounts : "tracks"
    programs ||--o{ consumption_expenses : "spends"
    programs ||--o{ financial_ledger : "records"

    program_members ||--o{ contribution_schedules : "billed"
    program_members ||--o| savings_accounts : "owns"
    program_members ||--o{ draw_candidates : "candidate_in"
    program_members ||--o{ draw_winners : "wins"
    program_members ||--o{ payouts : "receives"

    contribution_schedules ||--o{ payments : "paid_via"
    payments ||--o{ financial_ledger : "posts_to"
    draw_rounds ||--o{ draw_candidates : "snapshots"
    draw_rounds ||--o{ draw_winners : "selects"
    draw_winners ||--o| payouts : "disbursed_via"
    payouts ||--o{ financial_ledger : "posts_to"
    consumption_expenses ||--o{ financial_ledger : "posts_to"
```

---

## 2. Daftar ENUM PostgreSQL

| Nama ENUM | Nilai |
|---|---|
| `app_role` | `'ADMIN'`, `'BENDAHARA'`, `'MEMBER'` |
| `program_type` | `'ARISAN'`, `'TABUNGAN'`, `'ARISAN_TABUNGAN'` |
| `program_status` | `'DRAFT'`, `'ACTIVE'`, `'COMPLETED'`, `'ARCHIVED'` |
| `payout_method` | `'FULL_POT'`, `'SPLIT_POT'`, `'FIXED_PAYOUT'` |
| `payment_method` | `'TRANSFER'`, `'CASH'` |
| `payment_status` | `'UNPAID'`, `'PENDING'`, `'VERIFIED'`, `'REJECTED'`, `'CANCELLED'` |
| `draw_status` | `'DRAFT'`, `'EXECUTED'`, `'APPROVED'`, `'CANCELLED'` |
| `payout_type` | `'ARISAN_WIN'`, `'SAVINGS_WITHDRAWAL'`, `'TRIP_DISBURSEMENT'` |
| `payout_status` | `'PENDING'`, `'DISBURSED'`, `'CANCELLED'` |
| `fund_bucket` | `'ARISAN'`, `'SAVINGS'`, `'CONSUMPTION'`, `'OPERATIONAL'` |
| `ledger_direction` | `'CREDIT'`, `'DEBIT'` |
| `ledger_category` | `'ARISAN_CONTRIBUTION'`, `'ARISAN_PAYOUT'`, `'ARISAN_TO_SAVINGS_DEDUCTION'`, `'SAVINGS_DEPOSIT'`, `'SAVINGS_WITHDRAWAL'`, `'CONSUMPTION_FEE'`, `'CONSUMPTION_EXPENSE'`, `'ADJUSTMENT'`, `'REFUND'`, `'REVERSAL'` |

---

## 3. Data Dictionary Lengkap (16 Tabel Inti)

### 1) `profiles`
Menyimpan akun login (Admin, para Bendahara, dan 1 akun bersama Anggota). Terhubung 1:1 dengan `auth.users`.
- `id` `UUID PK` (FK → `auth.users.id`)
- `username` `TEXT UNIQUE NOT NULL` (contoh: `admin`, `bendahara1`, `bendahara2`, `anggota`)
- `full_name` `TEXT NOT NULL` (contoh: `Ketua Arisan`, `Bendahara 1 (Ibu Ani)`)
- `role` `app_role NOT NULL DEFAULT 'MEMBER'`
- `phone` `TEXT`
- `is_active` `BOOLEAN NOT NULL DEFAULT TRUE`
- `created_at`, `updated_at` `TIMESTAMPTZ`

### 2) `app_settings`
Pengaturan global keluarga JTW 16 Family (singleton row).
- `id` `SMALLINT PK DEFAULT 1 CHECK (id = 1)`
- `family_name` `TEXT NOT NULL DEFAULT 'Arisan JTW 16 Family'`
- `bank_accounts` `JSONB NOT NULL DEFAULT '[]'` *(daftar rekening/QRIS tujuan transfer Bendahara)*
- `announcement` `TEXT` *(pengumuman singkat di dashboard anggota)*
- `updated_by` `UUID FK → profiles(id)`
- `updated_at` `TIMESTAMPTZ`

### 3) `members`
Master daftar anggota keluarga JTW 16 Family (tidak wajib punya akun login sendiri).
- `id` `UUID PK DEFAULT gen_random_uuid()`
- `full_name` `TEXT NOT NULL`
- `nickname` `TEXT`
- `phone` `TEXT`
- `notes` `TEXT`
- `is_active` `BOOLEAN NOT NULL DEFAULT TRUE`
- `created_by` `UUID FK → profiles(id)`
- `created_at`, `updated_at` `TIMESTAMPTZ`

### 4) `programs`
Representasi tiap putaran/program (contoh: *Arisan JTW 16 Family — Putaran 2027*).
- `id` `UUID PK DEFAULT gen_random_uuid()`
- `name` `TEXT NOT NULL`
- `description` `TEXT`
- `type` `program_type NOT NULL DEFAULT 'ARISAN_TABUNGAN'`
- `status` `program_status NOT NULL DEFAULT 'DRAFT'`
- `start_date` `DATE NOT NULL` *(misal: `2027-01-01`)*
- `trip_target_month` `DATE` *(misal: `2027-10-01` untuk target jalan-jalan Oktober)*
- `created_by` `UUID FK → profiles(id)`
- `created_at`, `updated_at` `TIMESTAMPTZ`

### 5) `program_settings`
Konfigurasi dinamis per program (1:1 dengan `programs`).
- `program_id` `UUID PK FK → programs(id) ON DELETE CASCADE`
- `arisan_amount` `BIGINT NOT NULL DEFAULT 100000 CHECK (arisan_amount >= 0)`
- `savings_amount` `BIGINT NOT NULL DEFAULT 50000 CHECK (savings_amount >= 0)`
- `consumption_amount` `BIGINT NOT NULL DEFAULT 10000 CHECK (consumption_amount >= 0)`
- `total_periods` `INT NOT NULL CHECK (total_periods > 0)` *(default: 12)*
- `winners_per_period` `INT NOT NULL DEFAULT 2 CHECK (winners_per_period >= 0)`
- `payout_method` `payout_method NOT NULL DEFAULT 'SPLIT_POT'`
- `fixed_payout_amount` `BIGINT CHECK (fixed_payout_amount IS NULL OR fixed_payout_amount > 0)`
- `winner_savings_deduction` `BIGINT NOT NULL DEFAULT 500000 CHECK (winner_savings_deduction >= 0)`
- `allow_repeat_winner` `BOOLEAN NOT NULL DEFAULT FALSE`
- `require_all_paid_for_draw` `BOOLEAN NOT NULL DEFAULT TRUE` *(wajib 100% lunas di hari-H)*
- `due_day` `INT NOT NULL DEFAULT 28 CHECK (due_day BETWEEN 1 AND 31)` *(akhir bulan)*
- `savings_goal_label` `TEXT DEFAULT 'Dana Jalan-Jalan Oktober'`
- `created_at`, `updated_at` `TIMESTAMPTZ`

### 6) `program_members`
Peserta/slot yang terdaftar di dalam sebuah program (mendukung 1 anggota memegang >1 slot).
- `id` `UUID PK DEFAULT gen_random_uuid()`
- `program_id` `UUID NOT NULL FK → programs(id) ON DELETE CASCADE`
- `member_id` `UUID NOT NULL FK → members(id)`
- `slot_number` `INT NOT NULL`
- `slot_label` `TEXT NOT NULL` *(contoh: `Pak Budi` atau `Pak Budi (Slot 2)`)*
- `has_won` `BOOLEAN NOT NULL DEFAULT FALSE`
- `won_period` `INT`
- `is_active` `BOOLEAN NOT NULL DEFAULT TRUE`
- `created_at`, `updated_at` `TIMESTAMPTZ`
- `UNIQUE (program_id, slot_number)`

### 7) `contribution_schedules`
Tagihan iuran per peserta per pertemuan.
- `id` `UUID PK DEFAULT gen_random_uuid()`
- `program_id` `UUID NOT NULL FK → programs(id) ON DELETE CASCADE`
- `program_member_id` `UUID NOT NULL FK → program_members(id) ON DELETE CASCADE`
- `period_number` `INT NOT NULL CHECK (period_number > 0)`
- `period_label` `TEXT NOT NULL` *(contoh: `Januari 2027`)*
- `due_date` `DATE NOT NULL`
- `arisan_due` `BIGINT NOT NULL CHECK (arisan_due >= 0)`
- `savings_due` `BIGINT NOT NULL CHECK (savings_due >= 0)`
- `consumption_due` `BIGINT NOT NULL CHECK (consumption_due >= 0)`
- `total_due` `BIGINT GENERATED ALWAYS AS (arisan_due + savings_due + consumption_due) STORED`
- `status` `payment_status NOT NULL DEFAULT 'UNPAID'`
- `paid_at` `TIMESTAMPTZ`
- `created_at`, `updated_at` `TIMESTAMPTZ`
- `UNIQUE (program_id, program_member_id, period_number)`

### 8) `payments`
Catatan pembayaran (Transfer maupun Cash) yang diverifikasi Bendahara.
- `id` `UUID PK DEFAULT gen_random_uuid()`
- `program_id` `UUID NOT NULL FK → programs(id)`
- `schedule_id` `UUID NOT NULL FK → contribution_schedules(id)`
- `program_member_id` `UUID NOT NULL FK → program_members(id)`
- `payment_method` `payment_method NOT NULL` (`TRANSFER` / `CASH`)
- `amount_paid` `BIGINT NOT NULL CHECK (amount_paid > 0)`
- `proof_path` `TEXT` *(path di private bucket `receipts`, opsional untuk CASH)*
- `notes` `TEXT`
- `status` `payment_status NOT NULL DEFAULT 'VERIFIED'`
- `idempotency_key` `TEXT UNIQUE NOT NULL`
- `recorded_by` `UUID NOT NULL FK → profiles(id)`
- `verified_by` `UUID FK → profiles(id)`
- `verified_at` `TIMESTAMPTZ`
- `rejection_reason` `TEXT`
- `created_at`, `updated_at` `TIMESTAMPTZ`

### 9) `savings_accounts`
Ringkasan saldo tabungan per peserta per program (selalu diperbarui secara atomik bersama `financial_ledger`).
- `id` `UUID PK DEFAULT gen_random_uuid()`
- `program_id` `UUID NOT NULL FK → programs(id) ON DELETE CASCADE`
- `program_member_id` `UUID NOT NULL FK → program_members(id) ON DELETE CASCADE`
- `opening_balance` `BIGINT NOT NULL DEFAULT 0 CHECK (opening_balance >= 0)`
- `total_regular_deposited` `BIGINT NOT NULL DEFAULT 0 CHECK (total_regular_deposited >= 0)`
- `total_win_deduction_deposited` `BIGINT NOT NULL DEFAULT 0 CHECK (total_win_deduction_deposited >= 0)`
- `total_withdrawn` `BIGINT NOT NULL DEFAULT 0 CHECK (total_withdrawn >= 0)`
- `current_balance` `BIGINT GENERATED ALWAYS AS (opening_balance + total_regular_deposited + total_win_deduction_deposited - total_withdrawn) STORED`
- `updated_at` `TIMESTAMPTZ`
- `UNIQUE (program_id, program_member_id)`

### 10) `financial_ledger` *(Append-Only / Immutable)*
Buku besar tunggal sumber kebenaran seluruh arus uang. **Tidak boleh di-UPDATE atau di-DELETE.**
- `id` `UUID PK DEFAULT gen_random_uuid()`
- `program_id` `UUID NOT NULL FK → programs(id)`
- `program_member_id` `UUID FK → program_members(id)` *(NULL untuk transaksi kolektif seperti belanja konsumsi)*
- `period_number` `INT`
- `fund_bucket` `fund_bucket NOT NULL` (`ARISAN` / `SAVINGS` / `CONSUMPTION` / `OPERATIONAL`)
- `category` `ledger_category NOT NULL`
- `direction` `ledger_direction NOT NULL` (`CREDIT` = masuk, `DEBIT` = keluar)
- `amount` `BIGINT NOT NULL CHECK (amount > 0)`
- `reference_type` `TEXT NOT NULL` (`PAYMENT`, `PAYOUT`, `CONSUMPTION_EXPENSE`, `REVERSAL`, `ADJUSTMENT`)
- `reference_id` `UUID NOT NULL`
- `reversal_of_id` `UUID FK → financial_ledger(id)`
- `description` `TEXT NOT NULL`
- `created_by` `UUID NOT NULL FK → profiles(id)`
- `verified_by` `UUID NOT NULL FK → profiles(id)`
- `created_at` `TIMESTAMPTZ NOT NULL DEFAULT now()`

### 11) `draw_rounds`
Sesi pengundian per pertemuan.
- `id` `UUID PK DEFAULT gen_random_uuid()`
- `program_id` `UUID NOT NULL FK → programs(id)`
- `period_number` `INT NOT NULL`
- `period_label` `TEXT NOT NULL`
- `status` `draw_status NOT NULL DEFAULT 'DRAFT'`
- `total_pot_amount` `BIGINT NOT NULL DEFAULT 0`
- `winner_count` `INT NOT NULL`
- `random_seed_hash` `TEXT` *(hash bukti pengacakan server)*
- `executed_by` `UUID FK → profiles(id)`
- `executed_at` `TIMESTAMPTZ`
- `approved_by` `UUID FK → profiles(id)`
- `approved_at` `TIMESTAMPTZ`
- `cancellation_reason` `TEXT`
- `created_at`, `updated_at` `TIMESTAMPTZ`
- *Partial Unique Index:* `UNIQUE (program_id, period_number) WHERE status IN ('EXECUTED', 'APPROVED')`

### 12) `draw_candidates`
Snapshot permanen kandidat sah pada saat undian dijalankan.
- `id` `UUID PK DEFAULT gen_random_uuid()`
- `draw_round_id` `UUID NOT NULL FK → draw_rounds(id) ON DELETE CASCADE`
- `program_member_id` `UUID NOT NULL FK → program_members(id)`
- `snapshot_label` `TEXT NOT NULL`
- `created_at` `TIMESTAMPTZ NOT NULL DEFAULT now()`
- `UNIQUE (draw_round_id, program_member_id)`

### 13) `draw_winners`
Pemenang resmi hasil pengundian.
- `id` `UUID PK DEFAULT gen_random_uuid()`
- `draw_round_id` `UUID NOT NULL FK → draw_rounds(id) ON DELETE CASCADE`
- `program_member_id` `UUID NOT NULL FK → program_members(id)`
- `win_order` `INT NOT NULL`
- `gross_amount` `BIGINT NOT NULL CHECK (gross_amount > 0)` *(contoh: `1200000`)*
- `savings_deduction` `BIGINT NOT NULL DEFAULT 0 CHECK (savings_deduction >= 0)` *(contoh: `500000`)*
- `net_payout_amount` `BIGINT GENERATED ALWAYS AS (gross_amount - savings_deduction) STORED` *(contoh: `700000`)*
- `created_at` `TIMESTAMPTZ NOT NULL DEFAULT now()`
- `UNIQUE (draw_round_id, program_member_id)`

### 14) `payouts`
Pencatatan pencairan dana (menang arisan maupun penarikan/pencairan tabungan jalan-jalan).
- `id` `UUID PK DEFAULT gen_random_uuid()`
- `program_id` `UUID NOT NULL FK → programs(id)`
- `program_member_id` `UUID FK → program_members(id)`
- `payout_type` `payout_type NOT NULL`
- `draw_winner_id` `UUID UNIQUE FK → draw_winners(id)`
- `gross_amount` `BIGINT NOT NULL CHECK (gross_amount > 0)`
- `savings_deduction` `BIGINT NOT NULL DEFAULT 0 CHECK (savings_deduction >= 0)`
- `net_amount` `BIGINT GENERATED ALWAYS AS (gross_amount - savings_deduction) STORED`
- `payment_method` `payment_method NOT NULL DEFAULT 'TRANSFER'`
- `proof_path` `TEXT`
- `notes` `TEXT`
- `status` `payout_status NOT NULL DEFAULT 'PENDING'`
- `disbursed_by` `UUID FK → profiles(id)`
- `disbursed_at` `TIMESTAMPTZ`
- `created_at`, `updated_at` `TIMESTAMPTZ`

### 15) `consumption_expenses`
Pencatatan pengeluaran Kas Konsumsi (uang tuan rumah / belanja konsumsi pertemuan).
- `id` `UUID PK DEFAULT gen_random_uuid()`
- `program_id` `UUID NOT NULL FK → programs(id)`
- `period_number` `INT`
- `expense_date` `DATE NOT NULL`
- `amount` `BIGINT NOT NULL CHECK (amount > 0)`
- `recipient_or_note` `TEXT NOT NULL` *(contoh: `Konsumsi Pertemuan Jan 2027 — Tuan Rumah Pak A`)*
- `proof_path` `TEXT`
- `recorded_by` `UUID NOT NULL FK → profiles(id)`
- `created_at` `TIMESTAMPTZ NOT NULL DEFAULT now()`

### 16) `audit_logs`
Jejak audit permanen (append-only) seluruh aktivitas penting pengurus.
- `id` `UUID PK DEFAULT gen_random_uuid()`
- `actor_id` `UUID NOT NULL FK → profiles(id)`
- `actor_name` `TEXT NOT NULL`
- `action` `TEXT NOT NULL` *(contoh: `PAYMENT_VERIFIED`, `DRAW_EXECUTED`, `WINNER_DISBURSED`, `CONSUMPTION_EXPENSE_RECORDED`)*
- `entity_type` `TEXT NOT NULL`
- `entity_id` `UUID`
- `old_data` `JSONB`
- `new_data` `JSONB`
- `created_at` `TIMESTAMPTZ NOT NULL DEFAULT now()`

---

## 4. Ringkasan Strategi RLS (Row Level Security)

- **Helper Functions (`SECURITY DEFINER`):**
  - `public.current_user_role()` → mengembalikan `app_role` milik `auth.uid()` (hanya jika `is_active = TRUE`).
  - `public.is_admin()` → `current_user_role() = 'ADMIN'`.
  - `public.is_treasurer_or_admin()` → `current_user_role() IN ('ADMIN', 'BENDAHARA')`.
- **Policy Matrix:**
  - `MEMBER` (Kode Keluarga): `SELECT` saja pada tabel operasional & laporan. **0 izin write** (`INSERT`, `UPDATE`, `DELETE` semua ditolak).
  - `BENDAHARA`: `SELECT` semua data + izin menjalankan RPC pembayaran, pencairan pemenang, pencairan tabungan, pengeluaran konsumsi, dan upload bukti ke bucket `receipts`.
  - `ADMIN`: Seluruh izin manajemen anggota, program, pengaturan, eksekusi/persetujuan/pembatalan undian, reversal ledger, dan audit log.
  - `financial_ledger` & `audit_logs`: **Tidak ada policy `UPDATE` atau `DELETE` untuk role mana pun**, ditambah trigger database yang menolak mutasi langsung.
