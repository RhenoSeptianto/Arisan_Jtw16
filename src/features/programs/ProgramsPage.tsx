import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Plus,
  Save,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import { Badge, Button, Card, CardContent, CardHeader, IntegerInput, MoneyDisplay, MoneyInput } from '@/components/ui';
import { fetchMembers } from '@/features/members/membersApi';
import { simulateArisanProgram } from '@/lib/arisanMath';
import { formatIDR } from '@/lib/formatters';
import type { PayoutMethod, ProgramStatus } from '@/types/database';
import {
  addProgramMemberSlot,
  createProgramWithSettings,
  fetchProgramMembers,
  fetchPrograms,
  generateProgramSchedulesRpc,
  removeProgramMemberSlot,
  updateProgramAndSettings,
} from './programsApi';

export function ProgramsPage() {
  const queryClient = useQueryClient();

  const { data: programs = [], isLoading } = useQuery({
    queryKey: ['programs'],
    queryFn: fetchPrograms,
  });

  const { data: allMembers = [] } = useQuery({
    queryKey: ['members'],
    queryFn: fetchMembers,
  });

  const [selectedProgramId, setSelectedProgramId] = useState<string | null>(null);
  const [isCreatingNew, setIsCreatingNew] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Form state
  const [name, setName] = useState('Arisan JTW 16 Family — Putaran 2027');
  const [startDate, setStartDate] = useState('2027-01-01');
  const [tripTargetMonth, setTripTargetMonth] = useState('2027-10-01');
  const [status, setStatus] = useState<ProgramStatus>('DRAFT');
  const [arisanAmount, setArisanAmount] = useState(100_000);
  const [savingsAmount, setSavingsAmount] = useState(50_000);
  const [consumptionAmount, setConsumptionAmount] = useState(10_000);
  const [winnersPerPeriod, setWinnersPerPeriod] = useState(2);
  const [totalPeriods, setTotalPeriods] = useState(12);
  const [payoutMethod, setPayoutMethod] = useState<PayoutMethod>('SPLIT_POT');
  const [fixedPayoutAmount, setFixedPayoutAmount] = useState(1_200_000);
  const [winnerSavingsDeduction, setWinnerSavingsDeduction] = useState(500_000);
  const [allowRepeatWinner, setAllowRepeatWinner] = useState(false);
  const [requireAllPaidForDraw, setRequireAllPaidForDraw] = useState(true);
  const [dueDay, setDueDay] = useState(28);
  const [savingsGoalLabel, setSavingsGoalLabel] = useState('Dana Jalan-Jalan Oktober 2027');
  const [simulatedMemberCount, setSimulatedMemberCount] = useState(24);

  const [selectedMemberToAdd, setSelectedMemberToAdd] = useState('');
  const [slotToRemove, setSlotToRemove] = useState<{ id: string; label: string } | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!selectedProgramId && programs.length > 0 && !isCreatingNew) {
      setSelectedProgramId(programs[0].id);
    }
  }, [programs, selectedProgramId, isCreatingNew]);

  const activeProgram = useMemo(
    () => programs.find((p) => p.id === selectedProgramId) ?? null,
    [programs, selectedProgramId],
  );

  const { data: programMembers = [] } = useQuery({
    queryKey: ['program_members', selectedProgramId],
    queryFn: () => fetchProgramMembers(selectedProgramId!),
    enabled: Boolean(selectedProgramId) && !isCreatingNew,
  });

  useEffect(() => {
    if (activeProgram && !isCreatingNew) {
      const s = activeProgram.program_settings;
      setName(activeProgram.name);
      setStartDate(activeProgram.start_date);
      setTripTargetMonth(activeProgram.trip_target_month ?? '');
      setStatus(activeProgram.status);
      if (s) {
        setArisanAmount(s.arisan_amount);
        setSavingsAmount(s.savings_amount);
        setConsumptionAmount(s.consumption_amount);
        setWinnersPerPeriod(s.winners_per_period);
        setTotalPeriods(s.total_periods);
        setPayoutMethod(s.payout_method);
        setFixedPayoutAmount(s.fixed_payout_amount ?? 1_200_000);
        setWinnerSavingsDeduction(s.winner_savings_deduction);
        setAllowRepeatWinner(s.allow_repeat_winner);
        setRequireAllPaidForDraw(s.require_all_paid_for_draw);
        setDueDay(s.due_day);
        setSavingsGoalLabel(s.savings_goal_label);
      }
    }
  }, [activeProgram, isCreatingNew]);

  const effectiveMemberCount =
    !isCreatingNew && programMembers.length > 0 ? programMembers.length : simulatedMemberCount;

  const simulation = useMemo(
    () =>
      simulateArisanProgram({
        memberCount: effectiveMemberCount,
        arisanAmount,
        savingsAmount,
        consumptionAmount,
        winnersPerPeriod,
        totalPeriods,
        payoutMethod,
        fixedPayoutAmount: payoutMethod === 'FIXED_PAYOUT' ? fixedPayoutAmount : null,
        winnerSavingsDeduction,
        allowRepeatWinner,
        tripTargetPeriod: 10,
      }),
    [
      effectiveMemberCount,
      arisanAmount,
      savingsAmount,
      consumptionAmount,
      winnersPerPeriod,
      totalPeriods,
      payoutMethod,
      fixedPayoutAmount,
      winnerSavingsDeduction,
      allowRepeatWinner,
    ],
  );

  function applyPresetJtw16() {
    setArisanAmount(100_000);
    setSavingsAmount(50_000);
    setConsumptionAmount(10_000);
    setWinnersPerPeriod(2);
    setTotalPeriods(12);
    setPayoutMethod('SPLIT_POT');
    setWinnerSavingsDeduction(500_000);
    setRequireAllPaidForDraw(true);
    setSimulatedMemberCount(24);
  }

  function applyPresetSingleWinner() {
    const count = Math.max(1, effectiveMemberCount);
    setWinnersPerPeriod(1);
    setPayoutMethod('FULL_POT');
    setTotalPeriods(count);
  }

  const saveProgramMutation = useMutation({
    mutationFn: async () => {
      if (!simulation.isValid) {
        throw new Error(simulation.errors[0] || 'Pengaturan arisan belum valid.');
      }
      const settingsPayload = {
        arisan_amount: arisanAmount,
        savings_amount: savingsAmount,
        consumption_amount: consumptionAmount,
        total_periods: totalPeriods,
        winners_per_period: winnersPerPeriod,
        payout_method: payoutMethod,
        fixed_payout_amount: payoutMethod === 'FIXED_PAYOUT' ? fixedPayoutAmount : null,
        winner_savings_deduction: winnerSavingsDeduction,
        allow_repeat_winner: allowRepeatWinner,
        require_all_paid_for_draw: requireAllPaidForDraw,
        due_day: dueDay,
        savings_goal_label: savingsGoalLabel.trim() || 'Dana Jalan-Jalan',
      };

      if (isCreatingNew || !selectedProgramId) {
        const created = await createProgramWithSettings({
          name,
          type: 'ARISAN_TABUNGAN',
          start_date: startDate,
          trip_target_month: tripTargetMonth || null,
          settings: settingsPayload,
        });
        setIsCreatingNew(false);
        setSelectedProgramId(created.id);
      } else {
        await updateProgramAndSettings(
          selectedProgramId,
          {
            name,
            status,
            start_date: startDate,
            trip_target_month: tripTargetMonth || null,
          },
          settingsPayload,
        );
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['programs'] });
      setFeedback({ type: 'ok', text: 'Pengaturan arisan berhasil disimpan!' });
    },
    onError: (err) => {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.',
      });
    },
  });

  const addSlotMutation = useMutation({
    mutationFn: async (memberId: string) => {
      if (!selectedProgramId) throw new Error('Pilih putaran terlebih dahulu.');
      const member = allMembers.find((m) => m.id === memberId);
      if (!member) throw new Error('Anggota tidak ditemukan.');

      const existingCountForMember = programMembers.filter((pm) => pm.member_id === memberId).length;
      const nextSlotNumber =
        programMembers.reduce((max, pm) => Math.max(max, pm.slot_number), 0) + 1;
      const slotLabel =
        existingCountForMember > 0
          ? `${member.full_name} (Slot ${existingCountForMember + 1})`
          : member.full_name;

      return addProgramMemberSlot({
        program_id: selectedProgramId,
        member_id: memberId,
        slot_number: nextSlotNumber,
        slot_label: slotLabel,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['program_members', selectedProgramId] });
      setSelectedMemberToAdd('');
      setFeedback({ type: 'ok', text: 'Anggota berhasil dimasukkan ke putaran ini.' });
    },
    onError: (err) => {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal menambah peserta.' });
    },
  });

  const enrollAllMutation = useMutation({
    mutationFn: async () => {
      if (!selectedProgramId) throw new Error('Pilih putaran terlebih dahulu.');
      const existingMemberIds = new Set(programMembers.map((pm) => pm.member_id));
      const toEnroll = allMembers.filter((m) => m.is_active && !existingMemberIds.has(m.id));
      let slotNum = programMembers.reduce((max, pm) => Math.max(max, pm.slot_number), 0);

      for (const m of toEnroll) {
        slotNum += 1;
        await addProgramMemberSlot({
          program_id: selectedProgramId,
          member_id: m.id,
          slot_number: slotNum,
          slot_label: m.full_name,
        });
      }
      return toEnroll.length;
    },
    onSuccess: (count) => {
      void queryClient.invalidateQueries({ queryKey: ['program_members', selectedProgramId] });
      setFeedback({
        type: 'ok',
        text:
          count > 0
            ? `${count} anggota berhasil didaftarkan sekaligus!`
            : 'Semua anggota aktif sudah masuk ke putaran ini.',
      });
    },
  });

  const removeSlotMutation = useMutation({
    mutationFn: removeProgramMemberSlot,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['program_members', selectedProgramId] });
    },
    onError: (err) => {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Tidak bisa dihapus karena sudah ada catatan transaksi.',
      });
    },
  });

  const generateSchedulesMutation = useMutation({
    mutationFn: async () => {
      if (!selectedProgramId) throw new Error('Pilih putaran terlebih dahulu.');
      const res = await generateProgramSchedulesRpc(selectedProgramId);
      if (status === 'DRAFT') {
        await updateProgramAndSettings(selectedProgramId, { status: 'ACTIVE' }, {});
      }
      return res;
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['programs'] });
      void queryClient.invalidateQueries({ queryKey: ['draw_periods', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['schedules', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['all_schedules', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['savings_reconciliation', selectedProgramId] });
      setFeedback({
        type: 'ok',
        text: `Berhasil! ${res.created_schedules} tagihan bulanan & ${res.created_savings_accounts} buku tabungan anggota siap digunakan.`,
      });
    },
    onError: (err) => {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat jadwal tagihan.',
      });
    },
  });

  function handleSave(event: FormEvent) {
    event.preventDefault();
    setFeedback(null);
    saveProgramMutation.mutate();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-navy-950">Atur Arisan</h2>
          <p className="text-sm text-slate-500">
            Atur iuran, jumlah pemenang, dan peserta putaran dengan mudah. Hitungan otomatis tampil
            di samping.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {programs.length > 0 ? (
            <select
              value={isCreatingNew ? '__NEW__' : (selectedProgramId ?? '')}
              onChange={(e) => {
                setFeedback(null);
                if (e.target.value === '__NEW__') {
                  setIsCreatingNew(true);
                } else {
                  setIsCreatingNew(false);
                  setSelectedProgramId(e.target.value);
                }
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-navy-950 outline-none"
            >
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
              {isCreatingNew ? <option value="__NEW__">+ Putaran Baru</option> : null}
            </select>
          ) : null}

          <Button
            variant="secondary"
            leftIcon={<Plus className="h-4 w-4" />}
            onClick={() => {
              setIsCreatingNew(true);
              setName(`Arisan JTW 16 Family — Putaran ${new Date().getFullYear() + 1}`);
              setStatus('DRAFT');
              setFeedback(null);
            }}
          >
            Putaran Baru
          </Button>
        </div>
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

      {isLoading ? (
        <Card>
          <CardContent className="p-8 text-center text-sm text-slate-500">
            Memuat pengaturan arisan...
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Kolom Kiri: Form Ringkas */}
          <form onSubmit={handleSave} className="space-y-5 lg:col-span-7">
            <Card>
              <CardHeader>
                <h3 className="text-sm font-bold text-navy-950">Pengaturan Utama</h3>
                <div className="flex flex-wrap gap-1.5">
                  <Button type="button" size="sm" variant="secondary" onClick={applyPresetJtw16}>
                    Preset JTW 16 (2 Pemenang)
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={applyPresetSingleWinner}
                  >
                    Preset 1 Pemenang
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Nama Putaran
                    </label>
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-navy-600"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Mulai Bulan / Tanggal
                    </label>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      required
                      className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-navy-600"
                    />
                  </div>
                </div>

                {/* 3 Kotak Iuran */}
                <div className="rounded-2xl bg-slate-50 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="text-xs font-bold text-navy-950">
                      Iuran per Orang setiap Pertemuan
                    </span>
                    <Badge variant="navy">
                      Total: {formatIDR(arisanAmount + savingsAmount + consumptionAmount)}
                    </Badge>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        Arisan
                      </label>
                      <MoneyInput value={arisanAmount} onChange={setArisanAmount} />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        Tabungan
                      </label>
                      <MoneyInput value={savingsAmount} onChange={setSavingsAmount} />
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-slate-600">
                        Konsumsi
                      </label>
                      <MoneyInput value={consumptionAmount} onChange={setConsumptionAmount} />
                    </div>
                  </div>
                </div>

                {/* Skema Pemenang */}
                <div className="grid gap-4 sm:grid-cols-3">
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Pemenang / Pertemuan
                    </label>
                    <IntegerInput
                      value={winnersPerPeriod}
                      min={1}
                      max={20}
                      onChange={(next) => {
                        setWinnersPerPeriod(next);
                        if (next === 1 && payoutMethod === 'SPLIT_POT') {
                          setPayoutMethod('FULL_POT');
                        } else if (next > 1 && payoutMethod === 'FULL_POT') {
                          setPayoutMethod('SPLIT_POT');
                        }
                      }}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Jumlah Pertemuan
                    </label>
                    <IntegerInput value={totalPeriods} min={1} max={60} onChange={setTotalPeriods} />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Potong Tabungan Menang
                    </label>
                    <MoneyInput
                      value={winnerSavingsDeduction}
                      onChange={setWinnerSavingsDeduction}
                    />
                  </div>
                </div>

                {/* Toggle Pengaturan Lanjutan (Default Tertutup agar tidak teknis) */}
                <div className="border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowAdvanced((v) => !v)}
                    className="flex w-full items-center justify-between text-xs font-semibold text-slate-500 hover:text-navy-900"
                  >
                    <span>Pengaturan Lanjutan (Opsional)</span>
                    {showAdvanced ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>

                  {showAdvanced ? (
                    <div className="mt-4 grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Cara Pembagian Hadiah
                        </label>
                        <select
                          value={payoutMethod}
                          onChange={(e) => setPayoutMethod(e.target.value as PayoutMethod)}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                        >
                          <option value="SPLIT_POT">Dibagi Rata ke Semua Pemenang</option>
                          <option value="FULL_POT">1 Pemenang Dapat Penuh</option>
                          <option value="FIXED_PAYOUT">Nominal Tetap Manual</option>
                        </select>
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Tanggal Jatuh Tempo Tiap Bulan
                        </label>
                        <IntegerInput value={dueDay} min={1} max={31} onChange={setDueDay} />
                      </div>
                      {payoutMethod === 'FIXED_PAYOUT' ? (
                        <div className="sm:col-span-2">
                          <label className="mb-1 block text-xs font-semibold text-slate-700">
                            Nominal Hadiah Tetap per Pemenang
                          </label>
                          <MoneyInput value={fixedPayoutAmount} onChange={setFixedPayoutAmount} />
                        </div>
                      ) : null}
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Target Bulan Jalan-Jalan
                        </label>
                        <input
                          type="date"
                          value={tripTargetMonth}
                          onChange={(e) => setTripTargetMonth(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Nama Target Tabungan
                        </label>
                        <input
                          type="text"
                          value={savingsGoalLabel}
                          onChange={(e) => setSavingsGoalLabel(e.target.value)}
                          className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                        />
                      </div>
                      <div className="space-y-2 sm:col-span-2">
                        <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                          <input
                            type="checkbox"
                            checked={requireAllPaidForDraw}
                            onChange={(e) => setRequireAllPaidForDraw(e.target.checked)}
                            className="h-4 w-4 rounded border-slate-300 text-navy-900"
                          />
                          Wajib semua anggota lunas sebelum undian dibuka
                        </label>
                        <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-700">
                          <input
                            type="checkbox"
                            checked={allowRepeatWinner}
                            onChange={(e) => setAllowRepeatWinner(e.target.checked)}
                            className="h-4 w-4 rounded border-slate-300 text-navy-900"
                          />
                          Izinkan anggota yang sudah menang ikut diundi lagi
                        </label>
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="flex justify-end pt-2">
                  <Button
                    type="submit"
                    variant="primary"
                    size="lg"
                    leftIcon={<Save className="h-4 w-4" />}
                    disabled={!simulation.isValid}
                    isLoading={saveProgramMutation.isPending}
                  >
                    {isCreatingNew ? 'Buat Putaran Baru' : 'Simpan Pengaturan'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </form>

          {/* Kolom Kanan: Ringkasan Hitungan Otomatis */}
          <div className="lg:col-span-5">
            <Card className="border-navy-200 bg-gradient-to-b from-navy-950 to-navy-900 text-white">
              <CardHeader className="border-white/10">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-sm font-bold text-white">Ringkasan Hitungan Otomatis</h3>
                </div>
                <Badge variant={simulation.isValid ? 'emerald' : 'rose'}>
                  {simulation.isValid ? 'Sudah Pas' : 'Cek Angka'}
                </Badge>
              </CardHeader>
              <CardContent className="space-y-4 text-sm">
                {programMembers.length === 0 || isCreatingNew ? (
                  <div className="rounded-xl bg-white/10 p-3">
                    <label className="mb-1 block text-xs font-semibold text-slate-200">
                      Coba Simulasi Jumlah Orang
                    </label>
                    <IntegerInput
                      value={simulatedMemberCount}
                      min={1}
                      max={200}
                      onChange={setSimulatedMemberCount}
                      className="border-white/20 bg-navy-950/60 text-white focus:border-emerald-400 focus:ring-0"
                    />
                  </div>
                ) : (
                  <div className="flex items-center justify-between rounded-xl bg-white/10 px-3.5 py-2.5 text-xs">
                    <span className="text-slate-300">Peserta Terdaftar</span>
                    <span className="font-extrabold text-white">{programMembers.length} Orang</span>
                  </div>
                )}

                <div className="space-y-2 rounded-xl bg-white/10 p-3.5 text-xs">
                  <p className="font-bold text-emerald-300">
                    Yang Diterima Tiap Pemenang ({winnersPerPeriod} orang/bulan):
                  </p>
                  <div className="flex justify-between">
                    <span className="text-slate-300">Total Pot Arisan</span>
                    <span className="font-bold text-white">
                      {formatIDR(simulation.totalArisanPotPerPeriod)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">Bagian per Pemenang</span>
                    <span className="font-bold text-white">
                      {formatIDR(simulation.grossPayoutPerWinner)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">Masuk Tabungan Jalan-Jalan</span>
                    <span className="font-bold text-amber-300">
                      - {formatIDR(winnerSavingsDeduction)}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-white/10 pt-2 text-sm">
                    <span className="font-semibold text-white">Terima Bersih</span>
                    <span className="font-extrabold text-emerald-400">
                      {formatIDR(simulation.netPayoutPerWinner)}
                    </span>
                  </div>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-300">Kas Konsumsi / Pertemuan</span>
                    <span className="font-bold text-white">
                      {formatIDR(simulation.totalConsumptionPerPeriod)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">Estimasi Dana Jalan-Jalan (Bln 10)</span>
                    <span className="font-bold text-emerald-300">
                      {formatIDR(simulation.projectedSavingsAtTripTarget)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-300">Total Tabungan 1 Putaran ({totalPeriods}x)</span>
                    <span className="font-bold text-white">
                      {formatIDR(simulation.projectedSavingsFullCycle)}
                    </span>
                  </div>
                </div>

                {simulation.errors.length > 0 ? (
                  <div className="space-y-1 rounded-xl border border-rose-400/40 bg-rose-500/20 p-3 text-xs text-rose-100">
                    {simulation.errors.map((err, i) => (
                      <p key={i}>• {err}</p>
                    ))}
                  </div>
                ) : null}

                {simulation.warnings.length > 0 ? (
                  <div className="space-y-1 rounded-xl border border-amber-400/40 bg-amber-500/20 p-3 text-xs text-amber-100">
                    {simulation.warnings.map((warn, i) => (
                      <p key={i}>• {warn}</p>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* Panel Peserta & Buat Jadwal Tagihan */}
      {!isCreatingNew && selectedProgramId ? (
        <Card>
          <CardHeader className="flex-col items-stretch gap-3 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2">
              <Users className="h-5 w-5 text-navy-700" />
              <div>
                <h3 className="text-sm font-bold text-navy-950">
                  Peserta Putaran Ini ({programMembers.length} Terdaftar)
                </h3>
                <p className="text-xs text-slate-500">
                  Klik &quot;Masukkan Semua Anggota&quot; lalu &quot;Buat Jadwal Tagihan&quot; untuk
                  memulai putaran.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<UserPlus className="h-3.5 w-3.5" />}
                isLoading={enrollAllMutation.isPending}
                onClick={() => enrollAllMutation.mutate()}
              >
                Masukkan Semua Anggota
              </Button>
              <Button
                size="sm"
                variant="emerald"
                leftIcon={<CalendarPlus className="h-3.5 w-3.5" />}
                disabled={programMembers.length === 0}
                isLoading={generateSchedulesMutation.isPending}
                onClick={() => generateSchedulesMutation.mutate()}
              >
                Buat Jadwal Tagihan ({totalPeriods} Bln)
              </Button>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                value={selectedMemberToAdd}
                onChange={(e) => setSelectedMemberToAdd(e.target.value)}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm outline-none focus:border-navy-600"
              >
                <option value="">-- Tambah 1 orang / tambah nomor kedua --</option>
                {allMembers
                  .filter((m) => m.is_active)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.full_name} {m.nickname ? `(${m.nickname})` : ''}
                    </option>
                  ))}
              </select>
              <Button
                variant="primary"
                size="md"
                disabled={!selectedMemberToAdd}
                isLoading={addSlotMutation.isPending}
                onClick={() => addSlotMutation.mutate(selectedMemberToAdd)}
              >
                Tambah
              </Button>
            </div>

            {programMembers.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 py-6 text-center text-sm text-slate-500">
                Belum ada peserta di putaran ini. Isi dulu nama keluarga di menu Daftar Anggota,
                lalu klik &quot;Masukkan Semua Anggota&quot;.
              </p>
            ) : (
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                {programMembers.map((pm) => (
                  <div
                    key={pm.id}
                    className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-navy-950">
                        #{pm.slot_number} {pm.slot_label}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {pm.has_won ? `Sudah menang (Pertemuan ${pm.won_period})` : 'Belum menang'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Badge variant={pm.has_won ? 'emerald' : 'neutral'}>
                        {pm.has_won ? 'Menang' : 'Ikut'}
                      </Badge>
                      {!pm.has_won ? (
                        <button
                          type="button"
                          onClick={() =>
                            setSlotToRemove({ id: pm.id, label: `#${pm.slot_number} ${pm.slot_label}` })
                          }
                          className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                          title="Hapus peserta"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between rounded-xl bg-navy-50 px-4 py-3 text-xs text-navy-900">
              <span>Total Dana Arisan / Pertemuan ({programMembers.length} orang):</span>
              <MoneyDisplay amount={programMembers.length * arisanAmount} className="text-sm" />
            </div>
          </CardContent>
        </Card>
      ) : null}
      <ConfirmDialog
        open={Boolean(slotToRemove)}
        title="Yakin Hapus Peserta Ini?"
        description={`Peserta ${slotToRemove?.label} akan dikeluarkan dari putaran ini. Lanjutkan?`}
        confirmLabel="Ya, Hapus"
        variant="danger"
        isLoading={removeSlotMutation.isPending}
        onCancel={() => setSlotToRemove(null)}
        onConfirm={() => {
          if (slotToRemove) {
            removeSlotMutation.mutate(slotToRemove.id, {
              onSettled: () => setSlotToRemove(null),
            });
          }
        }}
      />
    </div>
  );
}
