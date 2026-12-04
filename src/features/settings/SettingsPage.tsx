import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  Building2,
  Database,
  Download,
  KeyRound,
  LogOut,
  Plus,
  Save,
  ShieldCheck,
  Trash2,
  UserCog,
  X,
} from 'lucide-react';
import { Badge, Button, Card, CardContent, CardHeader } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import type { BankAccountInfo } from '@/types/database';
import {
  adminResetDatabaseRpc,
  downloadFullDatabaseBackup,
  fetchAppSettings,
  fetchStaffProfiles,
  updateAppSettings,
} from './settingsApi';

export function SettingsPage() {
  const { profile, isAdmin, isStaff, signOut, updatePassword } = useAuth();
  const queryClient = useQueryClient();

  const { data: settings } = useQuery({
    queryKey: ['app_settings'],
    queryFn: fetchAppSettings,
  });

  const { data: staffProfiles = [] } = useQuery({
    queryKey: ['staff_profiles'],
    queryFn: fetchStaffProfiles,
  });

  const [familyName, setFamilyName] = useState('Arisan JTW 16 Family');
  const [announcements, setAnnouncements] = useState<string[]>(['']);
  const [bankAccounts, setBankAccounts] = useState<BankAccountInfo[]>([]);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwMessage, setPwMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [isUpdatingPw, setIsUpdatingPw] = useState(false);

  // Database & Backup state (Admin)
  const [isBackingUp, setIsBackingUp] = useState(false);
  const [dbFeedback, setDbFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [resetModalMode, setResetModalMode] = useState<'TRANSACTIONS_ONLY' | 'FULL_RESET' | null>(
    null,
  );
  const [resetPhrase, setResetPhrase] = useState('');

  const resetDbMutation = useMutation({
    mutationFn: async () => {
      if (!resetModalMode) throw new Error('Mode reset tidak dipilih.');
      return adminResetDatabaseRpc(resetModalMode, resetPhrase);
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries();
      setResetModalMode(null);
      setResetPhrase('');
      setDbFeedback({ type: 'ok', text: res.message });
    },
    onError: (err) => {
      setDbFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mereset database.',
      });
    },
  });

  async function handleBackupDownload() {
    setDbFeedback(null);
    setIsBackingUp(true);
    try {
      const filename = await downloadFullDatabaseBackup();
      setDbFeedback({
        type: 'ok',
        text: `Backup berhasil diunduh (${filename}). Simpan file ini di tempat aman!`,
      });
    } catch (err) {
      setDbFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengunduh backup.',
      });
    } finally {
      setIsBackingUp(false);
    }
  }

  useEffect(() => {
    if (settings) {
      setFamilyName(settings.family_name);
      const lines = (settings.announcement ?? '')
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      setAnnouncements(lines.length > 0 ? lines : ['']);
      setBankAccounts(Array.isArray(settings.bank_accounts) ? settings.bank_accounts : []);
    }
  }, [settings]);

  const saveSettingsMutation = useMutation({
    mutationFn: () => {
      const joinedAnnouncements = announcements
        .map((a) => a.trim())
        .filter(Boolean)
        .join('\n');
      return updateAppSettings({
        family_name: familyName,
        announcement: joinedAnnouncements || null,
        bank_accounts: bankAccounts.filter((b) => b.bank_name.trim() && b.account_number.trim()),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['app_settings'] });
      setSettingsSavedMsg('Pengaturan keluarga & pengumuman berhasil disimpan.');
      setTimeout(() => setSettingsSavedMsg(null), 3500);
    },
  });

  function addAnnouncementRow() {
    setAnnouncements((prev) => [...prev, '']);
  }

  function updateAnnouncementRow(index: number, value: string) {
    setAnnouncements((prev) => prev.map((row, idx) => (idx === index ? value : row)));
  }

  function removeAnnouncementRow(index: number) {
    setAnnouncements((prev) => {
      const next = prev.filter((_, idx) => idx !== index);
      return next.length > 0 ? next : [''];
    });
  }

  function addBankAccount() {
    setBankAccounts((prev) => [
      ...prev,
      { bank_name: '', account_number: '', account_holder: '', notes: '' },
    ]);
  }

  function updateBankRow(index: number, field: keyof BankAccountInfo, value: string) {
    setBankAccounts((prev) =>
      prev.map((row, idx) => (idx === index ? { ...row, [field]: value } : row)),
    );
  }

  function removeBankRow(index: number) {
    setBankAccounts((prev) => prev.filter((_, idx) => idx !== index));
  }

  async function handlePasswordSubmit(event: FormEvent) {
    event.preventDefault();
    setPwMessage(null);
    if (newPassword.length < 6) {
      setPwMessage({ type: 'err', text: 'Password baru minimal 6 karakter.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwMessage({ type: 'err', text: 'Konfirmasi password tidak cocok.' });
      return;
    }
    setIsUpdatingPw(true);
    try {
      await updatePassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
      setPwMessage({ type: 'ok', text: 'Password berhasil diperbarui.' });
    } catch (err) {
      setPwMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui password.',
      });
    } finally {
      setIsUpdatingPw(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-navy-950">
            Pengaturan &amp; Akun
          </h2>
          <p className="text-sm text-slate-500">
            Informasi akun aktif, rekening tujuan transfer keluarga, dan daftar pengurus.
          </p>
        </div>
        <Button variant="secondary" leftIcon={<LogOut className="h-4 w-4" />} onClick={() => void signOut()}>
          Keluar Aplikasi
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Profil Akun Aktif */}
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-navy-700" />
              <h3 className="text-sm font-bold text-navy-950">Akun Saat Ini</h3>
            </div>
            <Badge variant={isAdmin ? 'navy' : isStaff ? 'emerald' : 'neutral'}>
              {profile?.role ?? 'MEMBER'}
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3 text-sm">
            <div className="flex justify-between border-b border-slate-100 pb-2.5">
              <span className="text-slate-500">Nama</span>
              <span className="font-bold text-navy-950">{profile?.full_name ?? '—'}</span>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-2.5">
              <span className="text-slate-500">Username</span>
              <span className="font-mono text-xs font-semibold text-navy-800">
                {profile?.username ?? '—'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Hak Akses</span>
              <span className="text-xs font-medium text-slate-600">
                {isAdmin
                  ? 'Kontrol Penuh (Admin / Ketua)'
                  : isStaff
                    ? 'Verifikasi Pembayaran, Pencairan & Kas (Bendahara)'
                    : 'Read-Only Transparansi Keluarga'}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Ganti Password (Khusus Pengurus) */}
        {isStaff ? (
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <KeyRound className="h-5 w-5 text-navy-700" />
                <h3 className="text-sm font-bold text-navy-950">Ganti Password Pengurus</h3>
              </div>
            </CardHeader>
            <CardContent>
              <form onSubmit={handlePasswordSubmit} className="space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Password Baru
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    required
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-navy-600 focus:ring-2 focus:ring-navy-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Ulangi Password Baru
                  </label>
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Ketik ulang password baru"
                    required
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-navy-600 focus:ring-2 focus:ring-navy-100"
                  />
                </div>
                {pwMessage ? (
                  <p
                    className={`rounded-xl px-3 py-2 text-xs font-medium ${
                      pwMessage.type === 'ok'
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {pwMessage.text}
                  </p>
                ) : null}
                <Button type="submit" variant="primary" size="sm" isLoading={isUpdatingPw}>
                  Simpan Password Baru
                </Button>
              </form>
            </CardContent>
          </Card>
        ) : null}
      </div>

      {/* Rekening Tujuan Transfer & Pengumuman Keluarga */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Building2 className="h-5 w-5 text-navy-700" />
            <h3 className="text-sm font-bold text-navy-950">
              Rekening Tujuan Transfer &amp; Pengumuman Keluarga
            </h3>
          </div>
          {isAdmin ? (
            <Button size="sm" variant="secondary" leftIcon={<Plus className="h-3.5 w-3.5" />} onClick={addBankAccount}>
              Tambah Rekening
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-4">
          {isAdmin ? (
            <>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-700">
                  Nama Kelompok Keluarga
                </label>
                <input
                  type="text"
                  value={familyName}
                  onChange={(e) => setFamilyName(e.target.value)}
                  className="w-full max-w-md rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-navy-600"
                />
              </div>

              {/* Kelola Daftar Pengumuman Berputar di Beranda */}
              <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-bold text-navy-950">
                      Daftar Pengumuman Beranda (Otomatis Berganti)
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Tambahkan beberapa pengumuman sekaligus — semuanya akan otomatis tampil
                      bergantian di banner atas Beranda.
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    leftIcon={<Plus className="h-3.5 w-3.5" />}
                    onClick={addAnnouncementRow}
                  >
                    Tambah Pengumuman
                  </Button>
                </div>

                <div className="space-y-2">
                  {announcements.map((text, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-navy-900/10 text-xs font-bold text-navy-800">
                        {idx + 1}
                      </span>
                      <input
                        type="text"
                        value={text}
                        onChange={(e) => updateAnnouncementRow(idx, e.target.value)}
                        placeholder="Contoh: Kumpul arisan bulan ini di rumah Pak Budi jam 10.00 WIB"
                        className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-navy-600"
                      />
                      <button
                        type="button"
                        onClick={() => removeAnnouncementRow(idx)}
                        className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                        title="Hapus pengumuman"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-3">
                {bankAccounts.map((bank, idx) => (
                  <div
                    key={idx}
                    className="grid gap-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-4"
                  >
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                        Nama Bank
                      </label>
                      <input
                        type="text"
                        value={bank.bank_name}
                        onChange={(e) => updateBankRow(idx, 'bank_name', e.target.value)}
                        placeholder="BCA / BRI / Mandiri"
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-navy-600"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                        No. Rekening
                      </label>
                      <input
                        type="text"
                        value={bank.account_number}
                        onChange={(e) => updateBankRow(idx, 'account_number', e.target.value)}
                        placeholder="Nomor Rekening"
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-navy-600"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                        Atas Nama
                      </label>
                      <input
                        type="text"
                        value={bank.account_holder}
                        onChange={(e) => updateBankRow(idx, 'account_holder', e.target.value)}
                        placeholder="Nama Pemilik Rekening"
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-navy-600"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-[10px] font-bold uppercase text-slate-500">
                        Catatan
                      </label>
                      <div className="flex gap-1.5">
                        <input
                          type="text"
                          value={bank.notes ?? ''}
                          onChange={(e) => updateBankRow(idx, 'notes', e.target.value)}
                          placeholder="Opsional"
                          className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs outline-none focus:border-navy-600"
                        />
                        <button
                          type="button"
                          onClick={() => removeBankRow(idx)}
                          className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50"
                          title="Hapus rekening"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {settingsSavedMsg ? (
                <p className="rounded-xl bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">
                  {settingsSavedMsg}
                </p>
              ) : null}

              <Button
                variant="primary"
                size="sm"
                leftIcon={<Save className="h-4 w-4" />}
                isLoading={saveSettingsMutation.isPending}
                onClick={() => saveSettingsMutation.mutate()}
              >
                Simpan Pengaturan Keluarga
              </Button>
            </>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {bankAccounts.length === 0 ? (
                <p className="text-sm text-slate-500">Belum ada rekening tujuan yang terdaftar.</p>
              ) : (
                bankAccounts.map((bank, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                    <p className="text-xs font-bold text-navy-800">{bank.bank_name}</p>
                    <p className="mt-0.5 font-mono text-base font-extrabold text-navy-950">
                      {bank.account_number}
                    </p>
                    <p className="text-xs text-slate-600">a.n. {bank.account_holder}</p>
                    {bank.notes ? <p className="mt-1 text-[11px] text-slate-500">{bank.notes}</p> : null}
                  </div>
                ))
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Daftar Pengurus Aktif */}
      <Card>
        <CardHeader>
          <h3 className="text-sm font-bold text-navy-950">Daftar Pengurus (Admin &amp; Bendahara)</h3>
          {isAdmin ? (
            <Link to="/users">
              <Button size="sm" variant="primary" leftIcon={<UserCog className="h-3.5 w-3.5" />}>
                Kelola Akun &amp; Password
              </Button>
            </Link>
          ) : null}
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          {staffProfiles.map((staff) => (
            <div
              key={staff.id}
              className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-3"
            >
              <div>
                <p className="text-sm font-bold text-navy-950">{staff.full_name}</p>
                <p className="text-xs text-slate-500">@{staff.username}</p>
              </div>
              <Badge variant={staff.role === 'ADMIN' ? 'navy' : 'emerald'}>{staff.role}</Badge>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Database & Backup (Khusus Admin) */}
      {isAdmin ? (
        <Card className="border-slate-200">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Database className="h-5 w-5 text-navy-700" />
              <div>
                <h3 className="text-sm font-bold text-navy-950">Database &amp; Backup</h3>
                <p className="text-xs text-slate-500">
                  Unduh salinan data lengkap kapan saja, atau bersihkan data testing sebelum mulai
                  Putaran 2027 asli.
                </p>
              </div>
            </div>
            <Badge variant="navy">Khusus Admin</Badge>
          </CardHeader>
          <CardContent className="space-y-4">
            {dbFeedback ? (
              <div
                className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                  dbFeedback.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-700'
                }`}
              >
                {dbFeedback.text}
              </div>
            ) : null}

            <div className="flex flex-col justify-between gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/40 p-4 sm:flex-row sm:items-center">
              <div>
                <p className="text-sm font-bold text-navy-950">Backup Seluruh Data (JSON)</p>
                <p className="text-xs text-slate-600">
                  Menyimpan seluruh daftar anggota, tagihan, pembayaran, tabungan, undian, dan
                  catatan kas ke file di perangkat Anda.
                </p>
              </div>
              <Button
                variant="emerald"
                size="md"
                leftIcon={<Download className="h-4 w-4" />}
                isLoading={isBackingUp}
                onClick={() => void handleBackupDownload()}
              >
                Download Backup
              </Button>
            </div>

            <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-4">
              <div className="flex items-center gap-2 text-rose-700">
                <AlertTriangle className="h-4 w-4" />
                <p className="text-sm font-bold">Zona Hapus / Reset Data Testing</p>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Gunakan ini hanya untuk membersihkan data percobaan sebelum mulai arisan asli. Akun
                login Admin, Bendahara, dan Kode Keluarga <strong>tidak akan terhapus</strong>.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<Trash2 className="h-3.5 w-3.5 text-rose-600" />}
                  onClick={() => {
                    setResetModalMode('TRANSACTIONS_ONLY');
                    setResetPhrase('');
                    setDbFeedback(null);
                  }}
                >
                  Hapus Transaksi &amp; Jadwal Saja
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  leftIcon={<Trash2 className="h-3.5 w-3.5" />}
                  onClick={() => {
                    setResetModalMode('FULL_RESET');
                    setResetPhrase('');
                    setDbFeedback(null);
                  }}
                >
                  Reset Total (Termasuk Anggota Dummy)
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* Modal Konfirmasi Reset Database */}
      {resetModalMode ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/60 p-4 backdrop-blur-sm">
          <Card className="w-full max-w-md border-rose-200 shadow-2xl">
            <CardHeader>
              <div className="flex items-center gap-2 text-rose-700">
                <AlertTriangle className="h-5 w-5" />
                <h3 className="text-base font-bold">
                  {resetModalMode === 'FULL_RESET'
                    ? 'Konfirmasi Reset Total Database'
                    : 'Konfirmasi Hapus Transaksi & Jadwal'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setResetModalMode(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-slate-600">
                {resetModalMode === 'FULL_RESET'
                  ? 'Semua transaksi, jadwal, undian, tabungan, DAN daftar anggota akan dihapus bersih. Program akan direset ke Januari 2027. Pastikan sudah Download Backup terlebih dahulu!'
                  : 'Semua pembayaran, jadwal tagihan, undian, tabungan, dan kas konsumsi akan dihapus. Daftar nama anggota tetap disimpan.'}
              </p>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Ketik kata <span className="text-rose-600">HAPUS</span> untuk melanjutkan:
                </label>
                <input
                  type="text"
                  value={resetPhrase}
                  onChange={(e) => setResetPhrase(e.target.value)}
                  placeholder="Ketik HAPUS"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm font-bold uppercase outline-none focus:border-rose-500"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setResetModalMode(null)}>
                  Batal
                </Button>
                <Button
                  variant="danger"
                  disabled={resetPhrase.trim().toUpperCase() !== 'HAPUS'}
                  isLoading={resetDbMutation.isPending}
                  onClick={() => resetDbMutation.mutate()}
                >
                  Ya, Hapus Data
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
