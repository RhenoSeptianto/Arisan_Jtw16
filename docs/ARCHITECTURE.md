# TECHNICAL ARCHITECTURE — ARISAN JTW 16 FAMILY

## 1. Gambaran Arsitektur Sistem

Aplikasi menggunakan arsitektur **Serverless SPA + PostgreSQL-First Backend** yang 100% berjalan di layanan Free Tier tanpa VPS atau backend tambahan:

```mermaid
flowchart LR
    subgraph Client["Browser (Desktop & Mobile)"]
        UI["React + Vite + TypeScript + Tailwind"]
        QC["TanStack Query (Server State)"]
        COMP["Client Image Compressor (WebP/JPEG <= 250KB)"]
    end

    subgraph Hosting["GitHub Pages"]
        STATIC["Static SPA Bundle (HashRouter)"]
    end

    subgraph Supabase["Supabase Backend (Free Tier)"]
        AUTH["Supabase Auth (JWT + Internal Username Mapping)"]
        RLS["PostgreSQL Row Level Security"]
        RPC["Atomic PostgreSQL RPC Functions (SECURITY DEFINER)"]
        DB["PostgreSQL Database (BIGINT Ledger + Triggers)"]
        ST["Private Storage Bucket (receipts)"]
    end

    UI --> STATIC
    UI --> QC
    UI --> COMP
    QC -->|"Anon Key + User JWT"| AUTH
    QC -->|"Read Queries"| RLS
    QC -->|"Critical Mutations"| RPC
    COMP -->|"Upload / Signed URL"| ST
    RLS --> DB
    RPC --> DB
```

---

## 2. Arsitektur Frontend

| Lapisan | Teknologi | Tanggung Jawab |
|---|---|---|
| Build & Framework | **Vite + React + TypeScript** | SPA cepat, strict type-safety, bundle ringan untuk GitHub Pages. |
| Styling & UI | **Tailwind CSS + Lucide Icons** | Desain fintech bersih (Navy/Dark Blue utama, Emerald hijau untuk positif, latar abu-abu terang, card rounded). |
| Routing | **React Router (`HashRouter`)** | Menghindari masalah 404 saat refresh halaman di GitHub Pages. |
| Server State | **TanStack Query** | Caching, invalidasi otomatis setelah mutasi RPC, loading/error state konsisten. |
| Validasi Form | **Zod** | Validasi input client-side + live preview simulasi perhitungan arisan (validasi final tetap di PostgreSQL). |
| Visualisasi | **Recharts** | Grafik pertumbuhan Dana Jalan-Jalan, arus kas arisan, dan kas konsumsi. |
| Utilitas | **Custom Formatters & Helpers** | Format Rupiah (`Rp1.200.000`), kompresi gambar bukti transfer di browser, generator teks laporan WhatsApp, ekspor CSV, dan print stylesheet PDF. |

### Responsivitas Desktop & Mobile
- **Desktop:** Sidebar navigasi tetap di kiri, Topbar dengan pemilih Program/Putaran aktif, kartu ringkasan KPI, tabel data lengkap, dan grafik.
- **Mobile:** Bottom Navigation bar (maks 4–5 menu utama yang mudah dijangkau jempol), tabel otomatis berubah menjadi tampilan **Card List** yang nyaman dibaca di HP.

---

## 3. Arsitektur Autentikasi Tanpa Email (Username & Kode Keluarga)

Untuk menjaga UX keluarga tetap sangat sederhana namun keamanan tetap enterprise-grade:

1. **Mapping Internal di Frontend:**
   - **Tab Anggota:** User memasukkan **Kode Keluarga** → frontend memanggil `supabase.auth.signInWithPassword({ email: 'anggota@jtw16.local', password: kodeKeluarga })`.
   - **Tab Pengurus:** User memasukkan **Username** (misal `admin`, `bendahara1`, `bendahara2`) + **Password** → frontend otomatis memetakan ke `{username}@jtw16.local` dan login via Supabase Auth.
2. **Keamanan Supabase Auth:**
   - Fitur *Public Sign-Up* dimatikan di dashboard Supabase (tidak ada orang luar bisa mendaftar).
   - *Confirm Email* dimatikan karena akun pengurus & akun `anggota` dibuat langsung oleh Admin/pemilik proyek.
   - Setiap pengurus memiliki `auth.uid()` masing-masing sehingga seluruh aksi di database tercatat akurat di `verified_by`, `executed_by`, dan `audit_logs`.
   - Pengurus dapat mengganti password sendiri dari menu Profil menggunakan `supabase.auth.updateUser({ password })`.

---

## 4. Arsitektur Backend (PostgreSQL-First)

Seluruh logika keuangan dan aturan bisnis kritis **wajib dieksekusi di PostgreSQL**, bukan di frontend:

1. **Read Operations:**
   - Query langsung ke tabel/SQL Views melalui Supabase JS Client dengan proteksi RLS.
   - Dashboard KPI dan saldo tabungan dihitung dari SQL Views / RPC agregasi terhadap `financial_ledger` agar selalu sinkron 100%.
2. **Write Operations Kritis (Atomic RPCs):**
   - `record_payment_and_verify(...)` — Catat bayar Cash atau Verifikasi TF + otomatis pecah ke 3 baris `financial_ledger` (`ARISAN_CONTRIBUTION`, `SAVINGS_DEPOSIT`, `CONSUMPTION_FEE`) + update `savings_accounts` + `audit_logs`.
   - `execute_arisan_draw(...)` — Validasi 100% lunas di periode berjalan + kunci baris + acak pemenang menggunakan `pgcrypto` (`gen_random_bytes`) + simpan snapshot `draw_candidates` + simpan `draw_winners` + `audit_logs`.
   - `approve_and_disburse_winner(...)` — Validasi saldo arisan cukup + catat pencairan bersih (`net_payout`) + otomatis potong `winner_savings_deduction` dari kantong `ARISAN` ke kantong `SAVINGS` atas nama pemenang + update `savings_accounts` + `audit_logs`.
   - `record_consumption_expense(...)` — Catat pengeluaran kas konsumsi + validasi saldo kas konsumsi cukup + `financial_ledger` + `audit_logs`.
   - `record_savings_disbursement(...)` — Pencairan tabungan (massal jalan-jalan Oktober atau perorangan) + validasi tidak melebihi saldo anggota + `financial_ledger` + `audit_logs`.
   - `reverse_ledger_entry(...)` — Koreksi transaksi salah dengan membuat jurnal pembalik (*reversal*) tanpa pernah mengubah/menghapus baris lama.

---

## 5. Arsitektur Keamanan (Defense in Depth)

| Ancaman | Mitigasi |
|---|---|
| Anggota mengedit/menghapus data via DevTools / API langsung | **PostgreSQL RLS:** Role `MEMBER` hanya memiliki policy `SELECT`. Seluruh `INSERT/UPDATE/DELETE` dan RPC mutasi ditolak di database. |
| 2 Bendahara memverifikasi tagihan yang sama bersamaan | **Row-Level Locking (`SELECT ... FOR UPDATE`)** pada `contribution_schedules` + `UNIQUE(idempotency_key)` pada `payments`. |
| Manipulasi nominal uang / pembulatan desimal | Semua kolom uang bertipe `BIGINT` (satuan Rupiah bulat) dengan `CHECK (amount > 0)`. |
| Pengeditan atau penghapusan histori kas | Trigger `BEFORE UPDATE OR DELETE ON financial_ledger` yang selalu memblokir mutasi langsung. |
| Kecurangan undian dari frontend | Pengacakan dilakukan 100% di server PostgreSQL via `pgcrypto`, menyimpan snapshot kandidat, dan dilindungi partial unique index agar periode yang sudah disahkan tidak bisa diundi ulang. |
| Kebocoran foto bukti transfer / nota | Disimpan di **Private Storage Bucket (`receipts`)** dengan batas ukuran 2 MB, validasi MIME (`image/jpeg`, `image/png`, `image/webp`, `application/pdf`), dan hanya diakses lewat **Signed URL** berdurasi singkat (5 menit). |
| Kebocoran kredensial backend | Hanya `VITE_SUPABASE_ANON_KEY` yang ada di frontend. `service_role` key dilarang keras masuk ke kode/repo. |

---

## 6. Strategi Efisiensi Free Tier

- **Kompresi Gambar di Client:** Sebelum diupload ke Supabase Storage (kuota 1 GB), foto bukti transfer / nota dikompresi otomatis di browser ke dimensi maks 1280px (JPEG/WebP ~150–250 KB), sehingga 1 GB cukup untuk >4.000 bukti transaksi.
- **Database Sizing:** Dengan 24–50 anggota dan ~12 pertemuan/tahun, pertumbuhan data < 5 MB/tahun (sangat jauh di bawah batas 500 MB Supabase Free Tier).
- **Backup Berkala:** Menyediakan fitur ekspor CSV/JSON laporan & buku besar untuk arsip lokal Bendahara/Admin.

---

## 7. Struktur Folder Project

```text
ARISAN/
├── docs/
│   ├── PROJECT_PLAN.md
│   ├── ARCHITECTURE.md
│   ├── DATABASE_SCHEMA.md
│   ├── BUSINESS_RULES.md
│   └── ROADMAP.md
├── supabase/
│   ├── migrations/
│   │   ├── 001_extensions_and_enums.sql
│   │   ├── 002_core_tables.sql
│   │   ├── 003_financial_and_draw_tables.sql
│   │   ├── 004_views_and_triggers.sql
│   │   ├── 005_rls_policies.sql
│   │   ├── 006_rpc_functions.sql
│   │   └── 007_storage_policies.sql
│   └── seed.sql
├── src/
│   ├── app/
│   │   ├── router.tsx
│   │   ├── providers.tsx
│   │   └── layouts/
│   │       ├── AppLayout.tsx
│   │       ├── Sidebar.tsx
│   │       └── MobileBottomNav.tsx
│   ├── components/
│   │   ├── ui/               # Button, Card, Badge, Modal, Input, MoneyInput, EmptyState
│   │   └── shared/           # MoneyDisplay, ConfirmDialog, ReceiptPreview, WaReportButton
│   ├── features/
│   │   ├── auth/             # Login (Tab Anggota & Tab Pengurus), AuthContext, RouteGuard
│   │   ├── dashboard/        # Dashboard KPI, Progress Dana Jalan-Jalan, Charts
│   │   ├── members/          # Daftar & CRUD Anggota Keluarga
│   │   ├── programs/         # Pengaturan Program Arisan + Live Preview Simulasi
│   │   ├── payments/         # Tagihan per Pertemuan, Verifikasi TF, Terima Cash, Rekap Bendahara
│   │   ├── draw/             # Lucky Draw Server-Side, Animasi Pengocokan, Histori Pemenang
│   │   ├── payouts/          # Pencairan Pemenang (Otomatis Potong Tabungan) & Penarikan Tabungan
│   │   ├── savings/          # Buku Tabungan per Anggota & Dana Jalan-Jalan
│   │   ├── consumption/      # Kas Konsumsi (Pemasukan & Pencatatan Pengeluaran)
│   │   ├── ledger/           # Financial Ledger & Reversal Modal
│   │   ├── reports/          # 8 Laporan Keuangan, Export CSV, Print PDF
│   │   └── settings/         # Profil Pengurus, Ganti Password, Rekening Keluarga, Audit Log
│   ├── lib/
│   │   ├── supabase.ts
│   │   ├── formatters.ts     # formatIDR, formatDateID
│   │   ├── arisanMath.ts     # Helper live preview di UI (validasi final tetap di DB)
│   │   ├── imageCompressor.ts
│   │   ├── csvExport.ts
│   │   └── waFormatter.ts
│   ├── types/
│   │   └── database.ts
│   ├── index.css
│   └── main.tsx
├── .env.example
├── .github/workflows/deploy.yml
├── package.json
├── tailwind.config.ts
├── tsconfig.json
├── vite.config.ts
└── README.md
```
