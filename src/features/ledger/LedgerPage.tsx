import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, BookOpen, CheckCircle2, RotateCcw, Shield } from 'lucide-react';
import { Badge, Button, Card, CardContent, CardHeader, EmptyState, MoneyDisplay } from '@/components/ui';
import { useAuth } from '@/features/auth/AuthContext';
import { fetchPrograms } from '@/features/programs/programsApi';
import { formatDateID } from '@/lib/formatters';
import type { FundBucket } from '@/types/database';
import { fetchAuditLogs, fetchFinancialLedger, reverseLedgerEntryRpc } from './ledgerApi';

export function LedgerPage() {
  const { isAdmin } = useAuth();
  const queryClient = useQueryClient();

  const { data: programs = [] } = useQuery({
    queryKey: ['programs'],
    queryFn: fetchPrograms,
  });

  const [selectedProgramId, setSelectedProgramId] = useState('');
  const [bucketFilter, setBucketFilter] = useState<FundBucket | 'ALL'>('ALL');
  const [activeTab, setActiveTab] = useState<'LEDGER' | 'AUDIT'>('LEDGER');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!selectedProgramId && programs.length > 0) {
      const active = programs.find((p) => p.status === 'ACTIVE') ?? programs[0];
      setSelectedProgramId(active.id);
    }
  }, [programs, selectedProgramId]);

  const { data: ledger = [], isLoading } = useQuery({
    queryKey: ['financial_ledger', selectedProgramId, bucketFilter],
    queryFn: () => fetchFinancialLedger(selectedProgramId, bucketFilter),
    enabled: Boolean(selectedProgramId) && activeTab === 'LEDGER',
  });

  const { data: auditLogs = [] } = useQuery({
    queryKey: ['audit_logs'],
    queryFn: fetchAuditLogs,
    enabled: activeTab === 'AUDIT',
  });

  const reverseMutation = useMutation({
    mutationFn: async (ledgerId: string) => {
      const reason = window.prompt(
        'Masukkan alasan koreksi / reversal transaksi ini (minimal 5 karakter):',
      );
      if (!reason) throw new Error('Batal');
      return reverseLedgerEntryRpc(ledgerId, reason);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['financial_ledger', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['bucket_balances', selectedProgramId] });
      void queryClient.invalidateQueries({ queryKey: ['savings_reconciliation', selectedProgramId] });
      setFeedback({
        type: 'ok',
        text: 'Transaksi reversal berhasil dicatat tanpa mengubah histori lama.',
      });
    },
    onError: (err) => {
      if (err instanceof Error && err.message === 'Batal') return;
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Gagal membuat reversal.',
      });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-navy-950">
            Catatan Kas &amp; Riwayat Aktivitas
          </h2>
          <p className="text-sm text-slate-500">
            Seluruh uang masuk &amp; keluar tercatat permanen agar transparan. Jika ada salah catat,
            Admin dapat membuat catatan koreksi.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant={activeTab === 'LEDGER' ? 'primary' : 'secondary'}
            leftIcon={<BookOpen className="h-3.5 w-3.5" />}
            onClick={() => setActiveTab('LEDGER')}
          >
            Financial Ledger
          </Button>
          <Button
            size="sm"
            variant={activeTab === 'AUDIT' ? 'primary' : 'secondary'}
            leftIcon={<Shield className="h-3.5 w-3.5" />}
            onClick={() => setActiveTab('AUDIT')}
          >
            Audit Trail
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

      {activeTab === 'LEDGER' ? (
        <Card>
          <CardHeader className="flex-col items-stretch gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-wrap gap-1.5">
              {(['ALL', 'ARISAN', 'SAVINGS', 'CONSUMPTION'] as const).map((b) => (
                <Button
                  key={b}
                  size="sm"
                  variant={bucketFilter === b ? 'primary' : 'secondary'}
                  onClick={() => setBucketFilter(b)}
                >
                  {b === 'ALL'
                    ? 'Semua Kantong'
                    : b === 'ARISAN'
                      ? 'Arisan'
                      : b === 'SAVINGS'
                        ? 'Tabungan'
                        : 'Konsumsi'}
                </Button>
              ))}
            </div>
            {programs.length > 0 ? (
              <select
                value={selectedProgramId}
                onChange={(e) => setSelectedProgramId(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-navy-950 outline-none"
              >
                {programs.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            ) : null}
          </CardHeader>

          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-8 text-center text-sm text-slate-500">Memuat buku besar...</div>
            ) : ledger.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  icon={<BookOpen className="h-6 w-6" />}
                  title="Belum ada transaksi di ledger"
                  description="Transaksi akan muncul otomatis setiap kali pembayaran diverifikasi, pemenang dicairkan, atau kas konsumsi digunakan."
                />
              </div>
            ) : (
              <>
                {/* Desktop Table */}
                <div className="hidden overflow-x-auto md:block">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-100 bg-slate-50/70 text-xs uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-5 py-3 font-semibold">Tanggal</th>
                        <th className="px-5 py-3 font-semibold">Kantong</th>
                        <th className="px-5 py-3 font-semibold">Keterangan</th>
                        <th className="px-5 py-3 font-semibold">Verifikator</th>
                        <th className="px-5 py-3 text-right font-semibold">Nominal</th>
                        {isAdmin ? <th className="px-5 py-3 text-right font-semibold">Koreksi</th> : null}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {ledger.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50/60">
                          <td className="whitespace-nowrap px-5 py-3.5 text-xs text-slate-500">
                            {formatDateID(row.created_at)}
                          </td>
                          <td className="px-5 py-3.5">
                            <Badge
                              variant={
                                row.fund_bucket === 'SAVINGS'
                                  ? 'emerald'
                                  : row.fund_bucket === 'CONSUMPTION'
                                    ? 'amber'
                                    : 'navy'
                              }
                            >
                              {row.fund_bucket === 'SAVINGS'
                                ? 'Tabungan'
                                : row.fund_bucket === 'CONSUMPTION'
                                  ? 'Konsumsi'
                                  : 'Arisan'}
                            </Badge>
                          </td>
                          <td className="px-5 py-3.5">
                            <p className="text-xs font-semibold text-navy-950">{row.description}</p>
                            <p className="text-[11px] text-slate-400">{row.category}</p>
                          </td>
                          <td className="px-5 py-3.5 text-xs text-slate-600">
                            {row.verifier?.full_name ?? '—'}
                          </td>
                          <td className="whitespace-nowrap px-5 py-3.5 text-right">
                            <MoneyDisplay
                              amount={row.direction === 'CREDIT' ? row.amount : -row.amount}
                              showSign
                              tone={row.direction === 'CREDIT' ? 'positive' : 'negative'}
                            />
                          </td>
                          {isAdmin ? (
                            <td className="px-5 py-3.5 text-right">
                              {row.reversal_of_id === null ? (
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  leftIcon={<RotateCcw className="h-3.5 w-3.5 text-rose-500" />}
                                  onClick={() => reverseMutation.mutate(row.id)}
                                >
                                  Koreksi
                                </Button>
                              ) : (
                                <Badge variant="neutral">Koreksi</Badge>
                              )}
                            </td>
                          ) : null}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Smartphone Card List */}
                <div className="divide-y divide-slate-100 md:hidden">
                  {ledger.map((row) => (
                    <div key={row.id} className="space-y-2 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <Badge
                          variant={
                            row.fund_bucket === 'SAVINGS'
                              ? 'emerald'
                              : row.fund_bucket === 'CONSUMPTION'
                                ? 'amber'
                                : 'navy'
                          }
                        >
                          {row.fund_bucket === 'SAVINGS'
                            ? 'Tabungan'
                            : row.fund_bucket === 'CONSUMPTION'
                              ? 'Konsumsi'
                              : 'Arisan'}
                        </Badge>
                        <MoneyDisplay
                          amount={row.direction === 'CREDIT' ? row.amount : -row.amount}
                          showSign
                          tone={row.direction === 'CREDIT' ? 'positive' : 'negative'}
                          className="text-sm"
                        />
                      </div>
                      <p className="text-xs font-bold text-navy-950">{row.description}</p>
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>
                          {formatDateID(row.created_at)} · {row.verifier?.full_name ?? '—'}
                        </span>
                        {isAdmin && row.reversal_of_id === null ? (
                          <button
                            type="button"
                            onClick={() => reverseMutation.mutate(row.id)}
                            className="inline-flex items-center gap-1 font-semibold text-rose-500"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Koreksi
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader>
            <h3 className="text-sm font-bold text-navy-950">
              Audit Log Aktivitas Pengurus ({auditLogs.length})
            </h3>
          </CardHeader>
          <CardContent className="divide-y divide-slate-100 p-0">
            {auditLogs.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">Belum ada catatan audit.</p>
            ) : (
              auditLogs.map((log) => (
                <div key={log.id} className="flex flex-col justify-between gap-2 px-5 py-3.5 sm:flex-row sm:items-center">
                  <div>
                    <div className="flex items-center gap-2">
                      <Badge variant="navy">{log.action}</Badge>
                      <span className="text-xs font-bold text-navy-950">{log.actor_name}</span>
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-slate-500">
                      {log.entity_type} · {JSON.stringify(log.new_data ?? {})}
                    </p>
                  </div>
                  <span className="whitespace-nowrap text-xs text-slate-400">
                    {formatDateID(log.created_at)}
                  </span>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
