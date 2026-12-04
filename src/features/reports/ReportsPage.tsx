import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, Download, FileBarChart2, Printer } from 'lucide-react';
import { Badge, Button, Card, CardContent, CardHeader, MoneyDisplay } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import { fetchProgramBucketBalances } from '@/features/consumption/consumptionApi';
import { fetchDrawPeriodSummaries, fetchDrawRounds } from '@/features/draw/drawApi';
import { fetchFinancialLedger } from '@/features/ledger/ledgerApi';
import { fetchAllSchedules, fetchTreasurerSummary } from '@/features/payments/paymentsApi';
import { fetchPrograms } from '@/features/programs/programsApi';
import { fetchSavingsReconciliation } from '@/features/savings/savingsApi';
import { exportToCsv } from '@/lib/csvExport';
import { formatDateID, formatIDR } from '@/lib/formatters';

function formatBucketLabel(bucket: string): string {
  if (bucket === 'ARISAN') return 'Arisan';
  if (bucket === 'SAVINGS') return 'Tabungan';
  if (bucket === 'CONSUMPTION') return 'Konsumsi';
  return 'Operasional';
}

type ReportTab =
  | 'MEMBER_PAYMENTS'
  | 'ARISAN_PERIODS'
  | 'WINNERS'
  | 'SAVINGS'
  | 'PAYOUTS'
  | 'TRANSACTIONS'
  | 'ARREARS'
  | 'RECONCILIATION';

const REPORT_TABS: Array<{ id: ReportTab; label: string }> = [
  { id: 'MEMBER_PAYMENTS', label: '1. Bayar / Anggota' },
  { id: 'ARISAN_PERIODS', label: '2. Arisan / Periode' },
  { id: 'WINNERS', label: '3. Pemenang' },
  { id: 'SAVINGS', label: '4. Tabungan' },
  { id: 'PAYOUTS', label: '5. Pencairan' },
  { id: 'TRANSACTIONS', label: '6. Transaksi & Kas' },
  { id: 'ARREARS', label: '7. Tunggakan' },
  { id: 'RECONCILIATION', label: '8. Rekonsiliasi' },
];

export function ReportsPage() {
  const { isStaff } = useAuth();
  const { data: programs = [] } = useQuery({
    queryKey: ['programs'],
    queryFn: fetchPrograms,
  });

  const [selectedProgramId, setSelectedProgramId] = useState('');
  const [activeReport, setActiveReport] = useState<ReportTab>('RECONCILIATION');

  useEffect(() => {
    if (!selectedProgramId && programs.length > 0) {
      const active = programs.find((p) => p.status === 'ACTIVE') ?? programs[0];
      setSelectedProgramId(active.id);
    }
  }, [programs, selectedProgramId]);

  const { data: schedules = [] } = useQuery({
    queryKey: ['all_schedules', selectedProgramId],
    queryFn: () => fetchAllSchedules(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const { data: periods = [] } = useQuery({
    queryKey: ['draw_periods', selectedProgramId],
    queryFn: () => fetchDrawPeriodSummaries(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const { data: drawRounds = [] } = useQuery({
    queryKey: ['draw_rounds', selectedProgramId],
    queryFn: () => fetchDrawRounds(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const { data: savings = [] } = useQuery({
    queryKey: ['savings_reconciliation', selectedProgramId],
    queryFn: () => fetchSavingsReconciliation(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const { data: buckets = [] } = useQuery({
    queryKey: ['bucket_balances', selectedProgramId],
    queryFn: () => fetchProgramBucketBalances(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const { data: ledger = [] } = useQuery({
    queryKey: ['financial_ledger', selectedProgramId, 'ALL'],
    queryFn: () => fetchFinancialLedger(selectedProgramId, 'ALL'),
    enabled: Boolean(selectedProgramId),
  });

  const { data: treasurerSummary = [] } = useQuery({
    queryKey: ['treasurer_summary', selectedProgramId],
    queryFn: () => fetchTreasurerSummary(selectedProgramId),
    enabled: Boolean(selectedProgramId),
  });

  const memberPaymentSummary = useMemo(() => {
    const map = new Map<string, { label: string; paid: number; unpaid: number; totalPaidRp: number }>();
    for (const s of schedules) {
      const label = s.program_members?.slot_label ?? '—';
      const cur = map.get(s.program_member_id) ?? { label, paid: 0, unpaid: 0, totalPaidRp: 0 };
      if (s.status === 'VERIFIED') {
        cur.paid += 1;
        cur.totalPaidRp += Number(s.total_due);
      } else {
        cur.unpaid += 1;
        cur.totalPaidRp += Number(s.amount_paid ?? 0);
      }
      map.set(s.program_member_id, cur);
    }
    return Array.from(map.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [schedules]);

  const arrearsList = useMemo(
    () => schedules.filter((s) => s.status !== 'VERIFIED'),
    [schedules],
  );

  const winnersFlat = useMemo(
    () =>
      drawRounds
        .filter((r) => r.status !== 'CANCELLED')
        .flatMap((r) =>
          r.draw_winners.map((w) => ({
            period: `${r.period_number} — ${r.period_label}`,
            winner: w.program_members?.slot_label ?? '—',
            gross: w.gross_amount,
            deduction: w.savings_deduction,
            net: w.net_payout_amount,
            status: w.payouts?.status ?? 'PENDING',
          })),
        ),
    [drawRounds],
  );

  function handleExportCsv() {
    if (activeReport === 'MEMBER_PAYMENTS') {
      exportToCsv(
        'laporan-pembayaran-per-anggota',
        ['Anggota', 'Pertemuan Lunas', 'Belum Lunas', 'Total Dibayar (Rp)'],
        memberPaymentSummary.map((r) => [r.label, r.paid, r.unpaid, r.totalPaidRp]),
      );
    } else if (activeReport === 'ARISAN_PERIODS') {
      exportToCsv(
        'laporan-arisan-per-periode',
        ['Pertemuan', 'Periode', 'Lunas', 'Total Anggota', 'Pot Arisan Terkumpul (Rp)'],
        periods.map((p) => [p.period_number, p.period_label, p.paid_count, p.total_members, p.verified_arisan_pot]),
      );
    } else if (activeReport === 'WINNERS' || activeReport === 'PAYOUTS') {
      exportToCsv(
        'laporan-pemenang-pencairan',
        ['Periode', 'Pemenang', 'Bruto (Rp)', 'Potongan Tabungan (Rp)', 'Bersih (Rp)', 'Status'],
        winnersFlat.map((w) => [w.period, w.winner, w.gross, w.deduction, w.net, w.status]),
      );
    } else if (activeReport === 'SAVINGS') {
      exportToCsv(
        'laporan-tabungan-jalan-jalan',
        ['Anggota', 'Setoran Rutin', 'Potongan Menang', 'Dicairkan', 'Saldo Akhir'],
        savings.map((s) => [
          s.slot_label,
          s.total_regular_deposited,
          s.total_win_deduction_deposited,
          s.total_withdrawn,
          s.account_balance,
        ]),
      );
    } else if (activeReport === 'ARREARS') {
      exportToCsv(
        'laporan-tunggakan',
        ['Periode', 'Anggota', 'Jatuh Tempo', 'Tagihan (Rp)'],
        arrearsList.map((a) => [a.period_label, a.program_members?.slot_label, a.due_date, a.total_due]),
      );
    } else if (activeReport === 'TRANSACTIONS') {
      exportToCsv(
        'laporan-transaksi-ledger',
        ['Tanggal', 'Kantong', 'Kategori', 'Arah', 'Nominal (Rp)', 'Keterangan'],
        ledger.map((l) => [l.created_at, l.fund_bucket, l.category, l.direction, l.amount, l.description]),
      );
    } else {
      exportToCsv(
        'laporan-rekonsiliasi-saldo',
        ['Kantong Dana', 'Total Masuk (Rp)', 'Total Keluar (Rp)', 'Saldo Akhir (Rp)'],
        buckets.map((b) => [b.fund_bucket, b.total_credit, b.total_debit, b.current_balance]),
      );
    }
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-navy-950">Laporan &amp; Kas</h2>
          <p className="text-sm text-slate-500">
            Rekap keuangan keluarga — siap unduh Excel (CSV) atau cetak PDF.
          </p>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap sm:items-center">
          {programs.length > 1 ? (
            <select
              value={selectedProgramId}
              onChange={(e) => setSelectedProgramId(e.target.value)}
              className="col-span-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-navy-950 outline-none sm:col-span-1"
            >
              {programs.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          ) : null}
          {isStaff ? (
            <Link to="/ledger" className="sm:w-auto">
              <Button
                variant="secondary"
                size="sm"
                className="w-full justify-center px-2 sm:px-3"
                leftIcon={<BookOpen className="h-3.5 w-3.5 shrink-0" />}
              >
                Audit
              </Button>
            </Link>
          ) : null}
          <Button
            variant="secondary"
            size="sm"
            className="w-full justify-center px-2 sm:w-auto sm:px-3"
            leftIcon={<Download className="h-3.5 w-3.5 shrink-0" />}
            onClick={handleExportCsv}
          >
            CSV
          </Button>
          <Button
            variant="primary"
            size="sm"
            className="w-full justify-center px-2 sm:w-auto sm:px-3"
            leftIcon={<Printer className="h-3.5 w-3.5 shrink-0" />}
            onClick={() => window.print()}
          >
            PDF
          </Button>
        </div>
      </div>

      {/* Tab 8 Laporan (Grid 2x4 presisi di HP, flex wrap di Desktop) */}
      <div className="no-print grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:gap-1.5">
        {REPORT_TABS.map((t) => (
          <Button
            key={t.id}
            size="sm"
            className="w-full justify-start sm:w-auto sm:justify-center"
            variant={activeReport === t.id ? 'primary' : 'secondary'}
            onClick={() => setActiveReport(t.id)}
          >
            {t.label}
          </Button>
        ))}
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <FileBarChart2 className="h-5 w-5 text-navy-700" />
            <h3 className="text-sm font-bold text-navy-950">
              {REPORT_TABS.find((t) => t.id === activeReport)?.label} — Arisan JTW 16 Family
            </h3>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          {activeReport === 'RECONCILIATION' ? (
            <div className="space-y-4 p-5">
              <div className="grid gap-4 sm:grid-cols-3">
                {(['ARISAN', 'SAVINGS', 'CONSUMPTION'] as const).map((bucketName) => {
                  const b = buckets.find((x) => x.fund_bucket === bucketName) ?? {
                    total_credit: 0,
                    total_debit: 0,
                    current_balance: 0,
                  };
                  return (
                    <div key={bucketName} className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                      <Badge variant={bucketName === 'SAVINGS' ? 'emerald' : bucketName === 'CONSUMPTION' ? 'amber' : 'navy'}>
                        KAS {formatBucketLabel(bucketName).toUpperCase()}
                      </Badge>
                      <MoneyDisplay amount={Number(b.current_balance)} className="mt-2 block text-2xl" />
                      <p className="mt-1 text-xs text-slate-500">
                        Masuk: {formatIDR(Number(b.total_credit))} · Keluar:{' '}
                        {formatIDR(Number(b.total_debit))}
                      </p>
                    </div>
                  );
                })}
              </div>
              {treasurerSummary.length > 0 ? (
                <div className="rounded-xl border border-slate-200 p-4">
                  <h4 className="mb-2 text-xs font-bold uppercase text-slate-500">
                    Rekap Penerimaan per Bendahara
                  </h4>
                  <div className="divide-y divide-slate-100 text-sm">
                    {treasurerSummary.map((r, i) => (
                      <div key={i} className="flex justify-between py-2">
                        <span>
                          <strong>{r.treasurer_name}</strong> ({r.payment_method} · {r.transaction_count}x)
                        </span>
                        <MoneyDisplay amount={Number(r.total_collected)} />
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : activeReport === 'MEMBER_PAYMENTS' ? (
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Anggota</th>
                  <th className="px-5 py-3 text-right">Lunas</th>
                  <th className="px-5 py-3 text-right">Belum Lunas</th>
                  <th className="px-5 py-3 text-right">Total Dibayar</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {memberPaymentSummary.map((r) => (
                  <tr key={r.label}>
                    <td className="px-5 py-3 font-bold text-navy-950">{r.label}</td>
                    <td className="px-5 py-3 text-right text-emerald-700 font-semibold">{r.paid}x</td>
                    <td className="px-5 py-3 text-right text-amber-700">{r.unpaid}x</td>
                    <td className="px-5 py-3 text-right font-bold tabular-nums">{formatIDR(r.totalPaidRp)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : activeReport === 'ARISAN_PERIODS' ? (
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Pertemuan</th>
                  <th className="px-5 py-3 text-right">Lunas</th>
                  <th className="px-5 py-3 text-right">Pot Arisan Terkumpul</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {periods.map((p) => (
                  <tr key={p.period_number}>
                    <td className="px-5 py-3 font-bold text-navy-950">
                      Pertemuan {p.period_number} — {p.period_label}
                    </td>
                    <td className="px-5 py-3 text-right">
                      {p.paid_count}/{p.total_members}
                    </td>
                    <td className="px-5 py-3 text-right font-bold tabular-nums">
                      {formatIDR(p.verified_arisan_pot)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : activeReport === 'WINNERS' || activeReport === 'PAYOUTS' ? (
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Periode</th>
                  <th className="px-5 py-3">Pemenang</th>
                  <th className="px-5 py-3 text-right">Bruto</th>
                  <th className="px-5 py-3 text-right">Potong Tabungan</th>
                  <th className="px-5 py-3 text-right">Bersih</th>
                  <th className="px-5 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {winnersFlat.map((w, i) => (
                  <tr key={i}>
                    <td className="px-5 py-3 text-xs font-semibold">{w.period}</td>
                    <td className="px-5 py-3 font-bold text-navy-950">{w.winner}</td>
                    <td className="px-5 py-3 text-right tabular-nums">{formatIDR(w.gross)}</td>
                    <td className="px-5 py-3 text-right tabular-nums text-amber-700">
                      -{formatIDR(w.deduction)}
                    </td>
                    <td className="px-5 py-3 text-right font-bold tabular-nums text-emerald-700">
                      {formatIDR(w.net)}
                    </td>
                    <td className="px-5 py-3">
                      <Badge variant={w.status === 'DISBURSED' ? 'emerald' : 'amber'}>{w.status}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : activeReport === 'SAVINGS' ? (
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Anggota</th>
                  <th className="px-5 py-3 text-right">Rutin</th>
                  <th className="px-5 py-3 text-right">Potongan Menang</th>
                  <th className="px-5 py-3 text-right">Dicairkan</th>
                  <th className="px-5 py-3 text-right">Saldo Akhir</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {savings.map((s) => (
                  <tr key={s.program_member_id}>
                    <td className="px-5 py-3 font-bold text-navy-950">{s.slot_label}</td>
                    <td className="px-5 py-3 text-right tabular-nums">
                      {formatIDR(Number(s.total_regular_deposited))}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-emerald-700">
                      {formatIDR(Number(s.total_win_deduction_deposited))}
                    </td>
                    <td className="px-5 py-3 text-right tabular-nums text-rose-600">
                      {formatIDR(Number(s.total_withdrawn))}
                    </td>
                    <td className="px-5 py-3 text-right font-bold tabular-nums">
                      {formatIDR(Number(s.account_balance))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : activeReport === 'ARREARS' ? (
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Periode</th>
                  <th className="px-5 py-3">Anggota</th>
                  <th className="px-5 py-3">Jatuh Tempo</th>
                  <th className="px-5 py-3 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {arrearsList.map((a) => (
                  <tr key={a.id}>
                    <td className="px-5 py-3 text-xs font-semibold">{a.period_label}</td>
                    <td className="px-5 py-3 font-bold text-navy-950">
                      {a.program_members?.slot_label}
                    </td>
                    <td className="px-5 py-3 text-xs text-slate-500">{formatDateID(a.due_date)}</td>
                    <td className="px-5 py-3 text-right font-bold tabular-nums text-rose-600">
                      {formatIDR(Math.max(0, Number(a.total_due) - Number(a.amount_paid ?? 0)))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left text-sm">
              <thead className="border-b bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Tanggal</th>
                  <th className="px-5 py-3">Kantong</th>
                  <th className="px-5 py-3">Keterangan</th>
                  <th className="px-5 py-3 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {ledger.map((l) => (
                  <tr key={l.id}>
                    <td className="px-5 py-3 text-xs text-slate-500">{formatDateID(l.created_at)}</td>
                    <td className="px-5 py-3">
                      <Badge
                        variant={
                          l.fund_bucket === 'SAVINGS'
                            ? 'emerald'
                            : l.fund_bucket === 'CONSUMPTION'
                              ? 'amber'
                              : 'navy'
                        }
                      >
                        {formatBucketLabel(l.fund_bucket)}
                      </Badge>
                    </td>
                    <td className="px-5 py-3 text-xs">{l.description}</td>
                    <td className="px-5 py-3 text-right">
                      <MoneyDisplay
                        amount={l.direction === 'CREDIT' ? l.amount : -l.amount}
                        showSign
                        tone={l.direction === 'CREDIT' ? 'positive' : 'negative'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
