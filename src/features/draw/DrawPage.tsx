import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Award,
  Check,
  CheckCircle2,
  Copy,
  Dices,
  Hand,
  Lock,
  PiggyBank,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { useToast } from '@/app/ToastContext';
import { Badge, Button, Card, CardContent, CardHeader, EmptyState, MoneyDisplay } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import { fetchProgramMembers, fetchPrograms } from '@/features/programs/programsApi';
import { cn, formatDateID, formatIDR } from '@/lib/formatters';
import { buildWhatsAppWinnerReport } from '@/lib/waFormatter';
import type { PaymentMethod } from '@/types/database';
import {
  cancelDrawRoundRpc,
  disburseWinnerPayoutRpc,
  executeArisanDrawRpc,
  fetchDrawPeriodSummaries,
  fetchDrawRounds,
  recordManualArisanDrawRpc,
} from './drawApi';
import { RouletteWheel } from './RouletteWheel';

type DrawMode = 'ROULETTE' | 'MANUAL';

export function DrawPage() {
  const { isAdmin, isStaff } = useAuth();
  const { showSuccess, showError } = useToast();
  const queryClient = useQueryClient();

  const { data: programs = [] } = useQuery({
    queryKey: ['programs'],
    queryFn: fetchPrograms,
  });

  const [selectedProgramId, setSelectedProgramId] = useState<string>('');
  const [selectedPeriod, setSelectedPeriod] = useState<number>(1);
  const [drawMode, setDrawMode] = useState<DrawMode>('ROULETTE');

  // State Roulette
  const [wheelRotation, setWheelRotation] = useState<number>(0);
  const [isSpinning, setIsSpinning] = useState(false);

  // State Manual Draw
  const [manualSelectedIds, setManualSelectedIds] = useState<string[]>([]);
  const [manualNotes, setManualNotes] = useState('');

  const [disburseMethod, setDisburseMethod] = useState<PaymentMethod>('TRANSFER');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!selectedProgramId && programs.length > 0) {
      const active = programs.find((p) => p.status === 'ACTIVE') ?? programs[0];
      setSelectedProgramId(active.id);
    }
  }, [programs, selectedProgramId]);

  const activeProgram = useMemo(
    () => programs.find((p) => p.id === selectedProgramId) ?? null,
    [programs, selectedProgramId],
  );

  const { data: periods = [] } = useQuery({
    queryKey: ['draw_periods', selectedProgramId],
    queryFn: () => fetchDrawPeriodSummaries(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const { data: programMembers = [] } = useQuery({
    queryKey: ['program_members', selectedProgramId],
    queryFn: () => fetchProgramMembers(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const { data: drawRounds = [] } = useQuery({
    queryKey: ['draw_rounds', selectedProgramId],
    queryFn: () => fetchDrawRounds(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const currentPeriodInfo = useMemo(
    () => periods.find((p) => p.period_number === selectedPeriod) ?? null,
    [periods, selectedPeriod],
  );

  const candidates = useMemo(() => {
    const allowRepeat = activeProgram?.program_settings?.allow_repeat_winner ?? false;
    return programMembers.filter((pm) => pm.is_active && (allowRepeat || !pm.has_won));
  }, [programMembers, activeProgram]);

  const expectedWinnerCount = useMemo(() => {
    const configured = activeProgram?.program_settings?.winners_per_period ?? 2;
    return Math.min(configured, candidates.length);
  }, [activeProgram, candidates.length]);

  const activeRoundForSelectedPeriod = useMemo(
    () =>
      drawRounds.find(
        (r) =>
          r.period_number === selectedPeriod &&
          (r.status === 'APPROVED' || r.status === 'EXECUTED'),
      ) ?? null,
    [drawRounds, selectedPeriod],
  );

  const requireAllPaid = activeProgram?.program_settings?.require_all_paid_for_draw ?? true;
  const isLockedByUnpaid = Boolean(
    requireAllPaid && currentPeriodInfo && currentPeriodInfo.unpaid_count > 0,
  );
  const canExecuteDraw = Boolean(
    isAdmin &&
      selectedProgramId &&
      currentPeriodInfo &&
      !isLockedByUnpaid &&
      !activeRoundForSelectedPeriod &&
      candidates.length > 0,
  );

  const wheelSlices = useMemo(
    () => candidates.map((c) => ({ id: c.id, label: c.slot_label })),
    [candidates],
  );

  const executeRouletteMutation = useMutation({
    mutationFn: async () => {
      // Ambil hasil acak sah dari server terlebih dahulu agar roda berhenti tepat di pemenang!
      const result = await executeArisanDrawRpc(selectedProgramId, selectedPeriod);
      const firstWinnerId = result.winners[0]?.program_member_id;
      const winnerIdx = wheelSlices.findIndex((s) => s.id === firstWinnerId);

      if (winnerIdx >= 0 && wheelSlices.length > 0) {
        const sliceAngle = 360 / wheelSlices.length;
        const winnerMidAngle = winnerIdx * sliceAngle + sliceAngle / 2;
        const targetMod = (360 - winnerMidAngle + 360) % 360;
        const currentMod = ((wheelRotation % 360) + 360) % 360;
        const delta = (targetMod - currentMod + 360) % 360;
        const nextRotation = wheelRotation + 360 * 6 + delta;

        setIsSpinning(true);
        setWheelRotation(nextRotation);
        await new Promise((resolve) => setTimeout(resolve, 4300));
        setIsSpinning(false);
      }
      return result;
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['draw_rounds', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['program_members', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['draw_periods', selectedProgramId] });
      const winnerNames = res.winners.map((w) => w.label).join(' & ');
      const msg = `Selamat! Hasil Roda Undian ${res.period_label}: ${winnerNames}.`;
      setFeedback({ type: 'ok', text: msg });
      showSuccess(msg);
    },
    onError: (err) => {
      setIsSpinning(false);
      const msg = err instanceof Error ? err.message : 'Gagal menjalankan roda undian.';
      setFeedback({ type: 'err', text: msg });
      showError(msg);
    },
  });

  const manualDrawMutation = useMutation({
    mutationFn: () =>
      recordManualArisanDrawRpc({
        programId: selectedProgramId,
        periodNumber: selectedPeriod,
        winnerMemberIds: manualSelectedIds,
        notes: manualNotes || 'Kocok fisik saat kumpul keluarga',
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['draw_rounds', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['program_members', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['draw_periods', selectedProgramId] });
      setManualSelectedIds([]);
      setManualNotes('');
      const winnerNames = res.winners.map((w) => w.label).join(' & ');
      const msg = `Pemenang kocok manual ${res.period_label} berhasil disahkan: ${winnerNames}!`;
      setFeedback({ type: 'ok', text: msg });
      showSuccess(msg);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Gagal mengesahkan pemenang manual.';
      setFeedback({ type: 'err', text: msg });
      showError(msg);
    },
  });

  const disburseMutation = useMutation({
    mutationFn: (payoutId: string) =>
      disburseWinnerPayoutRpc({
        payoutId,
        paymentMethod: disburseMethod,
      }),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['draw_rounds', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['bucket_balances', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['savings_reconciliation', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['financial_ledger', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['member_savings_history', selectedProgramId] });
      const msg = `Pencairan berhasil! Terima bersih ${formatIDR(res.net_amount)} & potongan ${formatIDR(res.savings_deduction_credited)} langsung masuk saldo tabungan pemenang.`;
      setFeedback({ type: 'ok', text: msg });
      showSuccess(msg);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Gagal memproses pencairan.';
      setFeedback({ type: 'err', text: msg });
      showError(msg);
    },
  });

  const cancelDrawMutation = useMutation({
    mutationFn: async (roundId: string) => {
      const reason = window.prompt(
        'Masukkan alasan pembatalan undian (wajib minimal 5 karakter):',
      );
      if (!reason) throw new Error('Pembatalan dibatalkan.');
      await cancelDrawRoundRpc(roundId, reason);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['draw_rounds', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['program_members', selectedProgramId] });
      setFeedback({ type: 'ok', text: 'Hasil undian dibatalkan.' });
    },
    onError: (err) => {
      if (err instanceof Error && err.message === 'Pembatalan dibatalkan.') return;
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membatalkan undian.',
      });
    },
  });

  function toggleManualCandidate(memberId: string) {
    setManualSelectedIds((prev) => {
      if (prev.includes(memberId)) {
        return prev.filter((id) => id !== memberId);
      }
      if (prev.length >= expectedWinnerCount) {
        return [...prev.slice(1), memberId];
      }
      return [...prev, memberId];
    });
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-navy-950">Undian Arisan</h2>
          <p className="text-sm text-slate-500">
            Bisa pakai <strong>Roda Undian</strong> otomatis atau <strong>Input Manual</strong>{' '}
            hasil kocok gelas/kertas saat kumpul keluarga.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {programs.length > 1 ? (
            <select
              value={selectedProgramId}
              onChange={(e) => {
                setSelectedProgramId(e.target.value);
                setSelectedPeriod(1);
                setManualSelectedIds([]);
                setFeedback(null);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-navy-950 outline-none"
            >
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          ) : null}

          {periods.length > 0 ? (
            <select
              value={selectedPeriod}
              onChange={(e) => {
                setSelectedPeriod(Number(e.target.value));
                setManualSelectedIds([]);
                setFeedback(null);
              }}
              className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-navy-950 outline-none"
            >
              {periods.map((p) => (
                <option key={p.period_number} value={p.period_number}>
                  Pertemuan {p.period_number} - {p.period_label}
                </option>
              ))}
            </select>
          ) : null}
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

      {periods.length === 0 ? (
        <EmptyState
          icon={<Dices className="h-6 w-6" />}
          title="Jadwal Pertemuan Belum Dibuat"
          description="Admin perlu menekan 'Buat Jadwal Tagihan' di halaman Atur Arisan terlebih dahulu."
          action={
            isAdmin ? (
              <Link to="/programs">
                <Button variant="primary" leftIcon={<ArrowRight className="h-4 w-4" />}>
                  Buka Atur Arisan
                </Button>
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Panel Utama: Roda Undian / Input Manual / Hasil Pemenang */}
          <Card className="lg:col-span-8">
            <CardHeader className="flex-col items-stretch gap-3 sm:flex-row sm:items-center">
              <div>
                <h3 className="text-sm font-bold text-navy-950">
                  Pertemuan {selectedPeriod} - {currentPeriodInfo?.period_label}
                </h3>
                <p className="text-xs text-slate-500">
                  Pot Arisan Terkumpul:{' '}
                  <MoneyDisplay
                    amount={currentPeriodInfo?.verified_arisan_pot ?? 0}
                    className="text-xs text-emerald-700"
                  />
                </p>
              </div>
              <Badge variant={isLockedByUnpaid ? 'amber' : 'emerald'}>
                {currentPeriodInfo?.paid_count ?? 0} / {currentPeriodInfo?.total_members ?? 0} Lunas
              </Badge>
            </CardHeader>

            <CardContent className="space-y-5">
              {/* Progress Bar Kelunasan */}
              <div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                  <div
                    className={`h-full rounded-full transition-all ${
                      isLockedByUnpaid ? 'bg-amber-500' : 'bg-emerald-500'
                    }`}
                    style={{
                      width: `${
                        currentPeriodInfo && currentPeriodInfo.total_members > 0
                          ? Math.round(
                              (currentPeriodInfo.paid_count / currentPeriodInfo.total_members) * 100,
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
                {isLockedByUnpaid ? (
                  <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-amber-700">
                    <Lock className="h-3.5 w-3.5" />
                    Undian terkunci: masih ada {currentPeriodInfo?.unpaid_count} anggota yang belum
                    lunas pada {currentPeriodInfo?.period_label}.
                  </p>
                ) : (
                  <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Semua anggota sudah lunas 100%. Siap menentukan {expectedWinnerCount} pemenang!
                  </p>
                )}
              </div>

              {/* Jika Sudah Ada Pemenang (dan tidak sedang spin) */}
              {activeRoundForSelectedPeriod && !isSpinning ? (
                <div className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Award className="h-5 w-5 text-emerald-700" />
                      <h4 className="text-sm font-extrabold text-navy-950">
                        Pemenang Resmi {activeRoundForSelectedPeriod.period_label}
                      </h4>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="emerald">
                        {activeRoundForSelectedPeriod.random_seed_hash?.startsWith('MANUAL')
                          ? 'KOCOK MANUAL'
                          : 'RODA UNDIAN'}
                      </Badge>
                      <Button
                        size="sm"
                        variant="emerald"
                        leftIcon={<Copy className="h-3.5 w-3.5" />}
                        onClick={() => {
                          const text = buildWhatsAppWinnerReport({
                            programName: activeProgram?.name ?? 'Arisan JTW 16 Family',
                            periodLabel: activeRoundForSelectedPeriod.period_label,
                            modeLabel: activeRoundForSelectedPeriod.random_seed_hash?.startsWith('MANUAL')
                              ? 'Kocok Fisik (Manual)'
                              : 'Roda Undian Otomatis',
                            winners: activeRoundForSelectedPeriod.draw_winners.map((w) => ({
                              order: w.win_order,
                              name: w.program_members?.slot_label ?? '—',
                              gross: w.gross_amount,
                              deduction: w.savings_deduction,
                              net: w.net_payout_amount,
                            })),
                          });
                          void navigator.clipboard.writeText(text);
                          showSuccess('Pengumuman pemenang berhasil disalin! Tinggal paste ke grup WA.');
                        }}
                      >
                        Salin WA Pemenang
                      </Button>
                    </div>
                  </div>

                  {isStaff ? (
                    <div className="flex items-center gap-2 text-xs text-slate-600">
                      <span>Metode pencairan:</span>
                      <select
                        value={disburseMethod}
                        onChange={(e) => setDisburseMethod(e.target.value as PaymentMethod)}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold"
                      >
                        <option value="TRANSFER">Transfer</option>
                        <option value="CASH">Tunai (Cash)</option>
                      </select>
                    </div>
                  ) : null}

                  <div className="space-y-2.5">
                    {activeRoundForSelectedPeriod.draw_winners.map((w) => (
                      <div
                        key={w.id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-emerald-200/80 bg-white p-3.5 sm:flex-row sm:items-center"
                      >
                        <div>
                          <p className="text-sm font-extrabold text-navy-950">
                            Pemenang #{w.win_order}: {w.program_members?.slot_label ?? '—'}
                          </p>
                          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600">
                            <span>Bruto: {formatIDR(w.gross_amount)}</span>
                            <span className="flex items-center gap-1 font-semibold text-amber-700">
                              <PiggyBank className="h-3.5 w-3.5" />
                              Tabungan: -{formatIDR(w.savings_deduction)}
                            </span>
                            <span className="font-bold text-emerald-700">
                              Terima Bersih: {formatIDR(w.net_payout_amount)}
                            </span>
                          </div>
                        </div>

                        {w.payouts?.status === 'DISBURSED' ? (
                          <Badge variant="emerald">Sudah Cair &amp; Masuk Tabungan</Badge>
                        ) : isStaff && w.payouts ? (
                          <Button
                            size="sm"
                            variant="emerald"
                            leftIcon={<Wallet className="h-3.5 w-3.5" />}
                            isLoading={disburseMutation.isPending}
                            onClick={() => disburseMutation.mutate(w.payouts!.id)}
                          >
                            Proses Pencairan
                          </Button>
                        ) : (
                          <Badge variant="amber">Menunggu Pencairan</Badge>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-5">
                  {/* Switch 2 Mode: Roda Undian vs Input Manual */}
                  <div className="grid grid-cols-2 rounded-xl bg-slate-100 p-1">
                    <button
                      type="button"
                      disabled={isSpinning}
                      onClick={() => setDrawMode('ROULETTE')}
                      className={cn(
                        'flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-bold transition',
                        drawMode === 'ROULETTE'
                          ? 'bg-white text-navy-950 shadow-sm'
                          : 'text-slate-500 hover:text-navy-900',
                      )}
                    >
                      <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                      Roda Undian (Otomatis)
                    </button>
                    <button
                      type="button"
                      disabled={isSpinning}
                      onClick={() => setDrawMode('MANUAL')}
                      className={cn(
                        'flex items-center justify-center gap-1.5 rounded-lg py-2.5 text-xs font-bold transition',
                        drawMode === 'MANUAL'
                          ? 'bg-white text-navy-950 shadow-sm'
                          : 'text-slate-500 hover:text-navy-900',
                      )}
                    >
                      <Hand className="h-3.5 w-3.5 text-emerald-600" />
                      Input Manual (Kocok Fisik)
                    </button>
                  </div>

                  {drawMode === 'ROULETTE' ? (
                    <div className="flex flex-col items-center gap-5 rounded-2xl border border-slate-200 bg-slate-50/70 px-4 py-6">
                      <RouletteWheel
                        slices={wheelSlices}
                        rotationDeg={wheelRotation}
                        isSpinning={isSpinning}
                      />

                      {isAdmin ? (
                        <Button
                          variant="primary"
                          size="lg"
                          disabled={!canExecuteDraw || isSpinning}
                          isLoading={isSpinning || executeRouletteMutation.isPending}
                          leftIcon={<Dices className="h-4 w-4" />}
                          onClick={() => executeRouletteMutation.mutate()}
                        >
                          {isSpinning
                            ? 'Roda Sedang Berputar...'
                            : isLockedByUnpaid
                              ? 'Terkunci (Belum 100% Lunas)'
                              : `Putar Roda Undian (${expectedWinnerCount} Pemenang)`}
                        </Button>
                      ) : (
                        <p className="text-xs font-medium text-slate-500">
                          Hanya Admin / Ketua yang dapat memutar roda undian.
                        </p>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-bold text-navy-950">
                          Pilih {expectedWinnerCount} Nama Pemenang Hasil Kocok Fisik:
                        </p>
                        <Badge
                          variant={
                            manualSelectedIds.length === expectedWinnerCount ? 'emerald' : 'navy'
                          }
                        >
                          Dipilih {manualSelectedIds.length} / {expectedWinnerCount}
                        </Badge>
                      </div>

                      <div className="grid max-h-64 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                        {candidates.map((c) => {
                          const selectedOrder = manualSelectedIds.indexOf(c.id);
                          const isSelected = selectedOrder >= 0;
                          return (
                            <button
                              key={c.id}
                              type="button"
                              disabled={!isAdmin || isLockedByUnpaid}
                              onClick={() => toggleManualCandidate(c.id)}
                              className={cn(
                                'flex items-center justify-between gap-1.5 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition disabled:opacity-50',
                                isSelected
                                  ? 'border-emerald-500 bg-emerald-50 text-emerald-900 ring-1 ring-emerald-500'
                                  : 'border-slate-200 bg-white text-navy-950 hover:border-navy-400',
                              )}
                            >
                              <span className="truncate">{c.slot_label}</span>
                              {isSelected ? (
                                <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">
                                  <Check className="h-3 w-3" />
                                </span>
                              ) : null}
                            </button>
                          );
                        })}
                      </div>

                      <div>
                        <label className="mb-1 block text-xs font-semibold text-slate-700">
                          Catatan Kocok Fisik (Opsional)
                        </label>
                        <input
                          type="text"
                          value={manualNotes}
                          onChange={(e) => setManualNotes(e.target.value)}
                          placeholder="Contoh: Kocok gelas saat kumpul di rumah Pak Budi"
                          className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs outline-none focus:border-navy-600"
                        />
                      </div>

                      {isAdmin ? (
                        <Button
                          variant="emerald"
                          size="lg"
                          className="w-full"
                          disabled={
                            !canExecuteDraw || manualSelectedIds.length !== expectedWinnerCount
                          }
                          isLoading={manualDrawMutation.isPending}
                          leftIcon={<Award className="h-4 w-4" />}
                          onClick={() => manualDrawMutation.mutate()}
                        >
                          {isLockedByUnpaid
                            ? 'Terkunci (Belum 100% Lunas)'
                            : `Sahkan ${expectedWinnerCount} Pemenang Manual`}
                        </Button>
                      ) : (
                        <p className="text-center text-xs text-slate-500">
                          Hanya Admin / Ketua yang dapat mengesahkan pemenang.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Panel Kanan: Daftar Kandidat Belum Menang */}
          <Card className="lg:col-span-4">
            <CardHeader>
              <h3 className="text-sm font-bold text-navy-950">
                Belum Menang ({candidates.length} Orang)
              </h3>
            </CardHeader>
            <CardContent>
              {candidates.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Semua peserta pada putaran ini sudah mendapatkan giliran menang!
                </p>
              ) : (
                <div className="grid max-h-[420px] grid-cols-1 gap-1.5 overflow-y-auto pr-1">
                  {candidates.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs font-semibold text-navy-950"
                    >
                      <span className="truncate">
                        #{c.slot_number} {c.slot_label}
                      </span>
                      <Badge variant="neutral">Kandidat</Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* Histori Seluruh Undian */}
      <Card>
        <CardHeader>
          <h3 className="text-sm font-bold text-navy-950">Riwayat Pemenang Arisan</h3>
        </CardHeader>
        <CardContent className="space-y-3">
          {drawRounds.length === 0 ? (
            <p className="text-sm text-slate-500">Belum ada riwayat undian pada putaran ini.</p>
          ) : (
            drawRounds.map((round) => {
              const anyDisbursed = round.draw_winners.some(
                (w) => w.payouts?.status === 'DISBURSED',
              );
              return (
                <div
                  key={round.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-bold text-navy-950">
                        Pertemuan {round.period_number} - {round.period_label}
                      </p>
                      <Badge variant={round.status === 'CANCELLED' ? 'rose' : 'emerald'}>
                        {round.status === 'CANCELLED' ? 'DIBATALKAN' : 'SAH'}
                      </Badge>
                      <Badge variant="navy">
                        {round.random_seed_hash?.startsWith('MANUAL')
                          ? 'Kocok Manual'
                          : 'Roda Undian'}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">
                      Pemenang:{' '}
                      <strong>
                        {round.draw_winners
                          .map((w) => w.program_members?.slot_label ?? '—')
                          .join(', ')}
                      </strong>
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-400">
                      Oleh {round.executor?.full_name ?? 'Admin'} ·{' '}
                      {round.executed_at ? formatDateID(round.executed_at) : '—'}
                      {round.cancellation_reason ? ` · Batal: ${round.cancellation_reason}` : ''}
                    </p>
                  </div>

                  {isAdmin && round.status !== 'CANCELLED' && !anyDisbursed ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      leftIcon={<RotateCcw className="h-3.5 w-3.5 text-rose-500" />}
                      onClick={() => cancelDrawMutation.mutate(round.id)}
                    >
                      Batalkan
                    </Button>
                  ) : null}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
