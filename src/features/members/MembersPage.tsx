import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Phone, Plus, Search, UserCheck, UserX, Users, X } from 'lucide-react';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Badge, Button, Card, CardContent, CardHeader, EmptyState } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import type { Member } from '@/types/database';
import { createMember, fetchMembers, updateMember } from './membersApi';

export function MembersPage() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [showInactive, setShowInactive] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [toggleConfirmMember, setToggleConfirmMember] = useState<Member | null>(null);

  const [fullName, setFullName] = useState('');
  const [nickname, setNickname] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const { data: members = [], isLoading, error } = useQuery({
    queryKey: ['members'],
    queryFn: fetchMembers,
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!fullName.trim()) throw new Error('Nama lengkap wajib diisi.');
      if (editingMember) {
        return updateMember(editingMember.id, {
          full_name: fullName,
          nickname,
          phone,
          notes,
        });
      }
      return createMember({ full_name: fullName, nickname, phone, notes });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['members'] });
      closeModal();
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan data anggota.');
    },
  });

  const toggleActiveMutation = useMutation({
    mutationFn: ({ id, nextActive }: { id: string; nextActive: boolean }) =>
      updateMember(id, { is_active: nextActive }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['members'] });
    },
  });

  function openCreateModal() {
    setEditingMember(null);
    setFullName('');
    setNickname('');
    setPhone('');
    setNotes('');
    setFormError(null);
    setIsModalOpen(true);
  }

  function openEditModal(member: Member) {
    setEditingMember(member);
    setFullName(member.full_name);
    setNickname(member.nickname ?? '');
    setPhone(member.phone ?? '');
    setNotes(member.notes ?? '');
    setFormError(null);
    setIsModalOpen(true);
  }

  function closeModal() {
    setIsModalOpen(false);
    setEditingMember(null);
    setFormError(null);
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setFormError(null);
    saveMutation.mutate();
  }

  const filtered = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return members.filter((m) => {
      if (!showInactive && !m.is_active) return false;
      if (!keyword) return true;
      return (
        m.full_name.toLowerCase().includes(keyword) ||
        (m.nickname?.toLowerCase().includes(keyword) ?? false) ||
        (m.phone?.toLowerCase().includes(keyword) ?? false)
      );
    });
  }, [members, search, showInactive]);

  const activeCount = useMemo(() => members.filter((m) => m.is_active).length, [members]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-navy-950">
            Anggota Keluarga JTW 16
          </h2>
          <p className="text-sm text-slate-500">
            Master data anggota keluarga ({activeCount} aktif). Anggota dapat didaftarkan ke 1 atau
            lebih slot di Pengaturan Program.
          </p>
        </div>

        {isAdmin ? (
          <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />} onClick={openCreateModal}>
            Tambah Anggota
          </Button>
        ) : null}
      </div>

      <Card>
        <CardHeader className="flex-col items-stretch gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama, panggilan, atau nomor WA..."
              className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3.5 text-sm outline-none transition focus:border-navy-600 focus:ring-2 focus:ring-navy-100"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600">
            <input
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-navy-900 focus:ring-navy-500"
            />
            Tampilkan nonaktif
          </label>
        </CardHeader>

        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-sm text-slate-500">Memuat daftar anggota...</div>
          ) : error ? (
            <div className="p-6 text-sm text-rose-600">
              Gagal memuat data: {error instanceof Error ? error.message : 'Terjadi kesalahan.'}
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Users className="h-6 w-6" />}
                title="Belum ada anggota"
                description={
                  search
                    ? 'Tidak ada anggota yang cocok dengan pencarian Anda.'
                    : 'Tambahkan anggota keluarga JTW 16 Family terlebih dahulu sebelum mendaftarkannya ke Putaran 2027.'
                }
                action={
                  isAdmin && !search ? (
                    <Button variant="primary" leftIcon={<Plus className="h-4 w-4" />} onClick={openCreateModal}>
                      Tambah Anggota Pertama
                    </Button>
                  ) : undefined
                }
              />
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-xs uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3 font-semibold">#</th>
                      <th className="px-5 py-3 font-semibold">Nama Lengkap</th>
                      <th className="px-5 py-3 font-semibold">No. HP / WA</th>
                      <th className="px-5 py-3 font-semibold">Catatan</th>
                      <th className="px-5 py-3 font-semibold">Status</th>
                      {isAdmin ? <th className="px-5 py-3 text-right font-semibold">Aksi</th> : null}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((member, index) => (
                      <tr key={member.id} className="hover:bg-slate-50/60">
                        <td className="px-5 py-3.5 text-xs font-semibold text-slate-400">
                          {index + 1}
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-bold text-navy-950">{member.full_name}</p>
                          {member.nickname ? (
                            <p className="text-xs text-slate-500">Panggilan: {member.nickname}</p>
                          ) : null}
                        </td>
                        <td className="px-5 py-3.5 text-slate-600">{member.phone || '—'}</td>
                        <td className="px-5 py-3.5 text-xs text-slate-500">{member.notes || '—'}</td>
                        <td className="px-5 py-3.5">
                          <Badge variant={member.is_active ? 'emerald' : 'neutral'}>
                            {member.is_active ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </td>
                        {isAdmin ? (
                          <td className="px-5 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <Button
                                size="sm"
                                variant="secondary"
                                leftIcon={<Pencil className="h-3.5 w-3.5" />}
                                onClick={() => openEditModal(member)}
                              >
                                Edit
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setToggleConfirmMember(member)}
                                title={member.is_active ? 'Nonaktifkan anggota' : 'Aktifkan anggota'}
                              >
                                {member.is_active ? (
                                  <UserX className="h-4 w-4 text-rose-500" />
                                ) : (
                                  <UserCheck className="h-4 w-4 text-emerald-600" />
                                )}
                              </Button>
                            </div>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards */}
              <div className="divide-y divide-slate-100 md:hidden">
                {filtered.map((member) => (
                  <div key={member.id} className="space-y-2 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-bold text-navy-950">{member.full_name}</p>
                        {member.nickname ? (
                          <p className="text-xs text-slate-500">Panggilan: {member.nickname}</p>
                        ) : null}
                      </div>
                      <Badge variant={member.is_active ? 'emerald' : 'neutral'}>
                        {member.is_active ? 'Aktif' : 'Nonaktif'}
                      </Badge>
                    </div>
                    {member.phone ? (
                      <p className="flex items-center gap-1.5 text-xs text-slate-600">
                        <Phone className="h-3.5 w-3.5 text-slate-400" />
                        {member.phone}
                      </p>
                    ) : null}
                    {member.notes ? <p className="text-xs text-slate-500">{member.notes}</p> : null}
                    {isAdmin ? (
                      <div className="flex gap-2 pt-1">
                        <Button
                          size="sm"
                          variant="secondary"
                          leftIcon={<Pencil className="h-3.5 w-3.5" />}
                          onClick={() => openEditModal(member)}
                        >
                          Edit
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setToggleConfirmMember(member)}
                        >
                          {member.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                        </Button>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Modal Tambah / Edit Anggota */}
      {isModalOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-sm">
          <Card className="w-full max-w-md shadow-2xl">
            <CardHeader>
              <h3 className="text-base font-bold text-navy-950">
                {editingMember ? 'Edit Data Anggota' : 'Tambah Anggota Keluarga'}
              </h3>
              <button
                type="button"
                onClick={closeModal}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Contoh: Ibu Siti Rahayu"
                    required
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-navy-600 focus:ring-2 focus:ring-navy-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nama Panggilan (Opsional)
                  </label>
                  <input
                    type="text"
                    value={nickname}
                    onChange={(e) => setNickname(e.target.value)}
                    placeholder="Contoh: Tante Siti"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-navy-600 focus:ring-2 focus:ring-navy-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    No. WhatsApp (Opsional)
                  </label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="08xxxxxxxxxx"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none focus:border-navy-600 focus:ring-2 focus:ring-navy-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Catatan (Opsional)
                  </label>
                  <textarea
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Misal: ikut 2 nomor / pembayaran dibantu anak"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-navy-600 focus:ring-2 focus:ring-navy-100"
                  />
                </div>

                {formError ? (
                  <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                    {formError}
                  </p>
                ) : null}

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="secondary" onClick={closeModal}>
                    Batal
                  </Button>
                  <Button type="submit" variant="primary" isLoading={saveMutation.isPending}>
                    Simpan
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}
      <ConfirmDialog
        open={Boolean(toggleConfirmMember)}
        title={
          toggleConfirmMember?.is_active
            ? 'Yakin Nonaktifkan Anggota Ini?'
            : 'Aktifkan Kembali Anggota?'
        }
        description={
          toggleConfirmMember?.is_active
            ? `Anggota "${toggleConfirmMember.full_name}" akan ditandai nonaktif. Histori transaksi lama tetap tersimpan aman.`
            : `Anggota "${toggleConfirmMember?.full_name}" akan diaktifkan kembali.`
        }
        confirmLabel={toggleConfirmMember?.is_active ? 'Ya, Nonaktifkan' : 'Ya, Aktifkan'}
        variant={toggleConfirmMember?.is_active ? 'danger' : 'primary'}
        isLoading={toggleActiveMutation.isPending}
        onCancel={() => setToggleConfirmMember(null)}
        onConfirm={() => {
          if (toggleConfirmMember) {
            toggleActiveMutation.mutate(
              { id: toggleConfirmMember.id, nextActive: !toggleConfirmMember.is_active },
              { onSettled: () => setToggleConfirmMember(null) },
            );
          }
        }}
      />
    </div>
  );
}
