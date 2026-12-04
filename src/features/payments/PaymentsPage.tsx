import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Building2,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { useToast } from '@/app/ToastContext';
import { Badge, Button, Card, CardContent, CardHeader, EmptyState, MoneyDisplay, MoneyInput } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import { fetchProgramBucketBalances } from '@/features/consumption/consumptionApi';
import { fetchDrawPeriodSummaries } from '@/features/draw/drawApi';
import { fetchPrograms } from '@/features/programs/programsApi';
import { fetchAppSettings } from '@/features/settings/settingsApi';
import { formatDateID, formatIDR } from '@/lib/formatters';
import { getReceiptSignedUrl, uploadReceiptToPrivateBucket } from '@/lib/imageCompressor';
import { buildWhatsAppPaymentReport } from '@/lib/waFormatter';
import type { PaymentMethod } from '@/types/database';
import {
  fetchSchedulesByPeriod,
  fetchTreasurerSummary,
  recordPaymentAndVerifyRpc,
  type ScheduleWithMemberAndPayment,
} from './paymentsApi';

export function PaymentsPage() {
  const { isAdmin, isStaff } = useAuth();
  const { showSuccess, showError } = useToast();
  const queryClient = useQueryClient();

  const { data: appSettings } = useQuery({
    queryKey: ['app_settings'],
    queryFn: fetchAppSettings,
  });

  const { data: programs = [] } = useQuery({
    queryKey: ['programs'],
    queryFn: fetchPrograms,
  });

  const [selectedProgramId, setSelectedProgramId] = useState('');
  const [selectedPeriod, setSelectedPeriod] = useState(1);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'VERIFIED' | 'PARTIAL' | 'UNPAID'>('ALL');
  const [payModalTarget, setPayModalTarget] = useState<ScheduleWithMemberAndPayment | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('TRANSFER');
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payProofFile, setPayProofFile] = useState<File | null>(null);
  const [payNotes, setPayNotes] = useState('');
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

  const { data: schedules = [], isLoading } = useQuery({
    queryKey: ['schedules', selectedProgramId, selectedPeriod],
    queryFn: () => fetchSchedulesByPeriod(selectedProgramId, selectedPeriod),
    enabled: Boolean(selectedProgramId),
  });

  const { data: treasurerSummary = [] } = useQuery({
    queryKey: ['treasurer_summary', selectedProgramId],
    queryFn: () => fetchTreasurerSummary(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const { data: buckets = [] } = useQuery({
    queryKey: ['bucket_balances', selectedProgramId],
    queryFn: () => fetchProgramBucketBalances(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const verifyCashMutation = useMutation({
    mutationFn: (schedule: ScheduleWithMemberAndPayment) => {
      const remaining = Math.max(0, Number(schedule.total_due) - Number(schedule.amount_paid ?? 0));
      return recordPaymentAndVerifyRpc({
        scheduleId: schedule.id,
        paymentMethod: 'CASH',
        amount: remaining,
        idempotencyKey: `cash-${schedule.id}-${Date.now()}`,
        notes:
          Number(schedule.amount_paid ?? 0) > 0
            ? 'Pelunasan sisa cicilan tunai diterima Bendahara'
            : 'Pembayaran tunai lunas diterima langsung Bendahara',
      });
    },
    onSuccess: (res, schedule) => {
      void queryClient.invalidateQueries({ queryKey: ['schedules', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['all_schedules', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['draw_periods', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['treasurer_summary', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['bucket_balances', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['savings_reconciliation', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['financial_ledger', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['member_savings_history', selectedProgramId] });
      const msg = `Pelunasan CASH ${schedule.program_members?.slot_label ?? ''} (${formatIDR(res.amount_paid)}) berhasil dicatat!`;
      setFeedback({ type: 'ok', text: msg });
      showSuccess(msg);
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Gagal memverifikasi pembayaran cash.';
      setFeedback({ type: 'err', text: msg });
      showError(msg);
    },
  });

  const recordPaymentMutation = useMutation({
    mutationFn: async () => {
      if (!payModalTarget) throw new Error('Tagihan tidak ditemukan.');
      const alreadyPaid = Number(payModalTarget.amount_paid ?? 0);
      const remaining = Math.max(0, Number(payModalTarget.total_due) - alreadyPaid);
      if (payAmount <= 0) throw new Error('Nominal pembayaran harus lebih dari Rp0.');
      if (payAmount > remaining) {
        throw new Error(`Nominal tidak boleh melebihi sisa tagihan (${formatIDR(remaining)}).`);
      }

      let proofPath: string | null = null;
      if (payProofFile) {
        proofPath = await uploadReceiptToPrivateBucket(
          `payments/${selectedProgramId}/p${selectedPeriod}`,
          payProofFile,
        );
      }

      const isPartialNow = alreadyPaid + payAmount < Number(payModalTarget.total_due);
      const defaultNote = isPartialNow
        ? `Cicilan ${payMethod === 'TRANSFER' ? 'TF' : 'Cash'} (${formatIDR(payAmount)})`
        : payMethod === 'TRANSFER'
          ? 'Transfer diverifikasi dari bukti WA Grup'
          : 'Pembayaran tunai diterima Bendahara';

      return recordPaymentAndVerifyRpc({
        scheduleId: payModalTarget.id,
        paymentMethod: payMethod,
        amount: payAmount,
        idempotencyKey: `pay-${payModalTarget.id}-${Date.now()}`,
        proofPath,
        notes: payNotes.trim() || defaultNote,
      });
    },
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: ['schedules', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['all_schedules', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['draw_periods', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['treasurer_summary', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['bucket_balances', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['savings_reconciliation', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['financial_ledger', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['member_savings_history', selectedProgramId] });
      const label = payModalTarget?.program_members?.slot_label ?? '';
      const msg = res.is_fully_paid
        ? `Pembayaran ${label} sebesar ${formatIDR(res.amount_paid)} berhasil — LUNAS 100%!`
        : `Cicilan ${label} sebesar ${formatIDR(res.amount_paid)} tercatat! Sisa tagihan: ${formatIDR(res.remaining_due ?? 0)}.`;
      setFeedback({ type: 'ok', text: msg });
      showSuccess(msg);
      setPayModalTarget(null);
      setPayProofFile(null);
      setPayNotes('');
    },
    onError: (err) => {
      const msg = err instanceof Error ? err.message : 'Gagal mencatat pembayaran.';
      setFeedback({ type: 'err', text: msg });
      showError(msg);
    },
  });

  function openPaymentModal(schedule: ScheduleWithMemberAndPayment, defaultMethod: PaymentMethod) {
    const remaining = Math.max(0, Number(schedule.total_due) - Number(schedule.amount_paid ?? 0));
    setPayModalTarget(schedule);
    setPayMethod(defaultMethod);
    setPayAmount(remaining);
    setPayProofFile(null);
    setPayNotes('');
  }

  const filteredSchedules = useMemo(() => {
    const kw = search.trim().toLowerCase();
    return schedules.filter((s) => {
      if (statusFilter === 'VERIFIED' && s.status !== 'VERIFIED') return false;
      if (statusFilter === 'PARTIAL' && s.status !== 'PARTIAL') return false;
      if (statusFilter === 'UNPAID' && s.status === 'VERIFIED') return false;
      if (!kw) return true;
      return (s.program_members?.slot_label ?? '').toLowerCase().includes(kw);
    });
  }, [schedules, search, statusFilter]);

  const paidCount = useMemo(() => schedules.filter((s) => s.status === 'VERIFIED').length, [schedules]);
  const partialCount = useMemo(() => schedules.filter((s) => s.status === 'PARTIAL').length, [schedules]);
  const totalCollectedPeriod = useMemo(
    () =>
      schedules.reduce((sum, s) => {
        const paid = s.status === 'VERIFIED' ? Number(s.total_due) : Number(s.amount_paid ?? 0);
        return sum + paid;
      }, 0),
    [schedules],
  );

  async function handleCopyWaSummary() {
    const periodLabel =
      periods.find((p) => p.period_number === selectedPeriod)?.period_label ??
      `Pertemuan ${selectedPeriod}`;
    const savingsBal = Number(buckets.find((b) => b.fund_bucket === 'SAVINGS')?.current_balance ?? 0);
    const consumptionBal = Number(
      buckets.find((b) => b.fund_bucket === 'CONSUMPTION')?.current_balance ?? 0,
    );

    const text = buildWhatsAppPaymentReport({
      programName: activeProgram?.name ?? 'Arisan JTW 16 Family',
      periodLabel,
      paidMembers: schedules
        .filter((s) => s.status === 'VERIFIED')
        .map((s) => s.program_members?.slot_label ?? '—'),
      unpaidMembers: schedules
        .filter((s) => s.status !== 'VERIFIED')
        .map((s) => {
          const label = s.program_members?.slot_label ?? '—';
          const paid = Number(s.amount_paid ?? 0);
          if (paid > 0) {
            const sisa = Math.max(0, Number(s.total_due) - paid);
            return `${label} (Cicil ${formatIDR(paid)}, sisa ${formatIDR(sisa)})`;
          }
          return label;
        }),
      totalCollected: totalCollectedPeriod,
      savingsBalance: savingsBal,
      consumptionBalance: consumptionBal,
    });

    try {
      await navigator.clipboard.writeText(text);
      const msg = 'Ringkasan laporan WhatsApp berhasil disalin! Tinggal paste ke grup WA JTW 16 Family.';
      setFeedback({ type: 'ok', text: msg });
      showSuccess(msg);
    } catch {
      const msg = 'Browser menolak akses clipboard.';
      setFeedback({ type: 'err', text: msg });
      showError(msg);
    }
  }

  async function openProof(path: string) {
    try {
      const url = await getReceiptSignedUrl(path);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Gagal membuka bukti.' });
    }
  }

  function handlePayModalSubmit(e: FormEvent) {
    e.preventDefault();
    recordPaymentMutation.mutate();
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-navy-950">
            Manajemen Pembayaran
          </h2>
          <p className="text-sm text-slate-500">
            Status lunas per pertemuan ({paidCount}/{schedules.length} lunas). Bendahara dapat
            memverifikasi Transfer dari WA atau mencatat Cash langsung.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {programs.length > 1 ? (
            <select
              value={selectedProgramId}
              onChange={(e) => {
                setSelectedProgramId(e.target.value);
                setSelectedPeriod(1);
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
              onChange={(e) => setSelectedPeriod(Number(e.target.value))}
              className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-navy-950 outline-none sm:flex-none"
            >
              {periods.map((p) => (
                <option key={p.period_number} value={p.period_number}>
                  Pertemuan {p.period_number} - {p.period_label}
                </option>
              ))}
            </select>
          ) : null}

          <Button
            variant="emerald"
            size="md"
            leftIcon={<Copy className="h-4 w-4" />}
            disabled={schedules.length === 0}
            onClick={() => void handleCopyWaSummary()}
          >
            Salin WA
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

      {/* Strip Info Rekening Tujuan Transfer + Tombol 1-Klik Salin */}
      {appSettings && Array.isArray(appSettings.bank_accounts) && appSettings.bank_accounts.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-card">
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-navy-50 text-navy-700">
              <Building2 className="h-4 w-4" />
            </span>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {appSettings.bank_accounts.map((bank, idx) => (
                <div key={idx} className="flex items-center gap-2 text-xs">
                  <span className="font-bold text-navy-950">{bank.bank_name}</span>
                  <span className="font-mono font-extrabold text-navy-800">
                    {bank.account_number}
                  </span>
                  <span className="text-slate-500">(a.n. {bank.account_holder})</span>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(bank.account_number);
                      setFeedback({
                        type: 'ok',
                        text: `No. rekening ${bank.bank_name} (${bank.account_number}) berhasil disalin!`,
                      });
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-navy-800 transition hover:bg-slate-100"
                  >
                    <Copy className="h-3 w-3" />
                    Salin
                  </button>
                </div>
              ))}
            </div>
          </div>
          <span className="text-[11px] text-slate-500">Kirim bukti transfer ke Grup WA</span>
        </div>
      ) : null}

      {/* Ringkasan Cepat Periode Dipilih (2+1 presisi di HP, 3 kolom di Desktop) */}
      {schedules.length > 0 ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
          <Card className="border-emerald-200/80 bg-emerald-50/40">
            <CardContent className="p-3.5 sm:p-4">
              <p className="text-[11px] font-semibold text-emerald-800 sm:text-xs">Sudah Lunas</p>
              <p className="mt-1 text-xl font-extrabold text-emerald-700 tabular-nums sm:text-2xl">
                {paidCount}{' '}
                <span className="text-xs font-semibold text-emerald-600 sm:text-sm">
                  / {schedules.length}
                </span>
              </p>
            </CardContent>
          </Card>
          <Card className="border-amber-200/80 bg-amber-50/40">
            <CardContent className="p-3.5 sm:p-4">
              <p className="text-[11px] font-semibold text-amber-800 sm:text-xs">Belum Lunas</p>
              <p className="mt-1 text-xl font-extrabold text-amber-700 tabular-nums sm:text-2xl">
                {schedules.length - paidCount}{' '}
                <span className="text-xs font-semibold text-amber-600 sm:text-sm">Orang</span>
              </p>
            </CardContent>
          </Card>
          <Card className="col-span-2 sm:col-span-1">
            <CardContent className="p-3.5 sm:p-4">
              <p className="text-[11px] font-semibold text-slate-500 sm:text-xs">
                Dana Masuk Periode Ini
              </p>
              <MoneyDisplay
                amount={totalCollectedPeriod}
                className="mt-1 block text-xl sm:text-2xl"
              />
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Rekap Multi-Bendahara */}
      {treasurerSummary.length > 0 ? (
        <Card>
          <CardHeader>
            <h3 className="text-sm font-bold text-navy-950">
              Rekap Penerimaan per Bendahara (Total Putaran Ini)
            </h3>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
            {treasurerSummary.map((row, idx) => (
              <div
                key={`${row.treasurer_id}-${row.payment_method}-${idx}`}
                className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
              >
                <div className="flex items-center justify-between">
                  <p className="text-xs font-bold text-navy-950">{row.treasurer_name}</p>
                  <Badge variant={row.payment_method === 'CASH' ? 'amber' : 'navy'}>
                    {row.payment_method}
                  </Badge>
                </div>
                <MoneyDisplay amount={Number(row.total_collected)} className="mt-1.5 block text-lg" />
                <p className="text-[11px] text-slate-500">{row.transaction_count} transaksi</p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* Daftar Tagihan Pertemuan */}
      <Card>
        <CardHeader className="flex-col items-stretch gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama anggota..."
              className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3.5 text-sm outline-none focus:border-navy-600"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(['ALL', 'UNPAID', 'PARTIAL', 'VERIFIED'] as const).map((tab) => (
              <Button
                key={tab}
                size="sm"
                variant={statusFilter === tab ? 'primary' : 'secondary'}
                onClick={() => setStatusFilter(tab)}
              >
                {tab === 'ALL'
                  ? 'Semua'
                  : tab === 'UNPAID'
                    ? 'Belum Lunas'
                    : tab === 'PARTIAL'
                      ? `Cicilan (${partialCount})`
                      : 'Lunas'}
              </Button>
            ))}
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-sm text-slate-500">Memuat daftar tagihan...</div>
          ) : filteredSchedules.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<CreditCard className="h-6 w-6" />}
                title="Tidak ada tagihan"
                description="Pastikan jadwal tagihan sudah dibuat di menu Atur Arisan."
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
            <div className="divide-y divide-slate-100">
              {filteredSchedules.map((schedule) => {
                const verifiedPayments = schedule.payments.filter((p) => p.status === 'VERIFIED');
                const latestPayment = verifiedPayments[verifiedPayments.length - 1];
                const isPaid = schedule.status === 'VERIFIED';
                const isPartial = schedule.status === 'PARTIAL';
                const paidSoFar = isPaid
                  ? Number(schedule.total_due)
                  : Number(schedule.amount_paid ?? 0);
                const remaining = Math.max(0, Number(schedule.total_due) - paidSoFar);
                const paidPct =
                  Number(schedule.total_due) > 0
                    ? Math.min(100, Math.round((paidSoFar / Number(schedule.total_due)) * 100))
                    : 0;

                return (
                  <div
                    key={schedule.id}
                    className="flex flex-col justify-between gap-3 px-4 py-4 transition hover:bg-slate-50/70 sm:flex-row sm:items-center sm:px-5"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <div
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-extrabold tabular-nums ${
                          isPaid
                            ? 'bg-emerald-100 text-emerald-800'
                            : isPartial
                              ? 'bg-blue-50 text-blue-700'
                              : 'bg-slate-100 text-navy-800'
                        }`}
                      >
                        #{schedule.program_members?.slot_number}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-bold text-navy-950">
                            {schedule.program_members?.slot_label}
                          </p>
                          {/* Badge rata kanan lurus di Smartphone */}
                          <div className="flex shrink-0 items-center gap-1.5 sm:hidden">
                            <Badge variant={isPaid ? 'emerald' : isPartial ? 'navy' : 'amber'}>
                              {isPaid ? 'LUNAS' : isPartial ? 'CICILAN' : 'BELUM'}
                            </Badge>
                            {isPaid && latestPayment ? (
                              <Badge
                                variant={
                                  latestPayment.payment_method === 'CASH' ? 'neutral' : 'navy'
                                }
                              >
                                {latestPayment.payment_method}
                              </Badge>
                            ) : null}
                          </div>
                        </div>

                        <p className="mt-0.5 text-xs text-slate-500">
                          Tagihan: <strong>{formatIDR(schedule.total_due)}</strong>{' '}
                          <span className="hidden sm:inline">
                            (Arisan {formatIDR(schedule.arisan_due)} + Tabungan{' '}
                            {formatIDR(schedule.savings_due)} + Konsumsi{' '}
                            {formatIDR(schedule.consumption_due)})
                          </span>
                        </p>

                        {/* Progress bar cicilan jika status PARTIAL */}
                        {isPartial ? (
                          <div className="mt-2 max-w-sm space-y-1">
                            <div className="flex justify-between text-[11px] font-semibold">
                              <span className="text-navy-700">
                                Terbayar {formatIDR(paidSoFar)} ({paidPct}%)
                              </span>
                              <span className="text-amber-700">Sisa {formatIDR(remaining)}</span>
                            </div>
                            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                              <div
                                className="h-full rounded-full bg-navy-600 transition-all"
                                style={{ width: `${paidPct}%` }}
                              />
                            </div>
                          </div>
                        ) : null}

                        {verifiedPayments.length > 0 ? (
                          <div className="mt-1 space-y-0.5">
                            {verifiedPayments.map((vp, idx) => (
                              <p key={vp.id} className="text-[11px] text-emerald-700">
                                {verifiedPayments.length > 1 || isPartial
                                  ? `Cicilan #${idx + 1}: ${formatIDR(vp.amount_paid)} (${vp.payment_method}) · `
                                  : ''}
                                Oleh {vp.verifier?.full_name ?? 'Bendahara'} ·{' '}
                                {vp.verified_at ? formatDateID(vp.verified_at) : ''}
                              </p>
                            ))}
                          </div>
                        ) : (
                          <p className="mt-0.5 text-[11px] text-slate-400">
                            Jatuh tempo: {formatDateID(schedule.due_date)}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Kolom Status & Tombol Aksi sejajar lurus di kanan pada Desktop */}
                    <div className="flex shrink-0 flex-wrap items-center justify-end gap-2">
                      <div className="hidden items-center gap-1.5 sm:flex">
                        {isPaid && latestPayment ? (
                          <Badge
                            variant={latestPayment.payment_method === 'CASH' ? 'neutral' : 'navy'}
                          >
                            {latestPayment.payment_method}
                          </Badge>
                        ) : null}
                        <Badge variant={isPaid ? 'emerald' : isPartial ? 'navy' : 'amber'}>
                          {isPaid ? 'LUNAS' : isPartial ? 'CICILAN' : 'BELUM LUNAS'}
                        </Badge>
                      </div>

                      {latestPayment?.proof_path ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          leftIcon={<ExternalLink className="h-3.5 w-3.5" />}
                          onClick={() => void openProof(latestPayment.proof_path!)}
                        >
                          Bukti TF
                        </Button>
                      ) : null}

                      {!isPaid && isStaff ? (
                        <div className="flex w-full gap-2 sm:w-auto">
                          <Button
                            size="sm"
                            variant="primary"
                            className="flex-1 sm:flex-none"
                            leftIcon={<Upload className="h-3.5 w-3.5" />}
                            onClick={() => openPaymentModal(schedule, 'TRANSFER')}
                          >
                            {isPartial ? 'Cicil / Lunasi' : 'Bayar / Cicil'}
                          </Button>
                          <Button
                            size="sm"
                            variant="emerald"
                            className="flex-1 sm:flex-none"
                            leftIcon={<Banknote className="h-3.5 w-3.5" />}
                            isLoading={
                              verifyCashMutation.isPending &&
                              verifyCashMutation.variables?.id === schedule.id
                            }
                            onClick={() => verifyCashMutation.mutate(schedule)}
                          >
                            {isPartial ? `Lunas Cash` : 'Lunas Cash'}
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Modal Catat Pembayaran / Cicilan (Transfer atau Cash) */}
      {payModalTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-navy-950/50 p-4 backdrop-blur-sm">
          <Card className="w-full max-w-md shadow-2xl">
            <CardHeader>
              <div>
                <h3 className="text-base font-bold text-navy-950">Catat Pembayaran / Cicilan</h3>
                <p className="text-xs text-slate-500">
                  {payModalTarget.program_members?.slot_label} · Sisa:{' '}
                  <strong>
                    {formatIDR(
                      Math.max(
                        0,
                        Number(payModalTarget.total_due) - Number(payModalTarget.amount_paid ?? 0),
                      ),
                    )}
                  </strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayModalTarget(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </CardHeader>
            <CardContent>
              <form onSubmit={handlePayModalSubmit} className="space-y-4">
                {/* Pilih Metode Bayar */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPayMethod('TRANSFER')}
                    className={`rounded-xl border py-2 text-xs font-bold transition ${
                      payMethod === 'TRANSFER'
                        ? 'border-navy-600 bg-navy-50 text-navy-900'
                        : 'border-slate-200 text-slate-500'
                    }`}
                  >
                    Transfer (WA)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayMethod('CASH')}
                    className={`rounded-xl border py-2 text-xs font-bold transition ${
                      payMethod === 'CASH'
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 text-slate-500'
                    }`}
                  >
                    Tunai (Cash)
                  </button>
                </div>

                {/* Nominal Cicilan / Pelunasan + Preset Cepat */}
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Nominal Dibayar Sekarang (Bisa Cicil)
                  </label>
                  <MoneyInput
                    value={payAmount}
                    onChange={setPayAmount}
                    placeholder="Contoh: 80.000"
                    required
                  />
                  {(() => {
                    const remaining = Math.max(
                      0,
                      Number(payModalTarget.total_due) - Number(payModalTarget.amount_paid ?? 0),
                    );
                    const presets = [50_000, 80_000, 100_000].filter((n) => n < remaining);
                    return (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {presets.map((amt) => (
                          <button
                            key={amt}
                            type="button"
                            onClick={() => setPayAmount(amt)}
                            className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-navy-800 hover:bg-slate-100"
                          >
                            Cicil {formatIDR(amt)}
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => setPayAmount(remaining)}
                          className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100"
                        >
                          Lunasi ({formatIDR(remaining)})
                        </button>
                      </div>
                    );
                  })()}
                </div>

                {payMethod === 'TRANSFER' ? (
                  <div>
                    <label className="mb-1 block text-xs font-semibold text-slate-700">
                      Lampiran Bukti Transfer dari WA (Opsional)
                    </label>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      onChange={(e) => setPayProofFile(e.target.files?.[0] ?? null)}
                      className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs"
                    />
                  </div>
                ) : null}

                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Catatan Bendahara (Opsional)
                  </label>
                  <input
                    type="text"
                    value={payNotes}
                    onChange={(e) => setPayNotes(e.target.value)}
                    placeholder="Misal: Cicilan pertama 80rb via BCA"
                    className="w-full rounded-xl border border-slate-200 px-3.5 py-2 text-sm outline-none focus:border-navy-600"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="secondary" onClick={() => setPayModalTarget(null)}>
                    Batal
                  </Button>
                  <Button type="submit" variant="primary" isLoading={recordPaymentMutation.isPending}>
                    Simpan Pembayaran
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
