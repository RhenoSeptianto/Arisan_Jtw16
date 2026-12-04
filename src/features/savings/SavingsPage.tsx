import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowDownCircle,
  ArrowRight,
  CheckCircle2,
  History,
  PiggyBank,
  Plane,
  X,
} from 'lucide-react';
import { Badge, Button, Card, CardContent, CardHeader, EmptyState, MoneyDisplay, MoneyInput } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import { fetchPrograms } from '@/features/programs/programsApi';
import { simulateArisanProgram } from '@/lib/arisanMath';
import { formatDateID, formatIDR } from '@/lib/formatters';
import type { PaymentMethod, PayoutType } from '@/types/database';
import {
  disburseSavingsRpc,
  fetchMemberSavingsHistory,
  fetchSavingsReconciliation,
  type SavingsReconciliationRow,
} from './savingsApi';

export function SavingsPage() {
  const { isAdmin, isStaff } = useAuth();
  const queryClient = useQueryClient();

  const { data: programs = [] } = useQuery({
    queryKey: ['programs'],
    queryFn: fetchPrograms,
  });

  const [selectedProgramId, setSelectedProgramId] = useState('');
  const [historyTarget, setHistoryTarget] = useState<SavingsReconciliationRow | null>(null);
  const [withdrawTarget, setWithdrawTarget] = useState<SavingsReconciliationRow | null>(null);
  const [withdrawAmount, setWithdrawAmount] = useState(0);
  const [withdrawType, setWithdrawType] = useState<PayoutType>('TRIP_DISBURSEMENT');
  const [withdrawMethod, setWithdrawMethod] = useState<PaymentMethod>('TRANSFER');
  const [withdrawNotes, setWithdrawNotes] = useState('');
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

  const { data: accounts = [], isLoading } = useQuery({
    queryKey: ['savings_reconciliation', selectedProgramId],
    queryFn: () => fetchSavingsReconciliation(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const { data: memberHistory = [] } = useQuery({
    queryKey: ['member_savings_history', selectedProgramId, historyTarget?.program_member_id],
    queryFn: () => fetchMemberSavingsHistory(selectedProgramId, historyTarget!.program_member_id),
    enabled: Boolean(selectedProgramId && historyTarget),
  });

  const withdrawMutation = useMutation({
    mutationFn: async () => {
      if (!withdrawTarget) throw new Error('Pilih anggota terlebih dahulu.');
      return disburseSavingsRpc({
        programId: selectedProgramId,
        programMemberId: withdrawTarget.program_member_id,
        amount: withdrawAmount,
        payoutType: withdrawType,
        paymentMethod: withdrawMethod,
        notes: withdrawNotes,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['savings_reconciliation', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['bucket_balances', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['financial_ledger', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['member_savings_history', selectedProgramId] });
      setFeedback({
        type: 'ok',
        text: `Pencairan tabungan ${withdrawTarget?.slot_label} sebesar ${formatIDR(withdrawAmount)} berhasil dicatat.`,
      });
      setWithdrawTarget(null);
    },
    onError: (err) => {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal memproses pencairan tabungan.',
      });
    },
  });

  const totals = useMemo(() => {
    return accounts.reduce(
      (acc, row) => ({
        regular: acc.regular + Number(row.total_regular_deposited),
        winDeduction: acc.winDeduction + Number(row.total_win_deduction_deposited),
        withdrawn: acc.withdrawn + Number(row.total_withdrawn),
        balance: acc.balance + Number(row.account_balance),
        hasDiscrepancy: acc.hasDiscrepancy || Number(row.discrepancy) !== 0,
      }),
      { regular: 0, winDeduction: 0, withdrawn: 0, balance: 0, hasDiscrepancy: false },
    );
  }, [accounts]);

  const targetSimulation = useMemo(() => {
    const s = activeProgram?.program_settings;
    if (!s || accounts.length === 0) return null;
    return simulateArisanProgram({
      memberCount: accounts.length,
      arisanAmount: s.arisan_amount,
      savingsAmount: s.savings_amount,
      consumptionAmount: s.consumption_amount,
      winnersPerPeriod: s.winners_per_period,
      totalPeriods: s.total_periods,
      payoutMethod: s.payout_method,
      fixedPayoutAmount: s.fixed_payout_amount,
      winnerSavingsDeduction: s.winner_savings_deduction,
      allowRepeatWinner: s.allow_repeat_winner,
      tripTargetPeriod: 10,
    });
  }, [activeProgram, accounts.length]);

  const progressPct =
    targetSimulation && targetSimulation.projectedSavingsAtTripTarget > 0
      ? Math.min(
          100,
          Math.round((totals.balance / targetSimulation.projectedSavingsAtTripTarget) * 100),
        )
      : 0;

  function openWithdrawModal(row: SavingsReconciliationRow) {
    setWithdrawTarget(row);
    setWithdrawAmount(Number(row.account_balance));
    setWithdrawType('TRIP_DISBURSEMENT');
    setWithdrawMethod('TRANSFER');
    setWithdrawNotes('Pencairan Dana Jalan-Jalan Oktober');
  }

  function handleWithdrawSubmit(e: FormEvent) {
    e.preventDefault();
    withdrawMutation.mutate();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-navy-950">
            Tabungan Jalan-Jalan Keluarga
          </h2>
          <p className="text-sm text-slate-500">
            Terpisah dari kas arisan. Terdiri dari setoran rutin + potongan otomatis pemenang arisan.
          </p>
        </div>

        {programs.length > 0 ? (
          <select
            value={selectedProgramId}
            onChange={(e) => setSelectedProgramId(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-navy-950 outline-none"
          >
            {programs.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        ) : null}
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

      {/* Progress Target Jalan-Jalan */}
      <Card className="border-navy-200 bg-gradient-to-r from-navy-950 via-navy-900 to-navy-800 text-white">
        <CardContent className="p-6">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="flex items-center gap-2 text-emerald-400">
                <Plane className="h-4 w-4" />
                <span className="text-xs font-bold uppercase tracking-wider">
                  {activeProgram?.program_settings?.savings_goal_label || 'Dana Jalan-Jalan Oktober'}
                </span>
              </div>
              <p className="mt-2 text-3xl font-extrabold tracking-tight tabular-nums">
                {formatIDR(totals.balance)}
              </p>
              <p className="mt-1 text-xs text-slate-300">
                Setoran Rutin: {formatIDR(totals.regular)} · Potongan Pemenang:{' '}
                {formatIDR(totals.winDeduction)} · Dicairkan: {formatIDR(totals.withdrawn)}
              </p>
            </div>

            {targetSimulation ? (
              <div className="rounded-xl bg-white/10 px-4 py-3 text-left text-xs sm:text-right">
                <p className="text-slate-300">Proyeksi Target Oktober (10x)</p>
                <p className="mt-0.5 text-lg font-extrabold text-emerald-300 tabular-nums">
                  {formatIDR(targetSimulation.projectedSavingsAtTripTarget)}
                </p>
                <p className="text-[11px] text-slate-400">
                  Full 1 Putaran: {formatIDR(targetSimulation.projectedSavingsFullCycle)}
                </p>
              </div>
            ) : null}
          </div>

          <div className="mt-5">
            <div className="mb-1.5 flex justify-between text-xs font-semibold">
              <span className="text-slate-300">Progress menuju target Oktober</span>
              <span className="text-emerald-300">{progressPct}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className="h-full rounded-full bg-emerald-400 transition-all"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Daftar Saldo Tabungan Individual */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <PiggyBank className="h-5 w-5 text-navy-700" />
            <h3 className="text-sm font-bold text-navy-950">
              Saldo Tabungan Per Anggota ({accounts.length} Slot)
            </h3>
          </div>
          <Badge variant={totals.hasDiscrepancy ? 'rose' : 'emerald'}>
            {totals.hasDiscrepancy ? 'Selisih Rekonsiliasi!' : 'Rekonsiliasi Ledger 100% Cocok'}
          </Badge>
        </CardHeader>

        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-sm text-slate-500">Memuat saldo tabungan...</div>
          ) : accounts.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<PiggyBank className="h-6 w-6" />}
                title="Belum ada akun tabungan"
                description="Klik 'Buat Jadwal Tagihan' di menu Atur Arisan untuk membuat buku tabungan bagi seluruh peserta."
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
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-100 bg-slate-50/70 text-xs uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Anggota</th>
                      <th className="px-5 py-3 text-right font-semibold">Setoran Rutin</th>
                      <th className="px-5 py-3 text-right font-semibold">Potongan Menang</th>
                      <th className="px-5 py-3 text-right font-semibold">Dicairkan</th>
                      <th className="px-5 py-3 text-right font-semibold">Saldo Akhir</th>
                      <th className="px-5 py-3 text-right font-semibold">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {accounts.map((row) => (
                      <tr key={row.program_member_id} className="hover:bg-slate-50/60">
                        <td className="px-5 py-3.5 font-bold text-navy-950">{row.slot_label}</td>
                        <td className="px-5 py-3.5 text-right tabular-nums text-slate-600">
                          {formatIDR(Number(row.total_regular_deposited))}
                        </td>
                        <td className="px-5 py-3.5 text-right tabular-nums font-semibold text-emerald-700">
                          {formatIDR(Number(row.total_win_deduction_deposited))}
                        </td>
                        <td className="px-5 py-3.5 text-right tabular-nums text-rose-600">
                          {formatIDR(Number(row.total_withdrawn))}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <MoneyDisplay amount={Number(row.account_balance)} tone="positive" />
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex gap-1.5">
                            <Button
                              size="sm"
                              variant="secondary"
                              leftIcon={<History className="h-3.5 w-3.5" />}
                              onClick={() => setHistoryTarget(row)}
                            >
                              Riwayat
                            </Button>
                            {isStaff && Number(row.account_balance) > 0 ? (
                              <Button
                                size="sm"
                                variant="primary"
                                leftIcon={<ArrowDownCircle className="h-3.5 w-3.5" />}
                                onClick={() => openWithdrawModal(row)}
                              >
                                Cairkan
                              </Button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Smartphone Card List */}
              <div className="divide-y divide-slate-100 md:hidden">
                {accounts.map((row) => (
                  <div key={row.program_member_id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold text-navy-950">{row.slot_label}</p>
                      <MoneyDisplay
                        amount={Number(row.account_balance)}
                        tone="positive"
                        className="text-base"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-2.5 text-[11px]">
                      <div>
                        <p className="text-slate-400">Rutin</p>
                        <p className="font-bold text-navy-950 tabular-nums">
                          {formatIDR(Number(row.total_regular_deposited))}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400">Menang</p>
                        <p className="font-bold text-emerald-700 tabular-nums">
                          {formatIDR(Number(row.total_win_deduction_deposited))}
                        </p>
                      </div>
                      <div>
                        <p className="text-slate-400">Cair</p>
                        <p className="font-bold text-rose-600 tabular-nums">
                          {formatIDR(Number(row.total_withdrawn))}
                        </p>
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        className="flex-1"
                        leftIcon={<History className="h-3.5 w-3.5" />}
                        onClick={() => setHistoryTarget(row)}
                      >
                        Riwayat
                      </Button>
                      {isStaff && Number(row.account_balance) > 0 ? (
                        <Button
                          size="sm"
                          variant="primary"
                          className="flex-1"
                          leftIcon={<ArrowDownCircle className="h-3.5 w-3.5" />}
                          onClick={() => openWithdrawModal(row)}
                        >
                          Cairkan
                        </Button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Modal Riwayat Tabungan Anggota */}
      {historyTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-sm">
          <Card className="w-full max-w-lg shadow-2xl">
            <CardHeader>
              <div>
                <h3 className="text-base font-bold text-navy-950">
                  Riwayat Tabungan — {historyTarget.slot_label}
                </h3>
                <p className="text-xs text-slate-500">
                  Saldo Saat Ini: {formatIDR(Number(historyTarget.account_balance))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent className="max-h-96 space-y-2.5 overflow-y-auto">
              {memberHistory.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">Belum ada transaksi tabungan.</p>
              ) : (
                memberHistory.map((entry) => (
                  <div
                    key={entry.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-2.5"
                  >
                    <div>
                      <p className="text-xs font-bold text-navy-950">{entry.description}</p>
                      <p className="text-[11px] text-slate-400">{formatDateID(entry.created_at)}</p>
                    </div>
                    <MoneyDisplay
                      amount={entry.direction === 'CREDIT' ? entry.amount : -entry.amount}
                      showSign
                      tone={entry.direction === 'CREDIT' ? 'positive' : 'negative'}
                      className="shrink-0 text-sm"
                    />
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Modal Pencairan Tabungan (Bendahara / Admin) */}
      {withdrawTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-sm">
          <Card className="w-full max-w-md shadow-2xl">
            <CardHeader>
              <h3 className="text-base font-bold text-navy-950">
                Cairkan Tabungan — {withdrawTarget.slot_label}
              </h3>
              <button
                type="button"
                onClick={() => setWithdrawTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleWithdrawSubmit} className="space-y-4">
                <div className="rounded-xl bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                  Saldo tersedia: <strong>{formatIDR(Number(withdrawTarget.account_balance))}</strong>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Jenis Pencairan
                  </label>
                  <select
                    value={withdrawType}
                    onChange={(e) => setWithdrawType(e.target.value as PayoutType)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  >
                    <option value="TRIP_DISBURSEMENT">Pencairan Dana Jalan-Jalan Oktober</option>
                    <option value="SAVINGS_WITHDRAWAL">Penarikan Tabungan Perorangan</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nominal Pencairan (Rp)
                  </label>
                  <MoneyInput
                    value={withdrawAmount}
                    onChange={setWithdrawAmount}
                    placeholder="Masukkan nominal pencairan"
                    required
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Metode Pencairan
                  </label>
                  <select
                    value={withdrawMethod}
                    onChange={(e) => setWithdrawMethod(e.target.value as PaymentMethod)}
                    className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none"
                  >
                    <option value="TRANSFER">Transfer</option>
                    <option value="CASH">Tunai (Cash)</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">Catatan</label>
                  <input
                    type="text"
                    value={withdrawNotes}
                    onChange={(e) => setWithdrawNotes(e.target.value)}
                    placeholder="Contoh: Biaya penginapan & bus jalan-jalan Oktober"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-navy-600"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="secondary" onClick={() => setWithdrawTarget(null)}>
                    Batal
                  </Button>
                  <Button type="submit" variant="primary" isLoading={withdrawMutation.isPending}>
                    Konfirmasi Pencairan
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
