import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Pencil,
  Plus,
  ShieldCheck,
  UserCheck,
  UserCog,
  UserX,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Badge, Button, Card, CardContent, CardHeader } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import type { AppRole, Profile } from '@/types/database';
import {
  adminCreateUserRpc,
  adminResetUserPasswordRpc,
  adminUpdateUserRpc,
  fetchAllProfiles,
} from './usersApi';

export function UsersPage() {
  const { profile: currentProfile } = useAuth();
  const queryClient = useQueryClient();

  const { data: users = [], isLoading } = useQuery({
    queryKey: ['all_profiles'],
    queryFn: fetchAllProfiles,
  });

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<Profile | null>(null);
  const [resetTarget, setResetTarget] = useState<Profile | null>(null);
  const [toggleConfirmUser, setToggleConfirmUser] = useState<Profile | null>(null);

  // Create form
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newRole, setNewRole] = useState<AppRole>('BENDAHARA');
  const [newPhone, setNewPhone] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Edit form
  const [editFullName, setEditFullName] = useState('');
  const [editRole, setEditRole] = useState<AppRole>('BENDAHARA');
  const [editPhone, setEditPhone] = useState('');
  const [editIsActive, setEditIsActive] = useState(true);

  // Reset password form
  const [resetPasswordVal, setResetPasswordVal] = useState('');

  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const createMutation = useMutation({
    mutationFn: () =>
      adminCreateUserRpc({
        username: newUsername,
        fullName: newFullName,
        role: newRole,
        password: newPassword,
        phone: newPhone,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['all_profiles'] });
      void queryClient.invalidateQueries({ queryKey: ['staff_profiles'] });
      setIsCreateOpen(false);
      setNewUsername('');
      setNewFullName('');
      setNewPhone('');
      setNewPassword('');
      setFeedback({ type: 'ok', text: 'Akun pengguna baru berhasil dibuat dan langsung aktif.' });
    },
    onError: (err) => {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat akun pengguna.',
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: () => {
      if (!editTarget) throw new Error('Akun tidak ditemukan.');
      return adminUpdateUserRpc({
        userId: editTarget.id,
        fullName: editFullName,
        role: editRole,
        isActive: editIsActive,
        phone: editPhone,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['all_profiles'] });
      void queryClient.invalidateQueries({ queryKey: ['staff_profiles'] });
      setEditTarget(null);
      setFeedback({ type: 'ok', text: 'Data akun pengguna berhasil diperbarui.' });
    },
    onError: (err) => {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memperbarui akun.',
      });
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: (u: Profile) =>
      adminUpdateUserRpc({
        userId: u.id,
        fullName: u.full_name,
        role: u.role,
        isActive: !u.is_active,
        phone: u.phone ?? undefined,
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['all_profiles'] });
      setFeedback({ type: 'ok', text: 'Status aktif akun berhasil diubah.' });
    },
    onError: (err) => {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mengubah status akun.',
      });
    },
  });

  const resetPwMutation = useMutation({
    mutationFn: () => {
      if (!resetTarget) throw new Error('Akun tidak ditemukan.');
      return adminResetUserPasswordRpc({
        userId: resetTarget.id,
        newPassword: resetPasswordVal,
      });
    },
    onSuccess: () => {
      const label =
        resetTarget?.role === 'MEMBER'
          ? 'Kode Keluarga (akses anggota) berhasil diperbarui!'
          : `Password untuk @${resetTarget?.username} berhasil direset!`;
      setResetTarget(null);
      setResetPasswordVal('');
      setFeedback({ type: 'ok', text: label });
    },
    onError: (err) => {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal mereset password.',
      });
    },
  });

  function openEditModal(u: Profile) {
    setEditTarget(u);
    setEditFullName(u.full_name);
    setEditRole(u.role);
    setEditPhone(u.phone ?? '');
    setEditIsActive(u.is_active);
  }

  function handleCreateSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    createMutation.mutate();
  }

  function handleEditSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    updateMutation.mutate();
  }

  function handleResetSubmit(e: FormEvent) {
    e.preventDefault();
    setFeedback(null);
    resetPwMutation.mutate();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-navy-950">
            Kelola Akun (User &amp; Akses)
          </h2>
          <p className="text-sm text-slate-500">
            Tambah akun Bendahara/Admin baru, ubah role, nonaktifkan akses, atau reset password &amp;
            Kode Keluarga langsung dari sini.
          </p>
        </div>

        <Button
          variant="primary"
          leftIcon={<Plus className="h-4 w-4" />}
          onClick={() => {
            setFeedback(null);
            setIsCreateOpen(true);
          }}
        >
          Tambah Akun Pengurus
        </Button>
      </div>

      {feedback ? (
        <div
          className={`flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-rose-200 bg-rose-50 text-rose-700'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <UserCog className="h-5 w-5 text-navy-700" />
            <h3 className="text-sm font-bold text-navy-950">
              Daftar Akun Login ({users.length} Akun)
            </h3>
          </div>
          <Badge variant="navy">Khusus Admin</Badge>
        </CardHeader>

        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-sm text-slate-500">Memuat daftar akun...</div>
          ) : (
            <div className="divide-y divide-slate-100">
              {users.map((u) => {
                const isSelf = u.id === currentProfile?.id;
                const isSharedMember = u.role === 'MEMBER';

                return (
                  <div
                    key={u.id}
                    className="flex flex-col justify-between gap-3 px-5 py-4 sm:flex-row sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-navy-950">{u.full_name}</p>
                        <Badge
                          variant={
                            u.role === 'ADMIN'
                              ? 'navy'
                              : u.role === 'BENDAHARA'
                                ? 'emerald'
                                : 'neutral'
                          }
                        >
                          {u.role}
                        </Badge>
                        <Badge variant={u.is_active ? 'emerald' : 'rose'}>
                          {u.is_active ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                        {isSelf ? <Badge variant="amber">Akun Anda</Badge> : null}
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        Username: <span className="font-mono font-semibold">@{u.username}</span>
                        {u.phone ? ` · WA: ${u.phone}` : ''}
                        {isSharedMember
                          ? ' · Dipakai bersama oleh seluruh anggota (Read-Only)'
                          : ''}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<KeyRound className="h-3.5 w-3.5" />}
                        onClick={() => {
                          setResetTarget(u);
                          setResetPasswordVal('');
                          setFeedback(null);
                        }}
                      >
                        {isSharedMember ? 'Ubah Kode Keluarga' : 'Reset Password'}
                      </Button>

                      <Button
                        size="sm"
                        variant="secondary"
                        leftIcon={<Pencil className="h-3.5 w-3.5" />}
                        onClick={() => openEditModal(u)}
                      >
                        Edit
                      </Button>

                      {!isSelf ? (
                        <Button
                          size="sm"
                          variant="ghost"
                          title={u.is_active ? 'Nonaktifkan akun' : 'Aktifkan akun'}
                          onClick={() => setToggleConfirmUser(u)}
                        >
                          {u.is_active ? (
                            <UserX className="h-4 w-4 text-rose-500" />
                          ) : (
                            <UserCheck className="h-4 w-4 text-emerald-600" />
                          )}
                        </Button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal Tambah Akun Pengurus */}
      {isCreateOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-sm">
          <Card className="w-full max-w-md shadow-2xl">
            <CardHeader>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-navy-700" />
                <h3 className="text-base font-bold text-navy-950">Tambah Akun Pengurus Baru</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateSubmit} className="space-y-3.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Username (tanpa spasi) *
                  </label>
                  <input
                    type="text"
                    value={newUsername}
                    onChange={(e) => setNewUsername(e.target.value)}
                    placeholder="Contoh: bendahara3 atau wakil"
                    required
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-navy-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    value={newFullName}
                    onChange={(e) => setNewFullName(e.target.value)}
                    placeholder="Contoh: Bendahara 3 (Ibu Rina)"
                    required
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-navy-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Role *</label>
                  <select
                    value={newRole}
                    onChange={(e) => setNewRole(e.target.value as AppRole)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold outline-none"
                  >
                    <option value="BENDAHARA">BENDAHARA (Verifikasi Bayar, Pencairan, Kas)</option>
                    <option value="ADMIN">ADMIN (Kontrol Penuh)</option>
                    <option value="MEMBER">MEMBER (Read-Only)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    No. WhatsApp (Opsional)
                  </label>
                  <input
                    type="tel"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value)}
                    placeholder="08xxxxxxxxxx"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-navy-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Password Awal (Minimal 6 karakter) *
                  </label>
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    minLength={6}
                    required
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-navy-600"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="secondary" onClick={() => setIsCreateOpen(false)}>
                    Batal
                  </Button>
                  <Button type="submit" variant="primary" isLoading={createMutation.isPending}>
                    Buat Akun
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Modal Edit Akun */}
      {editTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-sm">
          <Card className="w-full max-w-md shadow-2xl">
            <CardHeader>
              <h3 className="text-base font-bold text-navy-950">
                Edit Akun — @{editTarget.username}
              </h3>
              <button
                type="button"
                onClick={() => setEditTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleEditSubmit} className="space-y-3.5">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    required
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-navy-600"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Role</label>
                  <select
                    value={editRole}
                    disabled={editTarget.id === currentProfile?.id}
                    onChange={(e) => setEditRole(e.target.value as AppRole)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold outline-none disabled:opacity-60"
                  >
                    <option value="ADMIN">ADMIN</option>
                    <option value="BENDAHARA">BENDAHARA</option>
                    <option value="MEMBER">MEMBER</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    No. WhatsApp
                  </label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-navy-600"
                  />
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                  <input
                    type="checkbox"
                    checked={editIsActive}
                    disabled={editTarget.id === currentProfile?.id}
                    onChange={(e) => setEditIsActive(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-navy-900"
                  />
                  Akun Aktif (boleh login)
                </label>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="secondary" onClick={() => setEditTarget(null)}>
                    Batal
                  </Button>
                  <Button type="submit" variant="primary" isLoading={updateMutation.isPending}>
                    Simpan Perubahan
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Modal Reset Password / Ubah Kode Keluarga */}
      {resetTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-sm">
          <Card className="w-full max-w-md shadow-2xl">
            <CardHeader>
              <h3 className="text-base font-bold text-navy-950">
                {resetTarget.role === 'MEMBER'
                  ? 'Ubah Kode Keluarga (Akses Anggota)'
                  : `Reset Password — @${resetTarget.username}`}
              </h3>
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleResetSubmit} className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    {resetTarget.role === 'MEMBER'
                      ? 'Kode Keluarga Baru (Min. 6 karakter)'
                      : 'Password Baru (Min. 6 karakter)'}
                  </label>
                  <input
                    type="text"
                    value={resetPasswordVal}
                    onChange={(e) => setResetPasswordVal(e.target.value)}
                    placeholder={
                      resetTarget.role === 'MEMBER' ? 'Contoh: JTW16FAMILY2027' : 'Ketik password baru'
                    }
                    minLength={6}
                    required
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm font-semibold outline-none focus:border-navy-600"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="secondary" onClick={() => setResetTarget(null)}>
                    Batal
                  </Button>
                  <Button type="submit" variant="primary" isLoading={resetPwMutation.isPending}>
                    Simpan
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}
      <ConfirmDialog
        open={Boolean(toggleConfirmUser)}
        title={
          toggleConfirmUser?.is_active ? 'Yakin Nonaktifkan Akun Ini?' : 'Aktifkan Kembali Akun?'
        }
        description={
          toggleConfirmUser?.is_active
            ? `Akun @${toggleConfirmUser.username} (${toggleConfirmUser.full_name}) tidak akan bisa login lagi sampai diaktifkan kembali.`
            : `Akun @${toggleConfirmUser?.username} (${toggleConfirmUser?.full_name}) akan diaktifkan kembali dan dapat login.`
        }
        confirmLabel={toggleConfirmUser?.is_active ? 'Ya, Nonaktifkan' : 'Ya, Aktifkan'}
        variant={toggleConfirmUser?.is_active ? 'danger' : 'primary'}
        isLoading={toggleActiveMutation.isPending}
        onCancel={() => setToggleConfirmUser(null)}
        onConfirm={() => {
          if (toggleConfirmUser) {
            toggleActiveMutation.mutate(toggleConfirmUser, {
              onSettled: () => setToggleConfirmUser(null),
            });
          }
        }}
      />
    </div>
  );
}
